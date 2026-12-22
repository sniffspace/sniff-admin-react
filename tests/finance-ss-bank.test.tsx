import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
/* The page's heading has a Back button, so it is drawn inside a router, as the app draws it. */
import { MemoryRouter } from 'react-router';
import { financeApi } from '@/modules/finance/api';
import SSBankPage from '@/modules/finance/SSBankPage';

const access = vi.hoisted(() => ({ adjust: false }));
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: (permission: string) => permission === 'finance.view' || access.adjust }) }));
vi.mock('@/modules/finance/ProviderBookings', () => ({
  ProviderBookings: ({ month, year }: { month: number; year: number }) => <div>Synced booking records {month}/{year}</div>,
}));
const zero = { bookings: 0, gross_cents: 0, host_cents: 0, commission_cents: 0, processing_cents: 0, synced: 0, paid_cents: null, net_cents: null, fee_cents: null };
const stripe = { bookings: 1, gross_cents: 5000, host_cents: 4000, commission_cents: 1000, processing_cents: 100, synced: 1, paid_cents: 4200, fee_cents: 85, net_cents: 4115 };
const jan = {
  ...stripe, stripe, paypal: zero, other: zero, month: 1, stripe_fees_cents: 85, paypal_fees_cents: null,
  gateway_bookings: 1, provider_net_cents: 4115,
  refunds: 0, refunds_cents: 0, admin_credits: 1, admin_credits_cents: 49, stripe_share: 100,
  credits_cents: 1100, debits_cents: 49, net_cents: 1051, balance_cents: 21051, standard_rates: true,
};
const feb = {
  ...jan, ...zero, stripe: zero, stripe_fees_cents: null, stripe_share: null, month: 2, admin_credits: 0, admin_credits_cents: 0,
  gateway_bookings: 0, provider_net_cents: null,
  credits_cents: 0, refunds: 1, refunds_cents: 5100, debits_cents: 5100, net_cents: -5100, balance_cents: 15951,
};
const ytd = { ...jan, month: 0, refunds: 1, refunds_cents: 5100, debits_cents: 5149, net_cents: -4049, balance_cents: 15951 };
const data = { year: 2026, months: [jan, feb], ytd, sync_available: true, sync_limit: 5 };

/**
 * Mounts SS Bank with a cache owned by this test.
 *
 * @returns The rendered page.
 */
function openBank() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<MemoryRouter initialEntries={['/finance/ss-bank']}><QueryClientProvider client={client}><SSBankPage /></QueryClientProvider></MemoryRouter>);
}

afterEach(() => {
  access.adjust = false;
  vi.restoreAllMocks();
});

it('allows keyboard scrolling of both ledger tables after the month buttons', async () => {
  vi.spyOn(financeApi, 'ssBank').mockResolvedValue(data);
  const user = userEvent.setup();
  openBank();
  (await screen.findByRole('button', { name: 'Feb 2026' })).focus();
  await user.tab();
  expect(screen.getByRole('region', { name: 'Monthly ledger figures' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('region', { name: 'Year-to-date figures' })).toHaveFocus();
});

it('opens the latest month and updates the table, debits, fees and chart without another request', async () => {
  const api = vi.spyOn(financeApi, 'ssBank').mockResolvedValue(data);
  const user = userEvent.setup();
  openBank();
  expect(await screen.findByRole('button', { name: 'Feb 2026' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('No gateway payments')).toBeInTheDocument();
  expect(screen.getByText('Synced booking records 2/2026')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sync' })).not.toBeInTheDocument();
  expect(within(screen.getByRole('table', { name: /Feb 2026/ })).getAllByText('−$51.00').length).toBeGreaterThan(0);
  await user.click(screen.getByRole('button', { name: 'Jan 2026' }));
  const summary = within(screen.getByRole('table', { name: /Jan 2026/ }));
  expect(summary.getAllByText('+$10.51')).toHaveLength(2);
  expect(summary.queryByText('Unavailable')).not.toBeInTheDocument();
  expect(within(summary.getByRole('row', { name: /PayPal fees/ })).getAllByText('$0.00')).toHaveLength(2);
  expect(screen.getByRole('img', { name: /Stripe.*42.00/ })).toBeInTheDocument();
  expect(screen.getAllByText('$41.15').length).toBeGreaterThan(0);
  expect(screen.getByText('Synced booking records 1/2026')).toBeInTheDocument();
  expect(screen.getByText(/Admin credits · 1/)).toBeInTheDocument();
  const annual = within(screen.getByRole('table', { name: /Year-to-date/ }));
  expect(annual.getByText('−$40.49')).toBeInTheDocument();
  expect(annual.getAllByText('$159.51')).toHaveLength(2);
  expect(api).toHaveBeenCalledTimes(1);
});

it('blocks Sync when the schema is unavailable and never opens settlement records', async () => {
  access.adjust = true;
  const legacy = { ...jan, stripe: { ...stripe, synced: 0, paid_cents: null, fee_cents: null, net_cents: null },
    stripe_fees_cents: null, paid_cents: null, fee_cents: null, provider_net_cents: null, stripe_share: null, synced: 0 };
  vi.spyOn(financeApi, 'ssBank').mockResolvedValue({ ...data, months: [legacy], ytd: legacy, sync_available: false });
  openBank();
  expect(await screen.findByRole('button', { name: 'Sync' })).toBeDisabled();
  expect(screen.getByText(/database update/i)).toBeInTheDocument();
  expect(screen.queryByText(/Unavailable/i)).not.toBeInTheDocument();
  expect(within(screen.getByRole('table', { name: /Jan 2026/ })).getAllByText('Setup required').length).toBeGreaterThan(0);
  expect(within(screen.getByRole('table', { name: /Year-to-date/ })).getAllByText('Setup required').length).toBeGreaterThan(0);
  expect(screen.queryByText(/Synced booking records/)).not.toBeInTheDocument();
});

it('explains an unsynced or unresolved fee in the monthly and annual reports', async () => {
  const missing = { ...zero, bookings: 1 };
  const waiting = {
    ...jan, stripe: { ...missing, fee_status: 'pending' as const }, paypal: { ...missing, fee_status: 'review' as const },
    paid_cents: null, fee_cents: null, provider_net_cents: null, gateway_bookings: 2,
    stripe_fees_cents: null, paypal_fees_cents: null, stripe_share: null, synced: 0,
  };
  vi.spyOn(financeApi, 'ssBank').mockResolvedValue({ ...data, months: [waiting], ytd: waiting });
  openBank();
  const monthly = within(await screen.findByRole('table', { name: /Jan 2026/ }));
  const annual = within(screen.getByRole('table', { name: /Year-to-date/ }));
  for (const region of [monthly, annual]) {
    expect(region.getAllByText('Awaiting sync').length).toBeGreaterThan(0);
    expect(region.getAllByText('Review needed').length).toBeGreaterThan(0);
  }
  expect(screen.queryByText(/Unavailable/i)).not.toBeInTheDocument();
});

it('applies a single bounded Sync, explains partial coverage and refreshes the ledger', async () => {
  access.adjust = true;
  const partial = { ...jan, gateway_bookings: 3, stripe: { ...stripe, bookings: 3 } };
  const api = vi.spyOn(financeApi, 'ssBank').mockResolvedValue({ ...data, months: [partial], ytd: partial });
  const result = { synced: 1, examined: 3, review: 1, skipped: 0, retry: 1, stale: 0, has_more: true };
  let finish!: (value: typeof result) => void;
  const pending = new Promise<typeof result>(resolve => { finish = resolve; });
  const sync = vi.spyOn(financeApi, 'syncBank').mockReturnValue(pending);
  const user = userEvent.setup();
  openBank();
  const button = await screen.findByRole('button', { name: 'Sync' });
  expect(screen.getAllByText(/1 of 3/).length).toBeGreaterThan(0);
  await user.dblClick(button);
  expect(sync).toHaveBeenCalledTimes(1);
  expect(button).toBeDisabled();
  expect(screen.getByText(/Syncing up to 5 bookings/)).toBeInTheDocument();
  finish(result);
  expect(await screen.findByText(/1 synced/)).toBeInTheDocument();
  await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
  expect(button).toBeEnabled();
});

it('allows a retry after a failed Sync without hiding the last recorded figures', async () => {
  access.adjust = true;
  vi.spyOn(financeApi, 'ssBank').mockResolvedValue(data);
  const sync = vi.spyOn(financeApi, 'syncBank').mockRejectedValue(new Error('Unavailable'));
  const user = userEvent.setup();
  openBank();
  const button = await screen.findByRole('button', { name: 'Sync' });
  await user.click(button);
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Feb 2026' })).toBeInTheDocument();
  expect(button).toBeEnabled();
  expect(sync).toHaveBeenCalledTimes(1);
});

it('shows loading, retry and empty states without retaining old money', async () => {
  const api = vi.spyOn(financeApi, 'ssBank').mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ ...data, months: [] });
  const user = userEvent.setup();
  openBank();
  expect(screen.getByText('Loading SS Bank')).toBeInTheDocument();
  expect(document.querySelectorAll('[data-bank-skeleton="metric"]')).toHaveLength(4);
  expect(document.querySelector('[data-bank-skeleton="chart"]')).toBeInTheDocument();
  expect(document.querySelectorAll('[data-bank-skeleton="table"]')).toHaveLength(2);
  expect(screen.queryByRole('button', { name: 'Sync' })).not.toBeInTheDocument();
  await user.click(within(await screen.findByRole('alert')).getByRole('button'));
  expect(await screen.findByText('No ledger entries')).toBeInTheDocument();
  expect(api).toHaveBeenCalledTimes(2);
});

/* Owner, 21 Dec 2026: "Info only" on some lines, a dash on others and $0.00 on the rest said the same thing
   three ways. Every line that leaves the bank balance alone now reads "No change"; the lines that move it
   keep their amount. (Added after the wording change, to hold it in place.) */
it('says "No change" on every monthly line that leaves the bank balance alone', async () => {
  vi.spyOn(financeApi, 'ssBank').mockResolvedValue(data);
  const user = userEvent.setup();
  openBank();
  await user.click(await screen.findByRole('button', { name: 'Jan 2026' }));
  const table = screen.getByRole('table', { name: /Jan 2026/ });
  expect(within(table).getByRole('columnheader', { name: 'Bank effect on the SniffSpace bank balance' })).toBeInTheDocument();
  const effect = (line: string) => {
    const cells = within(within(table).getByRole('row', { name: new RegExp(`^${line}`) })).getAllByRole('cell');
    return cells[cells.length - 1]!.textContent;
  };
  for (const line of ['Total payments received', 'Gross sales', 'Host payouts', 'Stripe fees', 'PayPal fees', 'Net to SniffSpace']) {
    expect(effect(line), line).toBe('No change');
  }
  expect(effect('SniffSpace fee')).toBe('+$10.00');
  expect(effect('Guest processing fee')).toBe('+$1.00');
  expect(within(table).queryByText('Info only')).toBeNull();
});
