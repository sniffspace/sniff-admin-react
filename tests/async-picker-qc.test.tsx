import { paging } from './paging-fixtures';
import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AsyncCheckboxPicker } from '@/modules/coupons/AsyncCheckboxPicker';

afterEach(() => vi.restoreAllMocks());

it('loads the default option page by API, then searches and pages on the server', async () => {
  const calls: Array<{ search?: string; page?: number; ids?: string }> = [];
  const fetchOptions = vi.fn(async (params: { search?: string; page?: number; ids?: string }) => {
    calls.push({ ...params });
    return { rows: Array.from({ length: 25 }, (_, index) => ({ id: index + 1, label: `Customer ${index + 1}`, detail: '' })),
      pagination: paging(params.page || 1, 25, 500_000, 25), total: 500_000, page: params.page || 1, per_page: 25, total_pages: 20_000 };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>
    <AsyncCheckboxPicker kind="customers" label="Select customer" single source="picker-qc" selected={[]} onChange={() => {}} fetchOptions={fetchOptions} />
  </QueryClientProvider>);

  expect(calls).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Select customer' }));
  await waitFor(() => expect(calls).toEqual([{ search: '', page: 1 }]));
  expect(await screen.findByText('Page 1 of 20,000')).toBeInTheDocument();
  expect(screen.getAllByRole('checkbox')).toHaveLength(25);

  fireEvent.change(screen.getByRole('searchbox', { name: 'Search customers' }), { target: { value: 'K' } });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search customers' }), { target: { value: 'Kim' } });
  await waitFor(() => expect(calls).toContainEqual({ search: 'Kim', page: 1 }));
  expect(calls).not.toContainEqual({ search: 'K', page: 1 });

  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await waitFor(() => expect(calls).toContainEqual({ search: 'Kim', page: 2 }));
});
