// Owner, 4 Dec 2026: "Booking filters not working proper, not results coming proper". On the Bookings list,
// ticking "Card" and then "PayPal" 120 ms later left only PayPal ticked, and the list showed 16 bookings instead
// of 96. The router draws an address change as a transition (about 250 ms on the dev server). A change made
// before that redraw was built on the address as last drawn, both by the checkbox list and by react-router's
// setSearchParams, so it threw the first change away. Here two changes land in one act(), before any redraw.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { AdminRouter } from '@/app/AdminRouter';
import { FilterPanel } from '@/components/common/FilterPanel';
import { useServerTable } from '@/hooks/useServerTable';
import type { FilterDef } from '@/types';

const FILTERS: FilterDef[] = [
  { key: 'payment', label: 'Paid by', type: 'multiselect', options: [{ value: 'card', label: 'Card' }, { value: 'paypal', label: 'PayPal' }, { value: 'wallet', label: 'Wallet' }] },
  { key: 'review', label: 'Reviews', type: 'select', options: [{ value: 'guest_given', label: 'Guest reviewed' }] },
];
const TABLE = { sortable: ['id', 'total_cents'], defaultSort: 'id', defaultOrder: 'desc' as const, filterKeys: ['payment', 'review'] };

/** A list page as every admin list wires it: the filters live in the address and the panel reads them back. */
function Page() {
  const table = useServerTable(TABLE);
  return (
    <>
      <FilterPanel filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} />
      <output data-testid="sent">{JSON.stringify(table.queryParams)}</output>
    </>
  );
}

/**
 * Mounts the page in a data router drawn exactly as the admin's App draws its pages.
 *
 * @param path - The address to open.
 * @returns The router, to read the address it holds.
 */
function mount(path = '/list') {
  const router = createMemoryRouter([{ path: '/list', element: <Page /> }], { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AdminRouter router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const box = (name: string) => screen.getByRole('checkbox', { name });
const payments = (router: ReturnType<typeof mount>) => new URLSearchParams(router.state.location.search).getAll('payment');

describe('Filters changed quickly, before the list redraws', () => {
  it('two boxes ticked one after the other both stay ticked and both reach the server', async () => {
    const router = mount();
    await userEvent.click(screen.getByRole('button', { name: /Filters/ }));
    act(() => {
      fireEvent.click(box('Card'));
      fireEvent.click(box('PayPal'));
    });
    expect(payments(router)).toEqual(['card', 'paypal']);
    expect(box('Card')).toBeChecked();
    expect(box('PayPal')).toBeChecked();
    expect(JSON.parse(screen.getByTestId('sent').textContent || '{}').payment).toEqual(['card', 'paypal']);
  });

  it('two boxes unticked one after the other are both removed, and nothing else changes', async () => {
    const router = mount('/list?payment=card&payment=paypal&payment=wallet&review=guest_given');
    /* With filters already chosen the panel opens by itself. */
    expect(box('Card')).toBeChecked();
    act(() => {
      fireEvent.click(box('Card'));
      fireEvent.click(box('PayPal'));
    });
    expect(payments(router)).toEqual(['wallet']);
    expect(new URLSearchParams(router.state.location.search).get('review')).toBe('guest_given');
    expect(box('Card')).not.toBeChecked();
    expect(box('PayPal')).not.toBeChecked();
    expect(box('Wallet')).toBeChecked();
  });

  it('a sort and a filter changed together both stay (each change builds on the one before it)', () => {
    let router: ReturnType<typeof createMemoryRouter> | undefined;
    const wrapper = ({ children }: { children: ReactNode }) => {
      router ??= createMemoryRouter([{ path: '/list', element: children }], { initialEntries: ['/list?page=3'] });
      return <AdminRouter router={router} />;
    };
    const { result } = renderHook(() => useServerTable(TABLE), { wrapper });
    act(() => {
      result.current.sort('total_cents');
      result.current.setFilter('review', 'guest_given');
      result.current.setFilter('payment', ['card']);
    });
    expect(result.current.queryParams).toMatchObject({ sort: 'total_cents', order: 'asc', review: 'guest_given', payment: 'card', page: 1 });
  });

  it('the admin draws its pages through AdminRouter, so the real screen gets the same fix', () => {
    const app = readFileSync(resolve(__dirname, '../src/app/App.tsx'), 'utf8');
    expect(app).toMatch(/<AdminRouter router=\{router\} \/>/);
    expect(app).not.toMatch(/<RouterProvider\b/);
  });
});
