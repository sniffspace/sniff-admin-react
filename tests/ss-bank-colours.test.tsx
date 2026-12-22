import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { financeApi } from '@/modules/finance/api';
import { http } from '@/lib/http';
import styles from '@/modules/finance/SSBankPage.module.css';
import SSBankPage from '@/modules/finance/SSBankPage';

vi.mock('@/modules/identity', () => ({ IdentityAccessBar: () => null }));
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
afterEach(() => { vi.restoreAllMocks(); });

it('reserves directional colour for real money movements across monthly and annual rows', async () => {
  const empty = { bookings: 0, gross_cents: 0, host_cents: 0, commission_cents: 0, processing_cents: 0,
    synced: 0, paid_cents: null, fee_cents: null, net_cents: null };
  const stripe = { ...empty, bookings: 1, gross_cents: 500, host_cents: 400, commission_cents: 100,
    synced: 1, paid_cents: 500, fee_cents: 0, net_cents: 500 };
  const month = { ...stripe, month: 1, gateway_bookings: 1, stripe, paypal: empty, other: empty,
    stripe_share: 100, stripe_fees_cents: 0, paypal_fees_cents: null, provider_net_cents: 500,
    refunds: 1, refunds_cents: 150, admin_credits: 0, admin_credits_cents: 0, credits_cents: 100,
    debits_cents: 150, net_cents: -50, balance_cents: -50, standard_rates: false };
  vi.spyOn(financeApi, 'ssBank').mockResolvedValue({
    sync_available: true, sync_limit: 25, months: [month], year: 2026, ytd: { ...month, month: 0 },
  });
  vi.spyOn(http, 'get').mockResolvedValue({ page: 1, total: 0, rows: [], per_page: 25, total_pages: 0 });
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><SSBankPage /></QueryClientProvider></MemoryRouter>);

  const annual = await screen.findByRole('table', { name: /Year-to-date/ });
  /* The page is headed like every other screen, and the date and search filters are cleared in one place. */
  expect(screen.getByRole('heading', { level: 1, name: 'SS Bank' })).not.toHaveClass('visually-hidden');
  expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
  const { positive, negative, neutral, strong } = styles;
  if (!positive || !negative || !neutral || !strong) throw new Error('Missing SS Bank amount styles');
  const rows = within(annual).getAllByRole('row').slice(1);
  const columns = within(annual).getAllByRole('columnheader').map(cell => cell.textContent);
  expect(rows).toHaveLength(2);
  for (const row of rows) {
    const cells = within(row).getAllByRole('cell');
    expect(cells[columns.indexOf('SS fee') - 1]).toHaveClass(positive);
    expect(cells[columns.indexOf('Net movement') - 1]).toHaveClass(negative, strong);
    for (const name of ['Stripe fees', 'PayPal fees', 'Guest proc. fees']) {
      expect(cells[columns.indexOf(name) - 1]).toHaveClass(neutral);
    }
    expect(cells[columns.indexOf('Closing balance') - 1]).toHaveTextContent('−$0.50');
  }
  const monthly = within(screen.getByRole('table', { name: /monthly summary/ }));
  const payout = within(monthly.getByRole('row', { name: /Host payouts/ })).getAllByRole('cell');
  expect(payout.at(-2)).toHaveClass(negative);
  expect(payout.at(-1)).not.toHaveClass(negative);
});
