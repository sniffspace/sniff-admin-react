import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { FilterPanel } from '@/components/common/FilterPanel';
import { RowLegend } from '@/components/common/RowLegend';
import { RoleColumnDefaults } from '@/components/columns/RoleColumns';
import { ServerTable } from '@/components/common/ServerTable';
import { ColumnProvider } from '@/components/columns/ColumnProvider';
import { http } from '@/lib/http';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({
  user: { id: 8, role: { id: 4 }, permissions: ['customers.view'] }, can: (key: string) => policy.full || key === 'customers.view',
}) }));
afterEach(() => { policy.full = false; vi.restoreAllMocks(); });

const policy = vi.hoisted(() => ({ full: false }));
const list = 'customers.view:customers';
const initial = { enabled: true, personal: {}, defaults: { [list]: ['dogs', 'retired'] } };
const columns = [
  { key: 'id', label: 'ID', alwaysVisible: true },
  { key: 'dogs', label: 'Dogs', group: 'Guest' },
  { key: 'name', label: 'Name', group: 'Guest' },
  { key: 'contact', label: 'Contact' },
  { key: 'credit', label: 'Credit' },
] as const;
const row = { id: 42, name: 'Alex', dogs: 2, contact: 'Restricted', credit: 'A$16' };

/**
 * Renders a real grouped table with an inaccessible column and a role default.
 * @param data - The effective preference snapshot.
 * @returns A test view and the preferences write spy.
 */
function mount(data = initial) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(http, 'get').mockResolvedValue(data);
  const put = vi.spyOn(http, 'put').mockResolvedValue({ ...initial, personal: { [list]: [] } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/customers?page=2']}>
    <ColumnProvider><ServerTable columns={[...columns]} hiddenColumns={new Set(['contact'])} selectable
      result={{ rows: [row], page: 2, per_page: 25 }} totals={{ label: 'Total', cells: { credit: 'A$16' } }}
      onPage={vi.fn()} onPerPage={vi.fn()} isLoading={false} error={null} /></ColumnProvider>
  </MemoryRouter></QueryClientProvider>);
  return put;
}

test('a role preference filters actual groups, preserves protected cells and supports a personal override', async () => {
  const put = mount();
  await waitFor(() => expect(screen.queryByRole('columnheader', { name: 'Dogs' })).toBeNull());
  expect(screen.getByText('Guest')).toHaveAttribute('colspan', '1');
  fireEvent.click(await screen.findByRole('button', { name: 'Columns' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Column visibility' }));
  expect(dialog.queryByText('Contact')).toBeNull();
  expect(dialog.getByRole('checkbox', { name: 'ID' })).toBeDisabled();
  fireEvent.click(dialog.getByRole('checkbox', { name: 'Dogs' }));
  expect(screen.getByText('Guest', { selector: 'th' })).toHaveAttribute('colspan', '2');
  fireEvent.click(dialog.getByRole('button', { name: 'Save columns' }));
  await waitFor(() => expect(put).toHaveBeenCalledWith('/column-visibility/me', { list, hidden: [] }, expect.anything()));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByText('Total')).toHaveAttribute('colspan', '4');
  expect(screen.getByRole('checkbox', { name: 'Select row 42' })).toBeInTheDocument();
});

test('search and Cancel do not write preferences or leave a stale table preview', async () => {
  const put = mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Columns' }));
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.change(dialog.getByRole('searchbox'), { target: { value: ' doGs ' } });
  expect(dialog.queryByRole('checkbox', { name: 'Name' })).toBeNull();
  fireEvent.click(dialog.getByRole('checkbox', { name: 'Dogs' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('columnheader', { name: 'Dogs' })).toBeNull();
  expect(put).not.toHaveBeenCalled();
});

test('reset inherits the role again and a failed save lets the administrator retry', async () => {
  const put = mount({ ...initial, personal: { [list]: [] } });
  put.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(initial);
  fireEvent.click(await screen.findByRole('button', { name: 'Columns' }));
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Reset to default' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Save columns' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(/save/i);
  fireEvent.click(dialog.getByRole('button', { name: 'Save columns' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(put).toHaveBeenLastCalledWith('/column-visibility/me', { list, hidden: null }, expect.anything());
  expect(screen.queryByRole('columnheader', { name: 'Dogs' })).toBeNull();
});

test('switching the feature off restores permitted columns but keeps protected data out', async () => {
  mount({ ...initial, enabled: false });
  await waitFor(() => expect(http.get).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: 'Columns' })).toBeNull();
  expect(screen.getByRole('columnheader', { name: 'Dogs' })).toBeVisible();
  expect(screen.queryByText('Restricted')).toBeNull();
});

test('a table without filters keeps the column control in the header without adding a row', async () => {
  mount();
  const button = await screen.findByRole('button', { name: 'Columns' });
  expect(button).toHaveTextContent('Columns');
  expect(button.closest('th')).toBeInTheDocument();
  expect(screen.getAllByRole('rowgroup')[0]?.querySelectorAll('tr')).toHaveLength(2);
  fireEvent.click(button);
  expect(screen.queryByLabelText('Apply to')).toBeNull();
});

test('moving the first heading keeps the dialog, and never triggers a sort', async () => {
  const client = new QueryClient();
  vi.spyOn(http, 'get').mockResolvedValue(initial);
  const sort = vi.fn();
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/customers']}>
    <ColumnProvider><ServerTable columns={[{ key: 'id', label: 'Number', sortable: true }, { key: 'name', label: 'Name' }]}
      result={{ rows: [row], page: 1, per_page: 25 }} onSort={sort}
      onPage={vi.fn()} onPerPage={vi.fn()} isLoading={false} error={null} /></ColumnProvider>
  </MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Columns' }));
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.click(dialog.getByRole('checkbox', { name: 'Number' }));
  expect(screen.getByRole('button', { name: 'Columns' }).closest('th')).toHaveTextContent('Name');
  fireEvent.click(dialog.getByRole('checkbox', { name: 'Name' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('at least one');
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(sort).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Number' }));
  expect(sort).toHaveBeenCalledExactlyOnceWith('id');
});

for (const withLegend of [true, false]) {
  test('the column button shares the filter bar ' + (withLegend ? 'beside Row colours' : 'without a legend'), async () => {
    const client = new QueryClient();
    vi.spyOn(http, 'get').mockResolvedValue(initial);
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/customers']}>
      <ColumnProvider>
        <FilterPanel filters={[{ key: 'role', label: 'Role', type: 'select', options: [] }]}
          onClear={vi.fn()} onChange={vi.fn()} values={{}} activeCount={0}
          aside={withLegend ? <RowLegend items={[{ label: 'Active', tone: 'success' }]} /> : undefined} />
        <ServerTable columns={[...columns]} rowActions={[{ key: 'go', label: 'Open', onSelect: vi.fn() }]}
          result={{ rows: [row], page: 1, per_page: 25 }} onPage={vi.fn()} onPerPage={vi.fn()} isLoading={false} error={null} />
      </ColumnProvider>
    </MemoryRouter></QueryClientProvider>);
    const button = await screen.findByRole('button', { name: 'Columns' });
    const bar = screen.getByRole('button', { name: 'Filters' }).parentElement!;
    expect(button).toHaveTextContent('Columns');
    expect(bar).toContainElement(button);
    if (withLegend) expect(screen.getByRole('note').parentElement).toContainElement(button);
    expect(screen.getByRole('columnheader', { name: 'Actions' })).not.toContainElement(button);
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('dialog')).toHaveTextContent('My view');
  });
}

test('the role list chooser includes the separate guest ledger and site lists but excludes chat', async () => {
  policy.full = true;
  vi.spyOn(http, 'get').mockResolvedValue(initial);
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/roles/1']}>
    <ColumnProvider><RoleColumnDefaults role={{ id: 1, name: 'Manager', full_access: true, access_level: 'admin',
      access_type: 'all', users: 2, permissions: [], updated_date: null }} /></ColumnProvider>
  </MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Set default columns' }));
  expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
  for (const name of ['Guest transactions', 'Saved sections', 'Templates', 'Redirects']) {
    expect(screen.getByRole('link', { name })).toBeVisible();
  }
});
