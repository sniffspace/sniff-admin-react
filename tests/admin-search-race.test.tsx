import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { useServerTable } from '@/hooks/useServerTable';

it('retains the latest filter while a search is waiting and clears both together', async () => {
  const { result } = renderHook(() => useServerTable({ sortable: ['id'], filterKeys: ['state'] }), {
    wrapper: ({ children }) => <MemoryRouter initialEntries={['/spaces?page=3']}>{children}</MemoryRouter>,
  });
  act(() => result.current.setSearch('yard'));
  act(() => result.current.setFilter('state', 'WA'));
  await waitFor(() => expect(result.current.queryParams.search).toBe('yard'));
  expect(result.current.queryParams).toMatchObject({ state: 'WA', page: 1 });
  act(() => { result.current.clearFilters(); result.current.setSearch(''); });
  await waitFor(() => expect(result.current.queryParams.search).toBeUndefined());
  expect(result.current.queryParams.state).toBeUndefined();
});
