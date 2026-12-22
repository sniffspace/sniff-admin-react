import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BookingPriceSummary } from '@/modules/bookings/BookingPriceSummary';
import type { CustomerPriceSummary } from '@/modules/bookings/api';

/* Client, 22 Dec 2026: under the price summary show the actual profit:
   (SniffSpace fees + service fees) less the payment provider's charges. */

const PANEL: CustomerPriceSummary = {
  rows: [{ label: 'Bella x 30 minutes', cents: 2250, included: false }], subtotal_cents: null, discount: null, total_cents: 2350,
  host_earnings_cents: 1800, platform_fees: { commission_percent: 20, commission_cents: 450, guest_fee_cents: 100, total_cents: 550 },
};

/**
 * Reads the amount shown on one line of the price summary.
 *
 * @param label - The line's own words.
 * @returns The text of its amount.
 */
function amountOf(label: string): string {
  return screen.getByText(label, { selector: '[data-line-label]' }).closest('div')!.lastElementChild!.textContent ?? '';
}

describe('Price summary: the actual profit', () => {
  it('shows what the provider charged and the fees less that charge', () => {
    render(<BookingPriceSummary panel={{ ...PANEL, profit: { state: 'synced', provider_fee_cents: 71, profit_cents: 479 } }} />);
    expect(amountOf('Payment provider charges')).toBe('− $0.71');
    expect(amountOf('Actual profit')).toBe('$4.79');
    expect(screen.getByText('Total SniffSpace fees less the payment provider’s charges')).toBeInTheDocument();
  });

  it('shows a loss with a minus sign when the provider charged more than the fees', () => {
    render(<BookingPriceSummary panel={{ ...PANEL, profit: { state: 'synced', provider_fee_cents: 611, profit_cents: -61 } }} />);
    expect(amountOf('Actual profit')).toBe('−$0.61');
  });

  it('a booking paid without a card or PayPal: no charge, and the profit is the fees', () => {
    render(<BookingPriceSummary panel={{ ...PANEL, profit: { state: 'none', provider_fee_cents: 0, profit_cents: 550 } }} />);
    expect(amountOf('Payment provider charges')).toBe('$0.00');
    expect(screen.getByText('No card or PayPal payment on this booking')).toBeInTheDocument();
    expect(amountOf('Actual profit')).toBe('$5.50');
  });

  it('a fee that is not synced yet shows no guess', () => {
    render(<BookingPriceSummary panel={{ ...PANEL, profit: { state: 'pending', provider_fee_cents: null, profit_cents: null } }} />);
    expect(amountOf('Payment provider charges')).toBe('Not synced yet');
    expect(screen.getByText('Run Sync on Finance, SS Bank to load the payment fee')).toBeInTheDocument();
    expect(amountOf('Actual profit')).toBe('—');
  });

  it('a database without the payment-fee fields says what is needed', () => {
    render(<BookingPriceSummary panel={{ ...PANEL, profit: { state: 'unavailable', provider_fee_cents: null, profit_cents: null } }} />);
    expect(amountOf('Payment provider charges')).toBe('Not available');
    expect(screen.getByText('Needs the SS Bank database update')).toBeInTheDocument();
    expect(amountOf('Actual profit')).toBe('—');
  });

  it('a summary without the profit (the refund and credit popups) shows neither line', () => {
    render(<BookingPriceSummary panel={PANEL} />);
    expect(screen.queryByText('Actual profit')).toBeNull();
    expect(screen.queryByText('Payment provider charges')).toBeNull();
    expect(screen.getByText('Total SniffSpace fees')).toBeInTheDocument();
  });
});
