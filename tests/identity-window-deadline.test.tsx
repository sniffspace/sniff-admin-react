import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { useIdentityAccess } from '@/modules/identity/useIdentityAccess';
import { identityApi, identityKeys } from '@/modules/identity/api';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('masks an expired window while its renewal request is still waiting for the server', async () => {
  vi.useFakeTimers();
  const client = new QueryClient();
  client.setQueryData(identityKeys.access, { status: 'open', revealed: true, expires_in_seconds: 1, reveal_minutes: 30 });
  const state = vi.spyOn(identityApi, 'state').mockImplementation(() => new Promise(() => {}));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result, unmount } = renderHook(useIdentityAccess, { wrapper });
  expect(result.current.revealed).toBe(true);
  await act(() => vi.advanceTimersByTimeAsync(1050));
  expect(state).toHaveBeenCalledTimes(1);
  expect(result.current.revealed).toBe(false);
  unmount();
  client.clear();
});
