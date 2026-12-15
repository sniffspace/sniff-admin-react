import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProviderBookings } from '@/modules/finance/ProviderBookings';
import { http } from '@/lib/http';

vi.mock('@/modules/identity', () => ({ IdentityAccessBar: () => null }));
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
afterEach(() => { vi.restoreAllMocks(); });

const receipt = {
  id: 42, booking_id: '50001B', booking_state: 'completed', booking_date: '2026-02-04', provider: 'paypal',
  paid_cents: 1000, fee_cents: 0, net_cents: 1000, sync_status: 'synced', response: null, sync_at: null,
};
const page = { rows: [receipt], page: 1, per_page: 25, total: 1, total_pages: 1,
  summary: { synced: 1, paid_cents: 1000, fee_cents: 0, net_cents: 1000 } };

it('sends the booking state and month together and displays the actual saved state with a zero fee', async () => {
  const get = vi.spyOn(http, 'get').mockResolvedValue(page);
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/?booking_state=completed']}>
    <ProviderBookings month={2} year={2026} />
  </MemoryRouter></QueryClientProvider>);
  await screen.findByText('#50001B');
  expect(get).toHaveBeenCalledWith('/transactions/provider-bookings', expect.objectContaining({ params:
    expect.objectContaining({ booking_state: 'completed', date_from: '2026-02-01', date_to: '2026-02-28' }) }));
  expect(screen.getByText('#50001B').closest('tr')).toHaveTextContent('Completed');
  expect(screen.getByText('#50001B').closest('tr')).toHaveTextContent('$0.00');
});

it('returns to the first available page when a sync empties the filtered last page', async () => {
  const get = vi.spyOn(http, 'get').mockResolvedValueOnce({ ...page, page: 3, rows: [] }).mockResolvedValue(page);
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/?page=3&sync_status=synced']}>
    <ProviderBookings month={2} year={2026} />
  </MemoryRouter></QueryClientProvider>);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  expect(get).toHaveBeenLastCalledWith('/transactions/provider-bookings', expect.objectContaining({ params:
    expect.objectContaining({ page: 1, sync_status: 'synced' }) }));
  expect(await screen.findByText('#50001B')).toBeVisible();
});

it('switches a custom range to the clicked month without losing provider and status filters', async () => {
  const get = vi.spyOn(http, 'get').mockResolvedValue(page);
  const wrapper = ({ children }: { children: React.ReactNode }) => <MemoryRouter
    initialEntries={['/?provider=paypal&sync_status=synced&date_from=2026-02-01&date_to=2026-02-03']}>{children}</MemoryRouter>;
  const client = new QueryClient();
  const view = (month: number) => <QueryClientProvider client={client}><ProviderBookings year={2026} month={month} /></QueryClientProvider>;
  const ui = render(view(2), { wrapper });
  await screen.findByText('#50001B');
  expect(screen.getByRole('button', { name: /Custom dates.*01\/02\/2026.*03\/02\/2026/ })).toBeVisible();
  ui.rerender(view(1));
  await waitFor(() => expect(get).toHaveBeenLastCalledWith('/transactions/provider-bookings', expect.objectContaining({ params:
    expect.objectContaining({ date_from: '2026-01-01', date_to: '2026-01-31', page: 1, provider: 'paypal', sync_status: 'synced' }) })));
});

it('clears search, custom dates and filters together and returns to the ledger month', async () => {
  const get = vi.spyOn(http, 'get').mockResolvedValue(page);
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/?provider=stripe&q=50001b&date_from=2026-01-01']}>
    <ProviderBookings month={2} year={2026} />
  </MemoryRouter></QueryClientProvider>);
  await screen.findByText('#50001B');
  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
  await waitFor(() => expect(get).toHaveBeenLastCalledWith('/transactions/provider-bookings', expect.objectContaining({ params:
    expect.objectContaining({ date_from: '2026-02-01', date_to: '2026-02-28', page: 1 }) })));
  expect(screen.getByPlaceholderText('Search booking ID…')).toHaveValue('');
});

it('uses booking colours even when every payment is synced and keeps the finance columns', async () => {
  const rows = ['upcoming', 'completed', 'cancelled'].map((booking_state, index) => ({
    ...receipt, id: 70 + index, booking_id: '999' + index, booking_state,
    visit: { from: '09:00:00', to: '10:00:00', dogs: 2, zone: 'Australia/Sydney', space: { id: 3, name: 'Back Garden' },
      guest: { id: 10, name: 'Visitor', email: null }, host: { id: 11, name: 'Space owner', email: null } },
  }));
  vi.spyOn(http, 'get').mockResolvedValue({ ...page, total: 3, rows });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ProviderBookings /></MemoryRouter></QueryClientProvider>);
  await screen.findByText('#9990');
  for (const [index, tone] of ['info', 'success', 'danger'].entries()) {
    expect(screen.getByText('#999' + index).closest('tr')).toHaveAttribute('data-row-tone', tone);
  }
  for (const name of ['Visit','Space','Guest','Host','Status','Provider fee']) {
    expect(screen.getByRole('columnheader', { name: name === 'Guest' ? /^Guest$/ : new RegExp('^' + name + '(?:$| )') })).toBeVisible();
  }
  expect(screen.queryByRole('columnheader', { name: /Sync status/ })).toBeNull();
});

it('aligns the all-matches total row with booking, guest, provider, fee and net amounts', async () => {
  vi.spyOn(http, 'get').mockResolvedValue({ ...page, total: 28, total_pages: 2,
    rows: [{ ...receipt, booking_cents: 1500, guest_cents: 1200, wallet_cents: 200 }],
    summary: { synced: 26, booking_cents: 42000, guest_cents: 33600, wallet_cents: 5600,
      paid_cents: 26000, fee_cents: 900, net_cents: 25100 } });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <ProviderBookings month={2} year={2026} />
  </MemoryRouter></QueryClientProvider>);
  const payment = (await screen.findByText('#50001B')).closest('tr')!;
  expect(payment).toHaveTextContent('$15.00');
  expect(payment).toHaveTextContent('$12.00');
  expect(payment).toHaveTextContent('$2.00 from wallet');
  const total = screen.getByRole('row', { name: /Total for all matches/ });
  expect(total.closest('tfoot')).not.toBeNull();
  for (const amount of ['$420.00', '$336.00', '$260.00', '$9.00', '$251.00']) expect(total).toHaveTextContent(amount);
  expect(total).toHaveTextContent(/partial/i);
  expect(total.querySelector('[data-column="fee_cents"]')).toHaveTextContent('$9.00');
});

it('keeps a custom date picker visible and filters zero fees without sending a reversed range', async () => {
  const get = vi.spyOn(http, 'get').mockResolvedValue(page);
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <ProviderBookings year={2026} month={2} />
  </MemoryRouter></QueryClientProvider>);
  await screen.findByText('#50001B');
  expect(screen.getByRole('button', { name: 'Custom dates' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  fireEvent.change(screen.getByLabelText('Provider fee ($) maximum'), { target: { value: '0' } });
  await waitFor(() => expect(get).toHaveBeenLastCalledWith('/transactions/provider-bookings',
    expect.objectContaining({ params: expect.objectContaining({ fee_max: 0, date_from: '2026-02-01' }) })));
  fireEvent.change(screen.getByLabelText('Provider fee ($) minimum'), { target: { value: '0.01' } });
  expect(await screen.findByRole('alert')).toHaveTextContent(/minimum/i);
  expect(get).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
  expect(await screen.findByText('#50001B')).toBeVisible();
});
