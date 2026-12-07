// Owner, 3 Dec 2026: "Bookings list me giftcard ka bhi mention karo kisne itna kara ... abhi identify nhi ho para hai
// or verify bhi nhi ho para hai" - a gift-card booking could be neither found nor checked (the list said only
// "Nothing to pay"). Each booking now names its gift card or coupon, who bought the card, and whether the card's
// own history records the same amount. Fixtures and mount are the bookings list tests' own (tests/bookings.test.tsx).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import BookingsPage from '@/modules/bookings/BookingsPage';
import BookingDetailPage from '@/modules/bookings/BookingDetailPage';
import type { Permission } from '@/types';

const person = (id: number, name: string, email: string | null = `p${id}@example.com`) => ({ id, name, email, identity: 'ok' });
const ROW = (o: Record<string, unknown> = {}) => ({
  id: 47062, code: '50047062', space: { id: 565, name: 'Big Yard' }, guest: person(700, 'Donna Evans'), host: person(501, "Sarah O'Brien"), date: '2026-11-02', from: '09:00 am', to: '11:00 am', zone: 'AEDT',
  status: 'upcoming', status_label: 'Upcoming', cancelled_by: null, total_cents: 2100, discount_cents: 0, paid_cents: 2100, wallet_cents: 0, payment: 'card', payment_label: 'Card', dogs: 2,
  booked: '2026-10-24T09:15:00.000Z', invited_friends: false, joined: null, guest_reviewed: false, host_reviewed: true, ...o,
});
const LIST = {
  rows: [ROW(), ROW({ id: 47061, code: '50047061', status: 'cancelled', status_label: 'Cancelled', cancelled_by: 'host', discount_cents: 300, paid_cents: 1800, payment: 'paypal', payment_label: 'PayPal', wallet_cents: 500 })],
  total: 2, page: 1, per_page: 25, total_pages: 1, all_count: 47133, counts: { upcoming: 721, completed: 42503, cancelled: 3909, other: 0 }, notice: null,
};
const RECORD = {
  booking: { id: 47062, code: '50047062', status: 'cancelled', status_label: 'Cancelled', date: '2026-11-02', from: '09:00 am', to: '11:00 am', zone: 'AEDT', booked: '2026-10-24T09:15:00.000Z', completed: null, comment: 'Gate code 1234', adults: 2, adult_names: 'Donna, Tom', kids: 1, invited_friends: true, joined: null },
  space: { id: 565, name: 'Big Yard', address: '1 Park St, Bondi NSW 2026', listed: true },
  guest: { ...person(700, 'Donna Evans'), mobile: '0400 000 000' },
  host: { ...person(501, "Sarah O'Brien"), mobile: null },
  money: {
    total_cents: 2100, guest_fee_cents: 100, commission_cents: 340, dog_fee_cents: 0, gst_cents: 0, discount_cents: 300, discount_title: 'DC-08-26SNIFF', discount_kind: 'coupon', discount_host_pays: true,
    price_summary: {rows:[{label:'Maya x 2 hours',cents:2000,included:false}],platform_fees:{commission_percent:20,commission_cents:340,guest_fee_cents:100,total_cents:440},host_earnings_cents:1360,subtotal_cents:2000,discount:{label:'Coupon Code (DC-08-26SNIFF)',cents:300},total_cents:1800},
    paid_cents: 1800, wallet_cents: 500, other_cents: 1300, payment: 'card', payment_label: 'Card', payment_reference: 'pi_3UMy', host_earns_cents: 1360, gift_card_cents: 0, sniffspace_keeps_cents: 440,
  },
  cancellation: { by: 'host', by_label: 'The host', who: person(501, "Sarah O'Brien"), reason: 'Yard flooded' },
  dogs: [{ id: 1, dog_id: 33, name: 'Rex', gender: 'Male', size: 'Intermediate (12-27kg)', weight: '20', desexed: 'Yes', cost_cents: 500, photo: null, vaccination_on_file: true }],
  timeline: [{ id: 1, status: 'upcoming', label: 'Booked', amount_cents: 2100, at: '2026-10-24T09:15:00.000Z' }, { id: 2, status: 'cancelled', label: 'Cancelled', amount_cents: 2000, at: '2026-10-25T10:00:00.000Z' }],
  reschedules: [{ id: 3, date: '2026-11-02', from: '09:00 am', to: '11:00 am', at: '2026-10-24T12:00:00.000Z' }],
  reviews: [],
  wallet: [{ id: 5, person: person(700, 'Donna Evans'), type: 'credit', description: 'Credit - booking cancellation for ID 50047062', amount_cents: 2000, balance_cents: 2500, day: '2026-10-25' }],
  host_ledger: [{ id: 6, person: person(501, "Sarah O'Brien"), type: 'debit', description: 'Booking cancel for Big Yard', amount_cents: 340, paid_out: false, paid_day: null, day: '2026-10-25' }],
  linked: [{ id: 47063, code: '50047062B', relation: 'friend', status: 'cancelled', status_label: 'Cancelled', guest: person(702, 'Tom Nguyen'), total_cents: 1100 }],
  invitations: [{ id: 9, name: 'Tom', email: 'tom@example.com', accepted: true }],
  chat: { messages: 4, last_at: '2026-10-24T13:00:00.000Z' },
  notice: null,
};

type Handler = (method: string, path: string) => { status?: number; body: unknown } | undefined;
let calls: { method: string; path: string }[];
let handler: Handler;
const ok = (data: unknown) => ({ body: { success: '1', message: 'ok', type: 'ok', data } });

beforeEach(() => {
  calls = [];
  handler = () => undefined;
  toast._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '') + url.search;
      const method = (init?.method || 'GET').toUpperCase();
      calls.push({ method, path });
      let answer = handler(method, path);
      if (!answer) {
        if (path === '/auth/me') answer = ok(session.user);
        else if (/^\/bookings(\?|$)/.test(path)) answer = ok(LIST);
        else if (path === '/bookings/47062?history=paged') answer = ok(RECORD);
        else if (path === '/bookings/1?history=paged') answer = { status: 404, body: { success: '0', message: 'That booking does not exist.', type: 'not_found', data: null } };
        else answer = ok({});
      }
      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

function mount(path: string, permissions: Permission[] = ['bookings.view', 'bookings.export', 'customers.view', 'spaces.view']) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter(
    [
      { path: '/bookings', element: <BookingsPage /> },
      { path: '/bookings/:id', element: <BookingDetailPage /> },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}

const GIFT = {
  kind: 'gift', label: 'Gift card', amount_cents: 2100,
  card: { id: 31, code: '•••• EF56', bought_by: { kind: 'no_account', id: null, name: 'Sarah S****' }, missing: false },
  history: { used_cents: 2100, restored_cents: 0 }, matches: true,
};
const GIFT_ROWS = [
  ROW({ id: 501, code: '501', discount_cents: 2100, paid_cents: 0, payment: 'free', payment_label: 'Nothing to pay', discount: GIFT }),
  ROW({ id: 502, code: '502', discount_cents: 0, paid_cents: 2100, discount: { ...GIFT, amount_cents: 0, card: { id: 32, code: '•••• 9X2Q', bought_by: { kind: 'account', id: 900, name: 'Ken L****' }, missing: false }, history: { used_cents: 5000, restored_cents: 0 }, matches: false } }),
  ROW({ id: 503, code: '503', discount_cents: 2100, paid_cents: 0, discount: { ...GIFT, card: { id: 33, code: null, bought_by: null, missing: true }, history: null, matches: false } }),
  ROW({ id: 504, code: '504', status: 'cancelled', status_label: 'Cancelled', discount_cents: 2100, paid_cents: 0, discount: { ...GIFT, card: { ...GIFT.card, bought_by: { kind: 'guest', id: 700, name: null } }, history: { used_cents: 2100, restored_cents: 2100 } } }),
  ROW({ id: 505, code: '505', discount_cents: 2100, paid_cents: 0, discount: { ...GIFT, card: { ...GIFT.card, bought_by: { kind: 'admin', id: null, name: null } } } }),
  ROW({ id: 506, code: '506', discount_cents: 300, paid_cents: 1800, discount: { kind: 'coupon', label: 'Coupon', amount_cents: 300, title: 'DC-08-26SNIFF' } }),
  ROW({ id: 507, code: '507', discount: null }),
];
const giftList = () => {
  handler = (_m, p) => (/^\/bookings\?/.test(p) ? ok({ ...LIST, rows: GIFT_ROWS, total: GIFT_ROWS.length }) : undefined);
};

/**
 * Finds a booking's "Gift card / coupon" cell by the column's own header.
 *
 * @param {string} code - The booking code shown in the row.
 * @returns {HTMLElement} The cell.
 */
const giftCell = (code: string) => {
  const index = screen.getAllByRole('columnheader').findIndex((h) => h.textContent?.includes('Gift card / coupon'));
  expect(index).toBeGreaterThan(-1);
  const row = screen.getByRole('link', { name: new RegExp(`#${code}\\b`) }).closest('tr')!;
  const cell = within(row).getAllByRole('cell')[index];
  if (!cell) throw new Error(`booking #${code} has no gift card / coupon cell`);
  return cell;
};

describe('Bookings list: gift cards', () => {
  it('each booking names its gift card, who bought it, and whether the card’s history agrees; a coupon names its code', async () => {
    giftList();
    mount('/bookings', ['bookings.view', 'customers.view', 'discounts.view']);
    await screen.findByRole('link', { name: /#501\b/ });

    const paid = within(giftCell('501'));
    expect(paid.getByText('Gift card $21.00')).toBeInTheDocument();
    expect(paid.getByRole('link', { name: 'Card •••• EF56' })).toHaveAttribute('href', '/marketing/gift-cards/31');
    expect(paid.getByText('Bought by Sarah S**** (no account)')).toBeInTheDocument();
    expect(paid.queryByText(/Card history|Does not match/)).toBeNull();

    const legacy = within(giftCell('502'));
    expect(legacy.getByText('Gift card $0.00')).toBeInTheDocument();
    expect(legacy.getByRole('link', { name: 'Card •••• 9X2Q' })).toHaveAttribute('href', '/marketing/gift-cards/32');
    const buyer = legacy.getByRole('link', { name: 'Ken L****' });
    expect(buyer).toHaveAttribute('href', '/customers/900');
    expect(buyer.parentElement!.textContent).toBe('Bought by Ken L****');
    expect(legacy.getByText('Card history: $50.00').textContent).toBe('Does not match: Card history: $50.00');

    const missing = within(giftCell('503'));
    expect(missing.getByText('Card #33 not found')).toBeInTheDocument();
    expect(missing.queryByRole('link')).toBeNull();
    expect(missing.getByText('Not in the card’s history')).toBeInTheDocument();

    const putBack = within(giftCell('504'));
    expect(putBack.getByText('Bought by the guest')).toBeInTheDocument();
    expect(putBack.getByText('$21.00 put back on the card')).toBeInTheDocument();
    expect(putBack.queryByText(/Card history|Does not match/)).toBeNull();

    expect(within(giftCell('505')).getByText('Issued by an admin')).toBeInTheDocument();
    const coupon = within(giftCell('506'));
    expect(coupon.getByText('Coupon $3.00')).toBeInTheDocument();
    expect(coupon.getByText('DC-08-26SNIFF')).toBeInTheDocument();
    expect(giftCell('507').textContent).toBe('—');
  });

  it('the card and the buyer open their pages only for an admin allowed to see them', async () => {
    giftList();
    mount('/bookings', ['bookings.view']);
    await screen.findByRole('link', { name: /#501\b/ });
    const paid = within(giftCell('501'));
    expect(paid.getByText('Card •••• EF56')).toBeInTheDocument();
    expect(paid.queryByRole('link')).toBeNull();
    const legacy = within(giftCell('502'));
    expect(legacy.getByText('Bought by Ken L****')).toBeInTheDocument();
    expect(legacy.queryByRole('link')).toBeNull();
  });

  it('the new Discount choice and the new column’s sort reach the server unchanged', async () => {
    mount('/bookings?discount=gift_check');
    await screen.findAllByText('Donna Evans');
    expect(calls.find((c) => c.path.startsWith('/bookings?'))!.path).toContain('discount=gift_check');
    expect(screen.getAllByText(/Gift card not matching the card’s history/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Gift card / coupon' }));
    await waitFor(() => expect(calls.some((c) => c.path.includes('sort=discount_cents'))).toBe(true));
  });
});

describe('Booking page: gift card', () => {
  const withGift = (gift: Record<string, unknown>) => {
    handler = (_m, p) =>
      p === '/bookings/47062?history=paged'
        ? ok({ ...RECORD, money: { ...RECORD.money, discount_kind: 'gift', discount_title: '', discount_cents: 2100, gift_card_cents: 2100, gift_card: gift } })
        : undefined;
  };

  it('the payment card says what the gift card paid, which card, who bought it, and that its history agrees', async () => {
    withGift({ ...GIFT, card: { ...GIFT.card, code: 'SNIFF-AB12-CD34-EF56', bought_by: { kind: 'account', id: 900, name: 'Ken Lee' } } });
    mount('/bookings/47062', ['bookings.view', 'customers.view', 'discounts.view']);
    expect(await screen.findByText('From the gift card')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Card SNIFF-AB12-CD34-EF56' })).toHaveAttribute('href', '/marketing/gift-cards/31');
    expect(screen.getByRole('link', { name: 'Ken Lee' })).toHaveAttribute('href', '/customers/900');
    expect(screen.getByText('The card’s history records the same amount for this booking.')).toBeInTheDocument();
  });

  it('a booking whose amount is not in its card’s history says so', async () => {
    withGift({ ...GIFT, amount_cents: 0, history: { used_cents: 5000, restored_cents: 0 }, matches: false });
    mount('/bookings/47062', ['bookings.view']);
    expect(await screen.findByText('From the gift card')).toBeInTheDocument();
    expect(screen.getByText('Card history: $50.00').textContent).toBe('Does not match: Card history: $50.00');
    expect(screen.getByText('Card •••• EF56 · Bought by Sarah S**** (no account)')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Card/ })).toBeNull();
    expect(screen.queryByText('The card’s history records the same amount for this booking.')).toBeNull();
  });

  it('a coupon booking shows no gift card lines', async () => {
    mount('/bookings/47062');
    expect(await screen.findByText('Big Yard', { selector: 'a, span, strong, h2, p, dd' })).toBeInTheDocument();
    expect(screen.queryByText('From the gift card')).toBeNull();
  });
});
