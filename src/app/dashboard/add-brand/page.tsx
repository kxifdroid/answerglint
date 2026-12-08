'use client'
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AddBrandRedirect(): React.ReactElement {
  const router = useRouter();

  useEffect(() => {
    router.replace('/dashboard/add-brand/step-1');
  }, [router]);

  return (
    <div className="flex flex-1 bg-background items-center justify-center">
      <div className="text-foreground text-lg">Redirecting to brand setup...</div>
    </div>
  );
} 