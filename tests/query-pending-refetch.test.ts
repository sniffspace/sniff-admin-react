import { describe, expect, it } from 'vitest';
import { PENDING_REFETCH_MAX, PENDING_REFETCH_MS, createQueryClient, pendingOf, pendingRefetch, type PendingQuery } from '@/lib/queryClient';

/**
 * Owner, 4 Dec 2026: after the access code lists and filters show real details. The server answers a list at once
 * with the people it has already read and counts the rest in identity_pending; every screen asks again a moment later
 * until they are all in - and never keeps asking for ever.
 */

/** A stand-in for a React Query query holding one answer, updated at the given moment. */
const queryWith = (data: unknown, dataUpdatedAt = 1): PendingQuery => ({ state: { data, dataUpdatedAt } });

describe('asking again while people are still being read', () => {
  it('reads the pending count from one page, every page of an infinite list, or nothing', () => {
    expect(pendingOf({ rows: [], identity_pending: 3 })).toBe(3);
    expect(pendingOf({ pages: [{ identity_pending: 2 }, { identity_pending: 1 }, { rows: [] }] })).toBe(3);
    for (const data of [undefined, null, 'text', 7, { rows: [] }, { identity_pending: 0 }, { identity_pending: -1 }, { identity_pending: 'x' }]) {
      expect(pendingOf(data)).toBe(0);
    }
  });

  it('asks again after a second while people are pending, and stops when none are', () => {
    expect(pendingRefetch(queryWith({ identity_pending: 2 }))).toBe(PENDING_REFETCH_MS);
    expect(PENDING_REFETCH_MS).toBe(1_000);
    expect(pendingRefetch(queryWith({ identity_pending: 0 }))).toBe(false);
    expect(pendingRefetch(queryWith({ rows: [] }))).toBe(false);
  });

  it('gives up after PENDING_REFETCH_MAX answers in a row that are still pending, counting answers not calls', () => {
    const query: PendingQuery = { state: { data: { identity_pending: 1 }, dataUpdatedAt: 0 } };
    const q = query;
    for (let answer = 1; answer <= PENDING_REFETCH_MAX; answer += 1) {
      query.state.dataUpdatedAt = answer;
      expect(pendingRefetch(q)).toBe(PENDING_REFETCH_MS);
      expect(pendingRefetch(q), 'asked twice for the same answer').toBe(PENDING_REFETCH_MS);
    }
    query.state.dataUpdatedAt = PENDING_REFETCH_MAX + 1;
    expect(pendingRefetch(q)).toBe(false);
    /* Everyone read: the count starts again for the next time. */
    query.state.data = { identity_pending: 0 };
    expect(pendingRefetch(q)).toBe(false);
    query.state.data = { identity_pending: 1 };
    query.state.dataUpdatedAt = 999;
    expect(pendingRefetch(q)).toBe(PENDING_REFETCH_MS);
  });

  it('is every query\'s default', () => {
    expect(createQueryClient().getDefaultOptions().queries?.refetchInterval).toBe(pendingRefetch);
  });
});
