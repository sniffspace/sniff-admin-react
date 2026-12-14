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

/* Owner, 9 Dec 2026 (CHANGE-3402): while node-admin is starting, the dev proxy answers 503 "api_starting"
   (vite.api-proxy.ts). A read then waits for the server - asked again every second, about ten seconds in
   all - instead of showing "Could not load data". */
export const API_STARTING_RETRY_MAX = 10;
export const API_STARTING_RETRY_MS = 1_000;

/** Whether a failure is the dev proxy saying the admin server has not started listening yet. */
const isApiStarting = (error: unknown): boolean => error instanceof ApiError && error.type === 'api_starting';

/* A read that failed because there was no server, or because the server fell
   over, is worth one more try. A 4xx is the server's considered answer and is
   not retried; neither is a timeout - it already waited 20 s. */
/**
 * Whether a failed read is asked again.
 *
 * @param failureCount - How many times this read has failed before this failure.
 * @param error - What it failed with.
 * @returns True to ask again.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiStarting(error)) return failureCount < API_STARTING_RETRY_MAX;
  if (failureCount >= 1) return false;
  if (error instanceof ApiError) {
    if (error.type === 'api_offline') return false;
    if (error.isNetworkError) return true;
    return error.status >= 500;
  }
  return false;
}

/**
 * How long to wait before asking again: a second while the admin server is starting, otherwise React Query's
 * own doubling (1 s, 2 s, 4 s and so on, at most 30 s), as before.
 *
 * @param failureCount - How many times this read has failed so far.
 * @param error - What it failed with.
 * @returns The wait in milliseconds.
 */
export function retryDelay(failureCount: number, error: unknown): number {
  return isApiStarting(error) ? API_STARTING_RETRY_MS : Math.min(1_000 * 2 ** failureCount, 30_000);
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
        retryDelay,
      },
      mutations: {
        /* A save is not idempotent from the browser's point of view. A failed
           save is reported, never silently repeated. */
        retry: false,
      },
    },
  });
}
