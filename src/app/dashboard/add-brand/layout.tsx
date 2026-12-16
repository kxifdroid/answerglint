'use client';
import { ManageApiKey } from '@/context/ApiKeyContext';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import ThemeToggle from '@/components/shared/ThemeToggle';

export default function AddBrandLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="flex items-center justify-end gap-3 px-4 pt-4 sm:px-6">
        {pathname === '/dashboard/add-brand/step-1' && (
          <Link
            href="/signup"
            className="mr-auto inline-flex items-center gap-2 rounded-md px-2 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
            Back to sign up
          </Link>
        )}
        <ManageApiKey />
        <ThemeToggle />
      </div>
      {children}
    </div>
  );
}
