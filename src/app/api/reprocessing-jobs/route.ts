import { requireProviderKey } from '@/lib/providerCredential';
import { after, NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest } from '@/lib/serverAuth';
import { getBrandSql } from '@/lib/db/brands';
import {
  createReprocessingJob,
  findActiveReprocessingJobForBrand,
  shouldResumeReprocessingJob,
} from '@/lib/jobs/reprocessingJobs';
import { buildTrackedQueryIdentity } from '@/lib/queryResultUtils';
import { runReprocessingJob } from '@/lib/jobs/reprocessingJobRunner';
import { USER_QUERY_CREDIT_COST } from '@/lib/billing/serverCredits';
import { z } from 'zod';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const createJobSchema = z.object({
  brandId: z.string().trim().min(1).max(200),
  queriesFilter: z.array(z.string().trim().min(1).max(1_000)).max(100).optional(),
}).strict();

export async function GET(request: NextRequest) {
  const authResult = await authenticateApiRequest(request);
  if (!authResult) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const brandIdResult = z.string().trim().min(1).max(200).safeParse(
      request.nextUrl.searchParams.get('brandId')
    );
    if (!brandIdResult.success) {
      return NextResponse.json({ error: 'brandId is required' }, { status: 400 });
    }
    const brandId = brandIdResult.data;

    const activeJob = await findActiveReprocessingJobForBrand(authResult.uid, brandId);
    return NextResponse.json({
      success: true,
      job: activeJob,
      needsResume: activeJob ? shouldResumeReprocessingJob(activeJob) : false,
    });
  } catch (error) {
    logger.error('Failed to load active reprocessing job', error);
    return NextResponse.json({ error: 'Failed to load reprocessing job' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await authenticateApiRequest(request, { requireProfile: true });
    if (!authResult?.profile) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const credential = requireProviderKey(request);
    if ('failure' in credential) return credential.failure;

    const body = await request.json().catch(() => null);
    const parsedBody = createJobSchema.safeParse(body);
    if (!parsedBody.success) {
      return NextResponse.json({ error: 'Invalid reprocessing request' }, { status: 400 });
    }
    const { brandId, queriesFilter = [] } = parsedBody.data;

    const brand = await getBrandSql(brandId, authResult.uid);
    if (!brand) {
      return NextResponse.json({ error: 'Brand not found' }, { status: 404 });
    }

    const allQueries = brand.queries ?? [];
    const queries = queriesFilter.length > 0
      ? allQueries.filter((query) => queriesFilter.includes(buildTrackedQueryIdentity(query)))
      : allQueries;

    if (queries.length === 0) {
      return NextResponse.json({ error: 'No queries to process' }, { status: 400 });
    }

    const creditsRequired = queries.length * USER_QUERY_CREDIT_COST;
    const availableCredits = Number(authResult.profile.credits ?? 0);
    if (availableCredits < creditsRequired) {
      return NextResponse.json({
        error: 'Insufficient credits',
        code: 'INSUFFICIENT_CREDITS',
        requiredCredits: creditsRequired,
        availableCredits,
      }, { status: 402 });
    }

    const creation = await createReprocessingJob({
      userId: authResult.uid,
      brandId: brand.id,
      brandName: brand.companyName,
      brandDomain: brand.domain,
      queries,
      creditsRequired,
    });

    // An older job may have a different query selection. Only resume it
    // through its own explicit action, never incidentally on a new request.
    if (!creation.reusedExistingJob) {
      after(async () => {
        try {
          await runReprocessingJob(creation.job.id, credential.apiKey);
        } catch (error) {
          logger.error('Failed to run new reprocessing job', error);
        }
      });
    }

    return NextResponse.json({
      success: true,
      job: creation.job,
      reusedExistingJob: creation.reusedExistingJob,
      needsResume: creation.reusedExistingJob && shouldResumeReprocessingJob(creation.job),
    });
  } catch (error) {
    logger.error('Failed to create reprocessing job', error);
    return NextResponse.json({ error: 'Failed to create reprocessing job' }, { status: 500 });
  }
}
