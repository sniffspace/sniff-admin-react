import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { RefundBookingDialog } from '@/modules/bookings/RefundBookingDialog';
import { bookingsApi } from '@/modules/bookings/api';

afterEach(() => vi.restoreAllMocks());

it('shows the original booking price beside the outstanding adjustments, then reviews only the selected entries', async () => {
  vi.spyOn(bookingsApi, 'refundQuote').mockResolvedValue({ bookings: [{
    id: 17, code: '50017', total_cents: 2100, fee_cents: 100,
    price_summary: { rows: [{ label: 'Tilly', cents: 2000, included: false }], discount: null, subtotal_cents: null,
      total_cents: 2100, host_earnings_cents: 1600,
      platform_fees: { commission_cents: 400, commission_percent: 20, guest_fee_cents: 100, total_cents: 500 } },
    guest: { amount: 1300, posted_cents: 700, recorded: false, balance: 700, description: 'Guest refund' },
    host: { amount: 1600, posted_cents: 0, recorded: false, balance: 2000, description: 'Host debit' },
  }] });
  const save = vi.spyOn(bookingsApi, 'recordRefund');
  render(<QueryClientProvider client={new QueryClient()}><RefundBookingDialog open bookingId={17} code="50017" onClose={vi.fn()} onDebit={vi.fn()} /></QueryClientProvider>);
  const modal = within(await screen.findByRole('dialog'));
  const summary = (await modal.findByRole('heading', { name: 'Price Summary' })).closest('section')!;
  expect(within(summary).getByText('$21.00')).toBeInTheDocument();
  expect(within(summary).getByText('20% commission ($4.00) + $1.00 guest booking fee')).toBeInTheDocument();
  expect(within(summary).getByText('Remaining guest refund').nextElementSibling).toHaveTextContent('$13.00');
  expect(within(summary).getByText('Remaining host debit').nextElementSibling).toHaveTextContent('$16.00');
  await userEvent.type(modal.getByLabelText(/Reason/), 'Partial refund');
  await userEvent.click(modal.getByRole('button', { name: 'Review refund' }));
  expect(modal.getByText(/Guest wallet.*Credit \$13.00/)).toBeInTheDocument();
  expect(modal.getByText(/Host earnings.*Debit \$16.00/)).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
});

it('shows the actual profit under the popup’s price summary when the quote carries it, as the booking page does', async () => {
  /* Owner, 23 Dec 2026: the refund popup's price summary stopped at the fees and showed no actual profit. */
  vi.spyOn(bookingsApi, 'refundQuote').mockResolvedValue({ bookings: [{
    id: 17, code: '50017', total_cents: 2100, fee_cents: 100,
    price_summary: { rows: [{ label: 'Tilly', cents: 2000, included: false }], discount: null, subtotal_cents: null,
      total_cents: 2100, host_earnings_cents: 1600,
      platform_fees: { commission_cents: 400, commission_percent: 20, guest_fee_cents: 100, total_cents: 500 },
      profit: { state: 'synced', provider_fee_cents: 71, profit_cents: 429 } },
    guest: { amount: 1300, posted_cents: 700, recorded: false, balance: 700, description: 'Guest refund' },
    host: { amount: 1600, posted_cents: 0, recorded: false, balance: 2000, description: 'Host debit' },
  }] });
  render(<QueryClientProvider client={new QueryClient()}><RefundBookingDialog open bookingId={17} code="50017" onClose={vi.fn()} onDebit={vi.fn()} /></QueryClientProvider>);
  const modal = within(await screen.findByRole('dialog'));
  const summary = within((await modal.findByRole('heading', { name: 'Price Summary' })).closest('details')!);
  expect(summary.getByText('Payment provider charges').closest('div')).toHaveTextContent('− $0.71');
  expect(summary.getByText('Actual profit').closest('div')).toHaveTextContent('$4.29');
});

it('a gift card booking: the card’s share is its own line, goes back onto the card, and cannot be more than is left', async () => {
  vi.spyOn(bookingsApi, 'refundQuote').mockResolvedValue({ bookings: [{
    id: 10, code: '50010', total_cents: 7600, fee_cents: 100,
    price_summary: { rows: [{ label: 'Tilly', cents: 7500, included: false }], discount: null, subtotal_cents: null,
      total_cents: 7600, host_earnings_cents: 6000,
      platform_fees: { commission_cents: 1500, commission_percent: 20, guest_fee_cents: 100, total_cents: 1600 } },
    guest: { amount: 5000, posted_cents: 0, recorded: false, balance: 0, description: 'Guest refund' },
    host: { amount: 0, posted_cents: 0, recorded: false, balance: 2000, description: 'Host debit' },
    gift_card: { id: 8, share_cents: 2500, restored_cents: 0, used_cents: 2500, amount: 2500, missing: false },
  }] });
  const save = vi.spyOn(bookingsApi, 'recordRefund');
  render(<QueryClientProvider client={new QueryClient()}><RefundBookingDialog open bookingId={10} code="50010" onClose={vi.fn()} onDebit={vi.fn()} /></QueryClientProvider>);
  const modal = within(await screen.findByRole('dialog'));
  const summary = (await modal.findByRole('heading', { name: 'Price Summary' })).closest('section')!;
  expect(within(summary).getByText('Remaining guest refund').nextElementSibling).toHaveTextContent('$50.00');
  expect(within(summary).getByText('Remaining gift card share').nextElementSibling).toHaveTextContent('$25.00');
  const card = modal.getByLabelText('Back onto the card ($)') as HTMLInputElement;
  expect(card.value).toBe('25.00');
  await userEvent.type(modal.getByLabelText(/Reason/), 'Cancelled');
  await userEvent.clear(card);
  await userEvent.type(card, '25.01');
  await userEvent.click(modal.getByRole('button', { name: 'Review refund' }));
  expect(modal.getByRole('alert')).toHaveTextContent('Only $25.00 can go back onto the gift card for booking #50010.');
  await userEvent.clear(card);
  await userEvent.type(card, '25.00');
  await userEvent.click(modal.getByRole('button', { name: 'Review refund' }));
  expect(modal.getByText(/Gift card · Back onto the card \$25\.00/)).toBeInTheDocument();
  expect(modal.getByText(/Guest wallet.*Credit \$50\.00/)).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
});

it('a gift card that no longer exists says so and offers no amount box', async () => {
  vi.spyOn(bookingsApi, 'refundQuote').mockResolvedValue({ bookings: [{
    id: 10, code: '50010', total_cents: 7600, fee_cents: 100,
    price_summary: { rows: [], discount: null, subtotal_cents: null, total_cents: 7600, host_earnings_cents: 6000,
      platform_fees: { commission_cents: 1500, commission_percent: 20, guest_fee_cents: 100, total_cents: 1600 } },
    guest: { amount: 5000, posted_cents: 0, recorded: false, balance: 0, description: 'Guest refund' },
    host: { amount: 0, posted_cents: 0, recorded: false, balance: 2000, description: 'Host debit' },
    gift_card: { id: 8, share_cents: 2500, restored_cents: 0, used_cents: 0, amount: 0, missing: true },
  }] });
  render(<QueryClientProvider client={new QueryClient()}><RefundBookingDialog open bookingId={10} code="50010" onClose={vi.fn()} onDebit={vi.fn()} /></QueryClientProvider>);
  const modal = within(await screen.findByRole('dialog'));
  expect(await modal.findByText(/gift card this booking used no longer exists/)).toBeInTheDocument();
  expect(modal.queryByLabelText('Back onto the card ($)')).toBeNull();
});

it('a friend’s visit whose completion credit cannot be placed shows the server’s reason on the host side', async () => {
  vi.spyOn(bookingsApi, 'refundQuote').mockResolvedValue({ bookings: [{
    id: 100, code: '500100B', total_cents: 2350, fee_cents: 100,
    price_summary: { rows: [], discount: null, subtotal_cents: null, total_cents: 2350, host_earnings_cents: 1800,
      platform_fees: { commission_cents: 450, commission_percent: 20, guest_fee_cents: 100, total_cents: 550 } },
    guest: { amount: 2250, posted_cents: 0, recorded: false, balance: 0, description: 'Guest refund' },
    host: { amount: 0, posted_cents: 0, recorded: false, balance: 2000, description: 'Host debit', unclear: true,
      note: "The host's completion credit under this shared friend code cannot be matched to this visit. Settle the host side by hand." },
  }] });
  render(<QueryClientProvider client={new QueryClient()}><RefundBookingDialog open bookingId={100} code="500100B" onClose={vi.fn()} onDebit={vi.fn()} /></QueryClientProvider>);
  const modal = within(await screen.findByRole('dialog'));
  expect(await modal.findByText(/cannot be matched to this visit\. Settle the host side by hand\./)).toBeInTheDocument();
});
