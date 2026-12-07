import { afterEach, expect, it, vi } from 'vitest';
import { http } from '@/lib/http';

afterEach(() => vi.unstubAllGlobals());

it('shares simultaneous identical reads and lets one subscriber leave without cancelling the other', async () => {
  let finish!: (response: Response) => void;
  const fetch = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal('fetch', fetch);
  const first = new AbortController();
  const cancelled = http.get('/bookings', { params: { page: 2, per_page: 25 }, signal: first.signal }).catch(e => e);
  const kept = http.get('/bookings', { params: { per_page: 25, page: 2 } });
  await Promise.resolve();
  expect(fetch).toHaveBeenCalledTimes(1);
  first.abort();
  finish(Response.json({ success: '1', message: 'OK', type: 'rows', data: { page: 2 } }));
  await expect(kept).resolves.toEqual({ page: 2 });
  expect(await cancelled).toMatchObject({ name: 'AbortError' });
});

it('keeps different sessions separate and a delayed 401 from an old sign-in cannot clear the new one', async () => {
  const pending: Array<(value: Response) => void> = [];
  const fetch = vi.fn(() => new Promise<Response>(resolve => pending.push(resolve)));
  vi.stubGlobal('fetch', fetch);
  try {
    localStorage.setItem('sniff-admin-token', 'first-fixture');
    const old = http.get('/bookings').catch(error => error);
    await Promise.resolve();
    localStorage.setItem('sniff-admin-token', 'second-fixture');
    const current = http.get('/bookings');
    await Promise.resolve();
    expect(fetch).toHaveBeenCalledTimes(2);
    pending[0]!(Response.json({ success: '0', message: 'Expired', type: 'unauthorised' }, { status: 401 }));
    expect(await old).toMatchObject({ status: 401 });
    expect(localStorage.getItem('sniff-admin-token')).toBe('second-fixture');
    pending[1]!(Response.json({ success: '1', message: 'OK', type: 'rows', data: { page: 1 } }));
    await expect(current).resolves.toEqual({ page: 1 });
  } finally {
    localStorage.removeItem('sniff-admin-token');
  }
});
