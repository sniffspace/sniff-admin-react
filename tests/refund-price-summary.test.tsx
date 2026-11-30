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
