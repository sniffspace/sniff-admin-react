import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { useServerTable } from '@/hooks/useServerTable';

afterEach(() => vi.useRealTimers());

/**
 * Mounts a server list with a previous address in browser history.
 * @param path - Current address.
 * @returns Hook state and navigation controls.
 */
function list(path: string) {
  return renderHook(() => ({
    table: useServerTable({ sortable: ['id'], filterKeys: ['price', 'active'], cursorParam: 'cursor' }),
    go: useNavigate(),
  }), { wrapper: ({ children }) => <MemoryRouter initialEntries={['/dogs?page=2&q=first', path]}>{children}</MemoryRouter> });
}

it.each(['first', 'second'])('Back wins over a pending search from %s', q => {
  vi.useFakeTimers();
  const { result } = list('/dogs?page=4&q=' + q);
  act(() => result.current.table.setSearch('new term'));
  act(() => { void result.current.go(-1); });
  act(() => vi.advanceTimersByTime(400));
  expect(result.current.table.search).toBe('first');
  expect(result.current.table.queryParams).toMatchObject({ page: 2, search: 'first' });
});

it('a trailing space keeps the current page, cursor and text', () => {
  vi.useFakeTimers();
  const { result } = list('/logs?page=7&q=test&cursor=stable');
  act(() => result.current.table.setSearch('test '));
  act(() => vi.advanceTimersByTime(400));
  expect(result.current.table.search).toBe('test ');
  expect(result.current.table.params.page).toBe(7);
  expect(result.current.table.pageCursor).toBe('stable');
});

it.each(['', '  ', 'Infinity', 'abc', '1e999'])('omits an invalid bound %s while retaining zero and the server page limit', invalid => {
  const { result } = list('/spaces?price_min=0&price_max=' + invalid + '&page=100001');
  expect(result.current.table.queryParams).toEqual({ page: 100000, per_page: 25, order: 'desc', price_min: 0 });
});
