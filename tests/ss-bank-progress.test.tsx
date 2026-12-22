import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
/* The page's heading has a Back button, so it is drawn inside a router, as the app draws it. */
import { MemoryRouter } from 'react-router';
import { financeApi } from '@/modules/finance/api';
import SSBankPage from '@/modules/finance/SSBankPage';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
vi.mock('@/modules/finance/ProviderBookings', () => ({ ProviderBookings: () => null }));
const amounts = { bookings: 0, gross_cents: 0, host_cents: 0, commission_cents: 0, processing_cents: 0,
  synced: 0, paid_cents: 0, fee_cents: 0, net_cents: 0 };
const review = { ...amounts, bookings: 1, paid_cents: null, fee_cents: null, net_cents: null, fee_status: 'review' as const };
const month = { ...amounts, bookings: 1, gateway_bookings: 1, month: 1, stripe: review, paypal: amounts, other: amounts,
  stripe_fees_cents: null, paypal_fees_cents: 0, paid_cents: null, fee_cents: null, provider_net_cents: null,
  refunds: 0, refunds_cents: 0, admin_credits: 0, admin_credits_cents: 0, stripe_share: null, credits_cents: 0,
  debits_cents: 0, balance_cents: 0, standard_rates: false };
const batch = { examined: 5, synced: 4, skipped: 1, retry: 0, stale: 0, review: 0, has_more: true };

/**
 * Opens a real ledger with an isolated query cache and no payment network.
 *
 * @returns The toolbar and spies for the two finance requests.
 */
async function open() {
  const ledger = vi.spyOn(financeApi, 'ssBank').mockResolvedValue({
    sync_available: true, sync_limit: 5, months: [month], year: 2026, ytd: { ...month, month: 0 },
  });
  const post = vi.spyOn(financeApi, 'syncBank').mockRejectedValue(new Error('Unexpected request'));
  const client = new QueryClient();
  const page = render(<MemoryRouter initialEntries={['/finance/ss-bank']}><QueryClientProvider client={client}><SSBankPage /></QueryClientProvider></MemoryRouter>);
  const button = await screen.findByRole('button', { name: 'Sync' });
  return { page, ledger, post, button, toolbar: within(screen.getByRole('region', { name: 'Payment provider sync' })) };
}

afterEach(() => { vi.restoreAllMocks(); });

it('uses one bounded request on an older API and never starts a client-side batch loop', async () => {
  const { post, ledger, button, toolbar } = await open();
  post.mockResolvedValue(batch);
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(post).toHaveBeenCalledTimes(1);
  expect(ledger).toHaveBeenCalledTimes(2);
  expect(toolbar.getByRole('status')).toHaveTextContent('5 checked · 4 synced');
  expect(toolbar.getByRole('status')).toHaveTextContent('1 skipped');
});

it.each([{ examined: 0, synced: 0, skipped: 0 }, { stale: 1, synced: 3 }, { retry: 1, synced: 3 }])(
  'pauses a stalled or unsafe legacy batch with %j', async condition => {
    const { post, button, toolbar } = await open();
    post.mockResolvedValueOnce({ ...batch, ...condition });
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    expect(post).toHaveBeenCalledTimes(1);
    expect(toolbar.getByRole('status')).toHaveTextContent(/paused/i);
  },
);

it('uses review status for combined paid and net figures when nothing is pending', async () => {
  await open();
  for (const table of screen.getAllByRole('table')) {
    expect(table).not.toHaveTextContent('Awaiting sync');
    expect(table).toHaveTextContent('Review needed');
  }
});

it('stops when server counters disagree and never displays an invalid progress figure', async () => {
  const { post, button, toolbar } = await open();
  post.mockResolvedValueOnce({ ...batch, synced: 7 });
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(post).toHaveBeenCalledTimes(1);
  expect(toolbar.getByRole('alert')).toBeVisible();
  expect(toolbar.getByRole('alert')).not.toHaveTextContent('7 synced');
});

it('clears the busy state if sync availability is lost', async () => {
  const { post, button, ledger, toolbar } = await open();
  post.mockResolvedValue(batch);
  ledger.mockResolvedValue({ sync_available: false, sync_limit: 5, months: [month], year: 2026, ytd: month });
  fireEvent.click(button);
  await waitFor(() => expect(toolbar.getByText(/Ask an administrator/)).toBeVisible());
  expect(toolbar.queryByRole('button', { name: /Stop after/ })).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
});

it('keeps the running balance first and hands Sync to one server job which survives navigation', async () => {
  const { page, ledger, post } = await open();
  page.unmount();
  ledger.mockResolvedValue({ sync_available: true, sync_background: true, sync_limit: 25, months: [month], year: 2026, ytd: month });
  const ready = { ...batch, examined: 0, synced: 0, skipped: 0, state: 'idle' as const, job_id: null };
  const running = { ...batch, state: 'running' as const, job_id: 'job-test' };
  const progress = vi.spyOn(financeApi, 'bankSyncStatus').mockResolvedValue(ready);
  const start = vi.spyOn(financeApi, 'startBankSync').mockResolvedValue(running);
  const stop = vi.spyOn(financeApi, 'stopBankSync').mockResolvedValue({ ...running, state: 'stopping' });
  const mount = () => render(<MemoryRouter initialEntries={['/finance/ss-bank']}><QueryClientProvider client={new QueryClient()}><SSBankPage /></QueryClientProvider></MemoryRouter>);
  const first = mount();
  const button = await screen.findByRole('button', { name: 'Sync' });
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.getAllByRole('region')[0]).toHaveAccessibleName('Running balance');
  fireEvent.click(button);
  fireEvent.click(button);
  expect(await screen.findByText(/5 checked/)).toBeVisible();
  expect(start).toHaveBeenCalledTimes(1);
  expect(post).not.toHaveBeenCalled();
  first.unmount();
  progress.mockResolvedValue(running);
  mount();
  const pause = await screen.findByRole('button', { name: /Stop after/ });
  expect(stop).not.toHaveBeenCalled();
  fireEvent.click(pause);
  await waitFor(() => expect(stop).toHaveBeenCalledWith('job-test'));
  expect(start).toHaveBeenCalledTimes(1);
});

it('recovers from a transient status failure without requiring a refresh or replaying a payment action', async () => {
  const { page, ledger, post } = await open();
  page.unmount();
  ledger.mockResolvedValue({ sync_available: true, sync_background: true, sync_limit: 25, months: [month], year: 2026, ytd: month });
  const idle = { ...batch, examined: 0, synced: 0, skipped: 0, state: 'idle' as const, job_id: null };
  const progress = vi.spyOn(financeApi, 'bankSyncStatus').mockRejectedValueOnce(new Error('Disconnected')).mockResolvedValue(idle);
  const start = vi.spyOn(financeApi, 'startBankSync');
  render(<MemoryRouter initialEntries={['/finance/ss-bank']}><QueryClientProvider client={new QueryClient()}><SSBankPage /></QueryClientProvider></MemoryRouter>);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Sync' })).toBeEnabled(), { timeout: 2500 });
  expect(progress).toHaveBeenCalledTimes(2);
  expect(start).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('uses the current ledger job on first paint without a second progress request', async () => {
  const { page, ledger } = await open();
  page.unmount();
  const sync_job = { ...batch, state: 'running' as const, job_id: 'job-2' };
  ledger.mockResolvedValue({ sync_available: true, sync_background: true, sync_job, sync_limit: 25, months: [month], year: 2026, ytd: month });
  const progress = vi.spyOn(financeApi, 'bankSyncStatus').mockRejectedValue(new Error('Unexpected poll'));
  render(<MemoryRouter initialEntries={['/finance/ss-bank']}><QueryClientProvider client={new QueryClient()}><SSBankPage /></QueryClientProvider></MemoryRouter>);
  expect(await screen.findByText(/5 checked/)).toBeVisible();
  expect(progress).not.toHaveBeenCalled();
});
