import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { FilterPanel } from '@/components/common/FilterPanel';
import { Pagination } from '@/components/common/Pagination';
import { ServerTable } from '@/components/common/ServerTable';
import { paging } from './paging-fixtures';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));

/**
 * Renders an ordinary and an extra chip with synchronous local state.
 *
 * @returns The shared filter panel.
 */
function Filters() {
  const [keys, setKeys] = useState(['host', 'active']);
  return <FilterPanel filters={[{ key: 'active', label: 'Active', type: 'boolean' }]}
    activeCount={keys.length} values={keys.includes('active') ? { active: true } : {}}
    extraChips={keys.includes('host') ? [{ key: 'host', label: 'Host', value: 7 }] : []}
    onChange={key => setKeys(keys.filter(k => k !== key))} onClear={() => setKeys([])} />;
}

it('keeps keyboard focus in the toolbar as active filters disappear', async () => {
  const user = userEvent.setup();
  render(<QueryClientProvider client={new QueryClient()}><Filters /></QueryClientProvider>);
  screen.getByRole('button', { name: 'Remove filter Host #7' }).focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Remove filter Active Yes' })).toHaveFocus();
  await user.keyboard(' ');
  expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus();
});

it('returns focus to Filters after clearing every chip', async () => {
  render(<QueryClientProvider client={new QueryClient()}><Filters /></QueryClientProvider>);
  screen.getByRole('button', { name: 'Clear all' }).focus();
  await userEvent.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus();
});

it('honours disabled filter options for checkboxes just as it does for dropdowns', () => {
  const onChange = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <FilterPanel filters={[{ type: 'multiselect', label: 'Account', key: 'account', options: [
      { value: 'host', label: 'Host', disabled: true }, { value: 'dog', label: 'Dog owner' },
    ] }]} values={{}} activeCount={0} onChange={onChange} onClear={vi.fn()} />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  expect(screen.getByRole('checkbox', { name: 'Host' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dog owner' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith('account', ['dog']);
});

it('anchors grouped headings to actual visible column groups including selection', () => {
  const view = render(<ServerTable<{ id: number; name: string; contact: string; dogs: number }> columns={[
    { key: 'id', label: 'ID' }, { key: 'name', label: 'Name', group: 'Guest' },
    { key: 'contact', label: 'Contact', group: 'Guest' }, { key: 'dogs', label: 'Dogs', group: 'Guest' },
  ]} hiddenColumns={new Set(['contact'])} selectable isLoading={false} error={null}
    result={{ rows: [], page: 1, per_page: 25 }} onPage={vi.fn()} onPerPage={vi.fn()} />);
  const groups = view.container.querySelectorAll<HTMLTableColElement>('table > colgroup');
  expect(Array.from(groups, group => group.span)).toEqual([2, 2]);
  expect(screen.getByRole('columnheader', { name: 'Guest' })).toHaveAttribute('scope', 'colgroup');
  expect(screen.getByRole('checkbox', { name: 'Select all rows on this page' })).toBeDisabled();
});

it('moves focus off a newly disabled page arrow without stealing it from other controls', () => {
  const props = { onPage: vi.fn(), onPerPage: vi.fn() };
  const view = render(<Pagination {...props} pagination={paging(1, 25, 30, 25)} />);
  const next = screen.getByRole('button', { name: 'Next page' });
  next.focus();
  fireEvent.click(next);
  expect(props.onPage).toHaveBeenCalledExactlyOnceWith(2);
  view.rerender(<Pagination {...props} pagination={paging(2, 25, 30, 5)} />);
  expect(next).toBeDisabled();
  expect(screen.getByRole('button', { current: 'page' })).toHaveFocus();
  const rows = screen.getByRole('combobox', { name: 'Rows per page' });
  rows.focus();
  view.rerender(<Pagination {...props} pagination={paging(1, 25, 30, 25)} />);
  expect(rows).toHaveFocus();
});
