import React from 'react';
import { connection } from 'next/server';
import { configuredProvider } from '@/lib/ai-provider-config';
import { ApiKeyProvider } from '@/context/ApiKeyContext';
import { AuthContextProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { BrandContextProvider } from '@/context/BrandContext';
import { ToastProvider } from '@/context/ToastContext';
import { PendingSingleQueriesProvider } from '@/context/PendingSingleQueriesContext';
import { QueryProvider } from '@/providers/QueryProvider';
import { JobSideEffectsObserver } from '@/components/JobSideEffectsObserver';
import './globals.css';
import type { Metadata } from 'next';

// Metadata for the application
export const metadata: Metadata = {
  title: {
    default: 'Answerglint',
    template: '%s | Answerglint',
  },
  description: 'Track brand visibility and citations across AI answer engines.',
  manifest: '/site.webmanifest',
  icons: {
    icon: { url: '/answerglint-icon.svg', type: 'image/svg+xml' },
    apple: '/answerglint-apple-touch-icon.png',
  },
};

// Root layout component for the application
export default async function RootLayout({ children }: { children: React.ReactNode }): Promise<React.ReactElement> {
  await connection();
  return (
    <html lang="en" suppressHydrationWarning>
      {/*
        The <head /> component will contain the components returned by the nearest parent
        head.js. It can be used to define the document head for SEO, metadata, and other purposes.
        Learn more at https://beta.nextjs.org/docs/api-reference/file-conventions/head
      */}
      <head />
      <body className="antialiased" suppressHydrationWarning>
        <ThemeProvider>
          <ApiKeyProvider provider={configuredProvider()}>
            <QueryProvider>
              <AuthContextProvider>
                <BrandContextProvider>
                  <ToastProvider>
                    <PendingSingleQueriesProvider>
                      <JobSideEffectsObserver />
                      {children}
                    </PendingSingleQueriesProvider>
                  </ToastProvider>
                </BrandContextProvider>
              </AuthContextProvider>
            </QueryProvider>
          </ApiKeyProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
