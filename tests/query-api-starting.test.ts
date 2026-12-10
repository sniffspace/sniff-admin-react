import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/http';
import { API_STARTING_RETRY_MAX, API_STARTING_RETRY_MS, createQueryClient, retryDelay, shouldRetry } from '@/lib/queryClient';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useToast', () => ({ toast: { error: toastError, success: vi.fn() } }));

/**
 * Owner, 9 Dec 2026: while node-admin is starting, the dev proxy answers 503 "api_starting". A screen waits for the
 * server - asking again every second for about ten seconds - instead of showing "Could not load data"; every other
 * failure is treated exactly as before.
 */
const starting = () => new ApiError('The admin server is starting. Please try again in a moment.', 503, 'api_starting');

afterEach(() => {
  toastError.mockReset();
  vi.useRealTimers();
});

describe('a read while the admin server is starting', () => {
  it('is asked again up to API_STARTING_RETRY_MAX times, once a second', () => {
    expect([API_STARTING_RETRY_MAX, API_STARTING_RETRY_MS]).toEqual([10, 1_000]);
    for (let failures = 0; failures < API_STARTING_RETRY_MAX; failures += 1) {
      expect(shouldRetry(failures, starting())).toBe(true);
      expect(retryDelay(failures, starting())).toBe(1_000);
    }
    expect(shouldRetry(API_STARTING_RETRY_MAX, starting())).toBe(false);
  });

  it('treats every other failure exactly as before: one more try for no server or a 5xx, none for a 4xx or a timeout', () => {
    expect(shouldRetry(0, new ApiError('Request failed (500).', 500))).toBe(true);
    expect(shouldRetry(1, new ApiError('Request failed (500).', 500))).toBe(false);
    expect(shouldRetry(0, new ApiError('Request failed (503).', 503, 'service_unavailable'))).toBe(true);
    expect(shouldRetry(1, new ApiError('Request failed (503).', 503, 'service_unavailable'))).toBe(false);
    expect(shouldRetry(0, new ApiError('No connection.', 0, 'network'))).toBe(true);
    expect(shouldRetry(0, new ApiError('Took too long.', 0, 'timeout'))).toBe(false);
    expect(shouldRetry(0, new ApiError('Not found.', 404, 'not_found'))).toBe(false);
    expect(shouldRetry(0, new Error('plain'))).toBe(false);
    /* React Query's own delay for everything else: doubling from a second, at most thirty. */
    expect([0, 1, 2, 5, 9].map((n) => retryDelay(n, new ApiError('x', 500)))).toEqual([1_000, 2_000, 4_000, 30_000, 30_000]);
  });

  it('is what every query of the admin uses, and saves are still never repeated', () => {
    const defaults = createQueryClient().getDefaultOptions();
    expect(defaults.queries?.retry).toBe(shouldRetry);
    expect(defaults.queries?.retryDelay).toBe(retryDelay);
    expect(defaults.mutations?.retry).toBe(false);
  });

  it('shows the screen once the server answers, with no error toast on the way', async () => {
    vi.useFakeTimers();
    const client = createQueryClient();
    let asks = 0;
    const read = client.fetchQuery({
      queryKey: ['who-is-signed-in'],
      queryFn: async () => {
        asks += 1;
        if (asks <= 3) throw starting();
        return { id: 1 };
      },
    });
    await vi.advanceTimersByTimeAsync(3_500);
    await expect(read).resolves.toEqual({ id: 1 });
    expect(asks).toBe(4);
    expect(toastError).not.toHaveBeenCalled();
  });

  it('still says so when the server does not come back', async () => {
    vi.useFakeTimers();
    const client = createQueryClient();
    const read = client.fetchQuery({ queryKey: ['never-up'], queryFn: async () => { throw starting(); } });
    const settled = read.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(API_STARTING_RETRY_MAX * API_STARTING_RETRY_MS + 500);
    expect(await settled).toBeInstanceOf(ApiError);
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});
