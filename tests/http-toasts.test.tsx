import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ToastViewport } from '@/components/common/Toast';
import { toast } from '@/hooks/useToast';
import { http } from '@/lib/http';
import { createQueryClient } from '@/lib/queryClient';
import { ApiError } from '@/lib/http';

beforeEach(() => { vi.useFakeTimers(); toast._reset(); });
afterEach(() => { act(() => toast._reset()); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('shows a server success and error as toasts when a mutation has no screen-specific toast', async () => {
  const fetchMock = vi.fn<typeof fetch>();
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: '1', message: 'Dog saved.', type: 'saved', data: {} }), { status: 200 }));
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: '0', message: 'Photo is too large.', type: 'photo', data: null }), { status: 400 }));
  vi.stubGlobal('fetch', fetchMock);
  render(<ToastViewport />);
  await act(async () => { await http.put('/dogs/1', { name: 'Rex' }); });
  act(() => { vi.advanceTimersByTime(800); });
  expect(screen.getByText('Dog saved.')).toBeTruthy();
  await act(async () => { await http.put('/dogs/1', { name: 'Rex' }).catch(() => undefined); });
  act(() => { vi.advanceTimersByTime(800); });
  expect(screen.getByText('Photo is too large.')).toBeTruthy();
});

it('keeps one custom toast when a screen handles the same mutation itself', async () => {
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ success: '1', message: 'Saved.', type: 'saved', data: {} }), { status: 200 })));
  render(<ToastViewport />);
  await act(async () => { await http.post('/dogs', {}); toast.success('Dog draft created.'); });
  act(() => { vi.advanceTimersByTime(800); });
  expect(screen.getByText('Dog draft created.')).toBeTruthy();
  expect(screen.queryByText('Saved.')).toBeNull();
});

it('shows a read error once after Query has finished retrying', async () => {
  const client = createQueryClient();
  render(<ToastViewport />);
  await act(async () => { await client.fetchQuery({ queryKey: ['dogs'], queryFn: async () => { throw new ApiError('Dogs could not be loaded.', 400); } }).catch(() => undefined); });
  expect(screen.getByText('Dogs could not be loaded.')).toBeTruthy();
  await act(async () => { await client.fetchQuery({ queryKey: ['spaces'], queryFn: async () => { throw new ApiError('Dogs could not be loaded.', 400); } }).catch(() => undefined); });
  expect(screen.getAllByText('Dogs could not be loaded.')).toHaveLength(1);
});
