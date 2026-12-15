import { act, renderHook } from '@testing-library/react';
import { useQueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryProvider } from '@/app/providers/QueryProvider';
import { session } from '@/lib/session';
import { http } from '@/lib/http';
import type { SessionUser } from '@/types';

const user: SessionUser = { id: 1, name: 'Test admin', email: '', avatar: 'TA', role: { id: 2, name: 'Team' }, permissions: ['dogs.view', 'dogs.edit'] };
beforeEach(() => session.set('first', user));
afterEach(() => { vi.unstubAllGlobals(); session.clear(); });

it('drops previously loaded data when another tab switches accounts', () => {
  const view = renderHook(() => useQueryClient(), { wrapper: QueryProvider });
  const original = view.result.current;
  original.setQueryData(['dogs'], 'first account');
  act(() => session.updateUser({ ...user, name: 'Updated' }));
  expect(view.result.current).toBe(original);
  act(() => {
    localStorage.setItem('sniff-admin-token', 'second');
    localStorage.setItem('sniff-admin-user', JSON.stringify({ ...user, id: 2 }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'sniff-admin-token' }));
  });
  expect(view.result.current.getQueryData(['dogs'])).toBeUndefined();
  expect(original.getQueryData(['dogs'])).toBeUndefined();
  view.unmount();
});

it('clears protected results on a permission change, preserving them on a reorder', () => {
  const view = renderHook(() => useQueryClient(), { wrapper: QueryProvider });
  const client = view.result.current;
  client.setQueryData(['dogs'], 'private');
  act(() => session.updateUser({ ...user, permissions: ['dogs.edit', 'dogs.view'] }));
  expect(view.result.current).toBe(client);
  act(() => session.updateUser({ ...user, permissions: [] }));
  expect(view.result.current.getQueryData(['dogs'])).toBeUndefined();
  view.unmount();
});

it.each(['GET', 'POST', 'CSV'])('discards a late %s result after sign-out', async kind => {
  let respond!: (response: Response) => void;
  const waiting = new Promise<Response>(resolve => { respond = resolve; });
  const fetcher = vi.fn(() => waiting);
  vi.stubGlobal('fetch', fetcher);
  const action = kind === 'CSV' ? http.download('/export') : kind === 'GET' ? http.get('/dogs') : http.post('/roles', {}, { quiet: true });
  await Promise.resolve();
  expect(fetcher).toHaveBeenCalledOnce();
  session.clear();
  respond(kind === 'CSV' ? new Response('data') : Response.json({ success: '1', data: 'old result' }));
  await expect(action).rejects.toMatchObject({ name: 'AbortError' });
});

it('never trusts a malformed local permission list', () => {
  localStorage.setItem('sniff-admin-user', JSON.stringify({ ...user, permissions: {} }));
  expect(session.user).toBeNull();
});
