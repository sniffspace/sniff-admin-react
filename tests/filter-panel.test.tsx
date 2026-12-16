import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FilterPanel } from '@/components/common/FilterPanel';
import { useServerTable } from '@/hooks/useServerTable';
import type { FilterDef } from '@/types';

const FILTERS: FilterDef[] = [
  { key: 'account_type', label: 'Account', type: 'multiselect', options: [{ value: 'dog', label: 'Dog owner' }, { value: 'space', label: 'Host' }, { value: 'both', label: 'Both' }] },
  { key: 'verified', label: 'Verification', type: 'select', options: [{ value: '1', label: 'Fully verified' }, { value: '0', label: 'Not fully verified' }] },
  { key: 'joined', label: 'Joined', type: 'daterange' },
];
const TABLE = { sortable: ['id'] as const, defaultSort: 'id', defaultOrder: 'desc' as const, filterKeys: ['account_type', 'verified', 'joined'] as const };

/* A page as every list uses it: filters live in the address, the panel reads them back. */
function Page() {
  const table = useServerTable(TABLE);
  return (
    <>
      <FilterPanel filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} />
      <output data-testid="sent">{JSON.stringify(table.queryParams)}</output>
    </>
  );
}

function mount(path = '/list') {
  const router = createMemoryRouter([{ path: '/list', element: <Page /> }], { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const sent = () => JSON.parse(screen.getByTestId('sent').textContent || '{}') as Record<string, unknown>;
const box = (name: string) => screen.getByRole('checkbox', { name });

describe('Filter panel with the address bar', () => {
  it('ticking ONE box keeps it ticked (the bug: a single value read back as text showed as unticked)', async () => {
    const router = mount();
    await userEvent.click(screen.getByRole('button', { name: /Filters/ }));
    await userEvent.click(box('Dog owner'));
    expect(router.state.location.search).toBe('?account_type=dog');
    expect(box('Dog owner')).toBeChecked();
    expect(box('Host')).not.toBeChecked();
    expect(sent().account_type).toBe('dog');
  });

  it('a second box is added to the first, not replacing it; unticking removes only that one', async () => {
    const router = mount();
    await userEvent.click(screen.getByRole('button', { name: /Filters/ }));
    await userEvent.click(box('Dog owner'));
    await userEvent.click(box('Both'));
    expect(box('Dog owner')).toBeChecked();
    expect(box('Both')).toBeChecked();
    expect(new URLSearchParams(router.state.location.search).getAll('account_type')).toEqual(['dog', 'both']);
    expect(sent().account_type).toEqual(['dog', 'both']);
    await userEvent.click(box('Dog owner'));
    expect(box('Dog owner')).not.toBeChecked();
    expect(box('Both')).toBeChecked();
    expect(router.state.location.search).toBe('?account_type=both');
    await userEvent.click(box('Both'));
    expect(router.state.location.search).toBe('');
    expect(sent().account_type).toBeUndefined();
  });

  it('a shared link with one or several values opens with the same boxes ticked and chips shown', async () => {
    mount('/list?account_type=space&verified=0&joined_from=2026-01-01&joined_to=2026-01-31');
    /* With filters applied the panel opens by itself. */
    expect(box('Host')).toBeChecked();
    expect(box('Dog owner')).not.toBeChecked();
    expect(screen.getByLabelText('Verification')).toHaveValue('0');
    expect(screen.getByRole('button', { name: 'Joined 01/01/2026 – 31/01/2026' })).toHaveTextContent('01/01/2026 – 31/01/2026');
    expect(screen.getByText('01/01/2026 – 31/01/2026', { selector: '[class*="chip"] *' })).toBeInTheDocument();
    expect(sent()).toMatchObject({ account_type: 'space', verified: '0', joined_from: '2026-01-01', joined_to: '2026-01-31' });
    expect(screen.getByText(/Host/, { selector: '[class*="chip"] *, [class*="chip"]' })).toBeInTheDocument();
  });

  it('a filter change goes back to page 1; Clear removes every filter', async () => {
    const router = mount('/list?page=4&account_type=dog');
    expect(box('Dog owner')).toBeChecked();
    await userEvent.click(box('Host'));
    expect(new URLSearchParams(router.state.location.search).get('page')).toBeNull();
    const clear = screen.getAllByRole('button', { name: /Clear/ })[0]!;
    await userEvent.click(clear);
    expect(router.state.location.search).toBe('');
    const group = screen.getByRole('group', { name: 'Account' });
    for (const b of within(group).getAllByRole('checkbox')) expect(b).not.toBeChecked();
  });
});
