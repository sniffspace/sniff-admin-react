import { QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError, messageOf } from './http';
import { toast } from '@/hooks/useToast';

/* Owner, 4 Dec 2026: after the access code lists and filters show real details too. The server answers a list at
   once with the people it has already read and counts the rest in identity_pending while it reads them; the screen
   asks again a moment later until every one is in. */
export const PENDING_REFETCH_MS = 1_000;
/** At most this many asks in a row for one screen (about half a minute); the rest then wait for the next visit. */
export const PENDING_REFETCH_MAX = 30;

/**
 * How many people an answer is still reading (identity_pending), for one page or every page of an infinite list.
 *
 * @param data - What the query holds: the answer's data, or { pages } for an infinite list.
 * @returns The number still being read; 0 when the answer says nothing about it.
 */
export function pendingOf(data: unknown): number {
  if (!data || typeof data !== 'object') return 0;
  const pages = (data as { pages?: unknown }).pages;
  if (Array.isArray(pages)) return pages.reduce((sum: number, page) => sum + pendingOf(page), 0);
  const pending = Number((data as { identity_pending?: unknown }).identity_pending);
  return Number.isFinite(pending) && pending > 0 ? pending : 0;
}

const pendingAsks = new WeakMap<object, { at: number; n: number }>();

/** The part of a React Query query this rule reads; every query has it, whatever its key or data. */
export interface PendingQuery {
  state: { data: unknown; dataUpdatedAt: number };
}

/**
 * The default refetch interval: soon while an answer is still reading people, never otherwise.
 *
 * @param query - The query being scheduled.
 * @returns PENDING_REFETCH_MS while people are pending (at most PENDING_REFETCH_MAX answers in a row), else false.
 */
export function pendingRefetch(query: PendingQuery): number | false {
  if (pendingOf(query.state.data) <= 0) {
    pendingAsks.delete(query);
    return false;
  }
  /* Counted per answer, not per call: React Query asks for the interval more than once per answer. */
  const seen = pendingAsks.get(query);
  const at = query.state.dataUpdatedAt;
  const n = !seen ? 1 : seen.at === at ? seen.n : seen.n + 1;
  pendingAsks.set(query, { at, n });
  return n > PENDING_REFETCH_MAX ? false : PENDING_REFETCH_MS;
}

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
        refetchInterval: pendingRefetch,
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
