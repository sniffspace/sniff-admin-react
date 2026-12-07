import { paging } from './paging-fixtures';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { AuthProvider } from '@/context/AuthContext';

describe('List controls and their results', () => {
  it('shows an end-only date filter from a shared link and lets the admin clear it', async () => {
    const change = vi.fn();
    render(<DateRangePicker label="Visit date" value={{ to: '2026-01-20' }} onChange={change} />);
    expect(screen.getByRole('button', { name: 'Visit date' })).toHaveTextContent('Until 20/01/2026');
    await userEvent.click(screen.getByRole('button', { name: 'Clear Visit date' }));
    expect(change).toHaveBeenCalledWith(undefined);
  });

  it('returns keyboard focus to the search field after clearing the search', async () => {
    const change = vi.fn();
    render(<SearchInput label="Search bookings" value="Garden" onChange={change} />);
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(change).toHaveBeenCalledWith('');
    expect(screen.getByRole('searchbox', { name: 'Search bookings' })).toHaveFocus();
  });

  it('offers the shared calendar on a single-day list filter', async () => {
    render(<QueryClientProvider client={new QueryClient()}>
      <FilterPanel filters={[{ type: 'date', key: 'date', label: 'Day' }]} values={{}} activeCount={0} onChange={vi.fn()} onClear={vi.fn()} />
    </QueryClientProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Choose day' }));
    expect(screen.getByRole('dialog', { name: 'Day: choose a date' })).toBeVisible();
  });

  it('shows one accurate result range in pagination, including a partial page and empty results', () => {
    const client = new QueryClient();
    const table = (total: number) => (
      <MemoryRouter><QueryClientProvider client={client}><AuthProvider>
        <ServerTable columns={[{ key: 'id', label: 'ID' }]} isLoading={false} error={null}
          result={{ rows: total ? [{ id: 9 }] : [], total, page: 1, per_page: 25, total_pages: Math.ceil(total / 25), pagination: paging(1, 25, total, total ? 1 : 0) }}
          onPage={vi.fn()} onPerPage={vi.fn()} />
      </AuthProvider></QueryClientProvider></MemoryRouter>
    );
    const view = render(table(121));
    const count = screen.getByText('Showing 1–1 of 121');
    expect(count.closest('nav')).toBe(screen.getByRole('navigation', { name: 'Pagination' }));
    view.rerender(table(1));
    expect(screen.getByText('Showing 1–1 of 1')).toBeVisible();
    view.rerender(table(0));
    expect(screen.getByText('0 records')).toBeVisible();
  });
});
