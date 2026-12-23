import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RefundBookingDialog } from '@/modules/bookings/RefundBookingDialog';
import { bookingsApi } from '@/modules/bookings/api';
import type { RefundQuote } from '@/modules/bookings/api';

/* Owner, 22 Dec 2026: the popup exists for the guest wallet and the host earnings, and the price summary pushed
   both off a small screen. Client, the same day: the host amount to deduct comes pre-filled. */

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const PRICES = { rows: [{ label: 'Bella x 30 minutes', cents: 2250, included: false }], discount: null, subtotal_cents: null,
  total_cents: 2350, host_earnings_cents: 1800, platform_fees: { commission_cents: 450, commission_percent: 20, guest_fee_cents: 100, total_cents: 550 } };

/**
 * Builds a one-booking quote with the host side the test needs.
 *
 * @param host - The host side's own fields.
 * @returns The quote the popup loads.
 */
function quoteWith(host: Partial<RefundQuote['bookings'][number]['host']>): RefundQuote {
  return { bookings: [{ id: 100, code: '500100', total_cents: 2350, fee_cents: 100, price_summary: PRICES,
    guest: { amount: 2250, posted_cents: 0, recorded: false, balance: 5812, description: 'Refund for Space Booking ID 500100' },
    host: { amount: 0, posted_cents: 0, recorded: false, balance: 2940, description: 'Refund for booking ID 500100', ...host } }] } as RefundQuote;
}

/**
 * Opens the popup on a quote.
 *
 * @param quote - The quote the server would answer.
 * @returns Queries scoped to the popup.
 */
async function openPopup(quote: RefundQuote) {
  vi.spyOn(bookingsApi, 'refundQuote').mockResolvedValue(quote);
  render(<QueryClientProvider client={new QueryClient()}><RefundBookingDialog open bookingId={100} code="500100" onClose={vi.fn()} onDebit={vi.fn()} /></QueryClientProvider>);
  const modal = within(await screen.findByRole('dialog'));
  /* A quote with linked bookings shows one guest wallet for each. */
  await modal.findAllByRole('group', { name: 'Guest wallet' });
  return modal;
}

/**
 * Makes the test window answer media queries as a screen of one width.
 *
 * @param width - The pretend window width in pixels.
 */
function screenWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return { matches: min ? width >= Number(min[1]) : false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined };
  });
}

describe('Refund popup: the wallets come first', () => {
  it('what is left to record leads its own box: the guest refund in the guest wallet, the host debit in the host earnings, above the notes', async () => {
    /* Owner, 23 Dec 2026: the two figures stood in a strip of their own, away from the wallet each belongs to. */
    const modal = await openPopup(quoteWith({ amount: 0, share_cents: 1800, held_cents: 0 }));
    const guest = modal.getByRole('group', { name: 'Guest wallet' });
    const host = modal.getByRole('group', { name: 'Host earnings' });
    const prices = modal.getByRole('heading', { name: 'Price Summary' });
    const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const guestLeft = within(guest).getByText('Remaining guest refund');
    const hostLeft = within(host).getByText('Remaining host debit');
    expect(guestLeft.nextElementSibling).toHaveTextContent('$22.50');
    expect(hostLeft.nextElementSibling).toHaveTextContent('$0.00');
    expect(within(guest).queryByText('Remaining host debit')).toBeNull();
    expect(within(host).queryByText('Remaining guest refund')).toBeNull();
    expect(before(guestLeft, within(guest).getByText('Current balance'))).toBe(true);
    expect(before(hostLeft, within(host).getByText('Current balance'))).toBe(true);
    expect(before(hostLeft, within(host).getByText(/^No debit is suggested/))).toBe(true);
    expect(before(guest, host)).toBe(true);
    expect(before(host, prices)).toBe(true);
  });

  it('a gift card’s remaining share leads the gift card box', async () => {
    const quote = quoteWith({ amount: 1800, share_cents: 1800, held_cents: 1800 });
    quote.bookings[0]!.gift_card = { id: 8, share_cents: 2500, restored_cents: 0, used_cents: 2500, amount: 2500, missing: false };
    const modal = await openPopup(quote);
    const card = within(modal.getByRole('group', { name: 'Gift card' }));
    const left = card.getByText('Remaining gift card share');
    expect(left.nextElementSibling).toHaveTextContent('$25.00');
    expect(Boolean(left.compareDocumentPosition(card.getByText('Paid by this card')) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it('the reason sits under the two wallets, in their column, before the price summary', async () => {
    /* Owner, 23 Dec 2026: the reason stood alone under the whole popup and left a gap beside the price summary. */
    const modal = await openPopup(quoteWith({ amount: 1800, share_cents: 1800, held_cents: 1800 }));
    const host = modal.getByRole('group', { name: 'Host earnings' });
    const reason = modal.getByLabelText(/Reason/);
    const prices = modal.getByRole('heading', { name: 'Price Summary' });
    const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(host, reason)).toBe(true);
    expect(before(reason, prices)).toBe(true);
    expect(host.parentElement!.parentElement!.contains(reason)).toBe(true);
  });

  it('with linked bookings the one reason follows every booking, in the wallets column', async () => {
    const quote = quoteWith({ amount: 1800, share_cents: 1800, held_cents: 1800 });
    quote.bookings.push({ ...quote.bookings[0]!, id: 101, code: '500100B' });
    const modal = await openPopup(quote);
    const reasons = modal.getAllByLabelText(/Reason/);
    expect(reasons).toHaveLength(1);
    const summaries = modal.getAllByRole('heading', { name: 'Price Summary' });
    expect(summaries).toHaveLength(2);
    expect(Boolean(summaries[1]!.compareDocumentPosition(reasons[0]!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it('on a wide screen the price summary is open beside the wallets', async () => {
    screenWidth(1366);
    const modal = await openPopup(quoteWith({ amount: 1800, share_cents: 1800, held_cents: 1800 }));
    const prices = modal.getByRole('heading', { name: 'Price Summary' }).closest('details')!;
    expect(prices.open).toBe(true);
    expect(within(prices).getByText('Total Order Value (AUD)')).toBeVisible();
  });

  it('on a small screen the price summary is folded under the wallets and opens on a press', async () => {
    screenWidth(390);
    const modal = await openPopup(quoteWith({ amount: 1800, share_cents: 1800, held_cents: 1800 }));
    const prices = modal.getByRole('heading', { name: 'Price Summary' }).closest('details')!;
    expect(prices.open).toBe(false);
    await userEvent.click(modal.getByRole('heading', { name: 'Price Summary' }));
    expect(prices.open).toBe(true);
  });
});

describe('Refund popup: the host amount to deduct', () => {
  it('comes pre-filled with what the host holds for this visit, and says where the figure comes from', async () => {
    const modal = await openPopup(quoteWith({ amount: 900, share_cents: 1800, held_cents: 900 }));
    const host = within(modal.getByRole('group', { name: 'Host earnings' }));
    expect((host.getByLabelText('Amount ($)') as HTMLInputElement).value).toBe('9.00');
    expect(host.getByText('Suggested debit: $9.00. The host’s share of this booking is $18.00 and the host holds $9.00 for it.')).toBeInTheDocument();
  });

  it('a host who was never credited for the booking: nothing is suggested, the reason is given, and one press uses the share', async () => {
    const modal = await openPopup(quoteWith({ amount: 0, share_cents: 1800, held_cents: 0 }));
    const host = within(modal.getByRole('group', { name: 'Host earnings' }));
    const amount = host.getByLabelText('Amount ($)') as HTMLInputElement;
    expect(amount.value).toBe('0.00');
    expect(host.getByText('No debit is suggested: the host has not been credited for this booking, so there is nothing to take back. The host’s share is $18.00.')).toBeInTheDocument();
    await userEvent.click(host.getByRole('button', { name: 'Use the host’s share ($18.00)' }));
    expect(amount.value).toBe('18.00');
    await userEvent.type(modal.getByLabelText(/Reason/), 'Host agreed to return it');
    await userEvent.click(modal.getByRole('button', { name: 'Review refund' }));
    expect(modal.getByText(/Host earnings.*Debit \$18\.00/)).toBeInTheDocument();
  });

  it('a host side the server could not match keeps its own reason and offers no share button', async () => {
    const modal = await openPopup(quoteWith({ amount: 0, share_cents: 1800, held_cents: 0, unclear: true, note: 'Settle the host side by hand.' }));
    const host = within(modal.getByRole('group', { name: 'Host earnings' }));
    expect(host.getByText('Settle the host side by hand.')).toBeInTheDocument();
    expect(host.queryByRole('button', { name: /Use the host’s share/ })).toBeNull();
    expect(host.queryByText(/No debit is suggested/)).toBeNull();
  });

  it('an older answer without the share figures shows the amount and no hint', async () => {
    const modal = await openPopup(quoteWith({ amount: 1600 }));
    const host = within(modal.getByRole('group', { name: 'Host earnings' }));
    expect((host.getByLabelText('Amount ($)') as HTMLInputElement).value).toBe('16.00');
    expect(host.queryByText(/Suggested debit/)).toBeNull();
  });
});
