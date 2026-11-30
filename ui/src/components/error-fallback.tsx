'use client';

import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface ErrorFallbackProps {
  error: Error;
  resetErrorBoundary: () => void;
}

export function ErrorFallback({ error, resetErrorBoundary }: ErrorFallbackProps) {
  return (
    <div className="flex min-h-[400px] items-center justify-center p-8">
      <Card className="w-full max-w-md border-red-200 dark:border-red-900/50">
        <CardContent className="flex flex-col items-center pt-8 pb-8 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
            <AlertTriangle className="h-8 w-8 text-red-600 dark:text-red-400" />
          </div>

          <h2 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-white">
            Something went wrong
          </h2>

          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            An unexpected error occurred. Please try again or contact support if the
            problem persists.
          </p>

          {process.env.NODE_ENV === 'development' && error?.message && (
            <pre className="mt-4 w-full overflow-auto rounded-lg bg-zinc-100 p-4 text-left text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              {error.message}
              {error.stack && (
                <>
                  {'\n\n'}
                  {error.stack}
                </>
              )}
            </pre>
          )}

          <Button
            onClick={resetErrorBoundary}
            variant="default"
            className="mt-6"
          >
            <RotateCw className="mr-2 h-4 w-4" />
            Try again
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
