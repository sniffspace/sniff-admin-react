import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it } from 'vitest';
import { FilterPanel } from '@/components/common/FilterPanel';
import { useServerTable } from '@/hooks/useServerTable';
import type { FilterDef } from '@/types';

function mount(def: FilterDef, link = '/list') {
  function Page() {
    const list = useServerTable({ defaultSort: 'id', sortable: ['id'], filterKeys: [def.key] });
    return <FilterPanel filters={[def]} values={list.params.filters} onChange={list.setFilter} onClear={list.clearFilters} activeCount={list.activeFilterCount} />;
  }
  const router = createMemoryRouter([{ path: '/list', element: <Page /> }], { initialEntries: [link] });
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
  return () => new URLSearchParams(router.state.location.search);
}

it('selects and clears a half-star minimum using the active pill', async () => {
  const params = mount({ type: 'ratingmin', key: 'rating_min', label: 'Minimum rating' });
  await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
  await userEvent.click(screen.getByRole('radio', { name: '3.5 stars' }));
  expect(params().get('rating_min')).toBe('3.5');
  const pill = within(screen.getByRole('list', { name: 'Active filters' })).getByRole('button', { name: 'Remove filter Minimum rating 3.5 stars or more' });
  expect(pill).toHaveTextContent('3.5 stars or more');
  await userEvent.click(pill);
  expect(params().has('rating_min')).toBe(false);
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
});

it('matches an exact review rating and restores both ends of a saved range', async () => {
  const params = mount({ type: 'starrange', key: 'rating', label: 'Rating' }, '/list?rating_min=1.5&rating_max=4');
  expect(within(screen.getByRole('group', { name: 'Minimum stars' })).getByRole('radio', { name: '1.5 stars' })).toBeChecked();
  const top = within(screen.getByRole('group', { name: 'Maximum stars' }));
  await userEvent.click(top.getByRole('radio', { name: '4.5 stars' }));
  expect(params().get('rating_max')).toBe('4.5');
  await userEvent.click(screen.getByRole('button', { name: 'Use exact rating' }));
  await userEvent.click(screen.getByRole('radio', { name: '2 stars' }));
  expect([params().get('rating_min'), params().get('rating_max')]).toEqual(['2', '2']);
  expect(screen.getByRole('button', { name: 'Remove filter Rating 2 stars' })).toHaveTextContent('2 stars');
});
