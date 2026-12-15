import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { financeApi } from '@/modules/finance/api';
import { http } from '@/lib/http';
import SSBankPage from '@/modules/finance/SSBankPage';

vi.mock('@/modules/identity', () => ({ IdentityAccessBar: () => null }));
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
afterEach(() => { vi.restoreAllMocks(); });

it('keeps the annual summary above payments and exposes the exact split to mouse, keyboard and touch', async () => {
  const provider = { bookings: 1, gross_cents: 0, host_cents: 0, commission_cents: 0, processing_cents: 0,
    synced: 1, paid_cents: 3000, fee_cents: 0, net_cents: 3000 };
  const month = { ...provider, bookings: 2, synced: 2, gateway_bookings: 2, month: 1, other: { ...provider, bookings: 0 },
    stripe: provider, paypal: { ...provider, paid_cents: 1000, fee_cents: 50, net_cents: 950 }, stripe_share: 75,
    stripe_fees_cents: 0, paypal_fees_cents: 50, paid_cents: 4000, fee_cents: 50, provider_net_cents: 3950,
    refunds: 0, refunds_cents: 0, admin_credits: 0, admin_credits_cents: 0, credits_cents: 0, net_cents: 0,
    debits_cents: 0, balance_cents: 0, standard_rates: false };
  vi.spyOn(financeApi, 'ssBank').mockResolvedValue({ sync_available: true, sync_background: true, sync_limit: 25, months: [month], year: 2026, ytd: month });
  vi.spyOn(financeApi, 'bankSyncStatus').mockResolvedValue({ state: 'idle', job_id: null, synced: 0, examined: 0, review: 0, retry: 0, stale: 0, skipped: 0 });
  vi.spyOn(http, 'get').mockResolvedValue({ page: 1, total: 0, rows: [], per_page: 25, total_pages: 0 });
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><SSBankPage /></QueryClientProvider></MemoryRouter>);
  const annual = await screen.findByRole('heading', { name: /Year-to-date summary/ });
  const payments = screen.getByRole('heading', { name: 'Booking payments' });
  expect(annual.compareDocumentPosition(payments) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const stripe = screen.getByRole('button', { name: /Stripe 75%/ });
  const paypal = screen.getByRole('button', { name: /PayPal 25%/ });
  fireEvent.mouseEnter(stripe);
  expect(screen.getByRole('tooltip')).toHaveTextContent(/Stripe.*75%.*\$30.00.*\$0.00.*\$30.00/);
  fireEvent.mouseLeave(stripe);
  fireEvent.focus(paypal);
  expect(screen.getByRole('tooltip')).toHaveTextContent(/PayPal.*25%.*\$10.00.*\$0.50.*\$9.50/);
  fireEvent.keyDown(paypal, { key: 'Escape' });
  expect(screen.queryByRole('tooltip')).toBeNull();
  fireEvent.click(stripe);
  expect(screen.getByRole('tooltip')).toHaveTextContent('75%');
});

it('offers a narrow payment search if the annual aggregate hits its database deadline', async () => {
  const { ApiError } = await import('@/lib/http');
  vi.spyOn(financeApi, 'ssBank').mockRejectedValue(new ApiError('The ledger took too long.', 503, 'too_slow'));
  const get = vi.spyOn(http, 'get').mockResolvedValue({ page: 1, total: 0, rows: [], per_page: 25, total_pages: 0 });
  const start = vi.spyOn(financeApi, 'startBankSync');
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><SSBankPage /></QueryClientProvider></MemoryRouter>);
  const open = await screen.findByRole('button', { name: 'Find booking payments' });
  expect(get).not.toHaveBeenCalled();
  fireEvent.click(open);
  expect(await screen.findByRole('heading', { name: 'Booking payments' })).toBeVisible();
  expect(get).toHaveBeenCalledWith('/transactions/provider-bookings', expect.objectContaining({
    params: expect.objectContaining({ date_from: expect.stringMatching(/-01$/), date_to: expect.any(String) }),
  }));
  expect(screen.queryByRole('region', { name: 'Running balance' })).toBeNull();
  expect(start).not.toHaveBeenCalled();
});
