import { act, renderHook } from '@testing-library/react';
import { keepPreviousData, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { useIdentityAccess } from '@/modules/identity/useIdentityAccess';
import { identityApi, identityKeys } from '@/modules/identity/api';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('removes revealed rows at expiry before a slow response, preserving unrelated unsaved work', async () => {
  vi.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const key = ['customers', 'list'];
  client.setQueryData(identityKeys.access, { status: 'open', revealed: true, expires_in_seconds: 1, reveal_minutes: 30 });
  client.setQueryData(key, { identity_revealed: true, rows: [{ identity: 'ok', name: 'Private test row' }] });
  client.setQueryData(['chat', 'history'], { pages: [{ rows: [{ person: { identity: 'revealed' } }] }] });
  client.setQueryData(['app-pages', 'draft'], { text: 'Unsaved' });
  vi.spyOn(identityApi, 'state').mockImplementation(() => new Promise(() => {}));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result, unmount } = renderHook(() => {
    const access = useIdentityAccess();
    const list = useQuery({ queryKey: key, queryFn: () => new Promise(() => {}), placeholderData: keepPreviousData });
    return { revealed: access.revealed, data: list.data };
  }, { wrapper });
  expect(result.current.data).toBeDefined();
  await act(() => vi.advanceTimersByTimeAsync(1050));
  await act(() => vi.advanceTimersByTimeAsync(10));
  expect(result.current.revealed).toBe(false);
  expect(result.current.data).toBeUndefined();
  expect(client.getQueryData(['chat', 'history'])).toBeUndefined();
  expect(client.getQueryData(['app-pages', 'draft'])).toEqual({ text: 'Unsaved' });
  unmount();
  client.clear();
});
