import { QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError, messageOf } from './http';
import { toast } from '@/hooks/useToast';

/* A read that failed because there was no server, or because the server fell
   over, is worth one more try. A 4xx is the server's considered answer and is
   not retried; neither is a timeout - it already waited 20 s. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  if (error instanceof ApiError) {
    if (error.isNetworkError) return true;
    return error.status >= 500;
  }
  return false;
}

export function createQueryClient(): QueryClient {
  let lastReadError = '';
  let lastReadErrorAt = 0;
  return new QueryClient({
    queryCache: new QueryCache({ onError: (error, query) => {
      if (query.meta?.silent) return;
      const message = messageOf(error);
      const now = Date.now();
      if (message !== lastReadError || now - lastReadErrorAt >= 5_000) {
        toast.error('Could not load data', message);
        lastReadError = message;
        lastReadErrorAt = now;
      }
    } }),
    defaultOptions: {
      queries: {
        /* A minute: navigating away and back is instant; a colleague's edit
           shows up without a reload. */
        staleTime: 60_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: shouldRetry,
      },
      mutations: {
        /* A save is not idempotent from the browser's point of view. A failed
           save is reported, never silently repeated. */
        retry: false,
      },
    },
  });
}
