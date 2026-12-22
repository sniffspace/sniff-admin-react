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

describe('Bookings list', () => {
  it('rows: visit, space, real names and emails, status with who cancelled, what the guest paid, reviews; counts on the tabs', async () => {
    mount('/bookings');
    expect(await screen.findAllByText('Donna Evans')).toHaveLength(2);
    expect(screen.getAllByText('p700@example.com')).toHaveLength(2);
    expect(screen.getAllByText(/9:00 AM – 11:00 AM AEDT · 2 dogs/)).toHaveLength(2);
    expect(screen.getByText('by the host')).toBeInTheDocument();
    expect(screen.getByText('$18.00')).toBeInTheDocument();
    expect(screen.getByText('of $21.00')).toBeInTheDocument();
    expect(screen.getByText('$5.00 from wallet')).toBeInTheDocument();
    /* the time sits under the date on its own line (ERP density, 26 Nov 2026) */
    expect(screen.getAllByText('24/10/2026')).toHaveLength(2);
    expect(screen.getAllByText('9:15 am')).toHaveLength(2);
    expect(screen.getAllByText('Host ✓')).toHaveLength(2);
    expect(screen.getAllByText('Guest –')).toHaveLength(2);
    expect(within(screen.getByRole('radio', { name: /^All/ })).getByText('47,133')).toBeInTheDocument();
    expect(within(screen.getByRole('radio', { name: /Cancelled/ })).getByText('3,909')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Big Yard/ })[0]).toHaveAttribute('href', '/spaces/565');
    expect(document.body.textContent).not.toContain('***');
  });

  it('tabs, filters, search and sort reach the server unchanged', async () => {
    mount('/bookings?payment=paypal&payment=free&total_min=50&total_max=100&date_from=2026-01-01&date_to=2026-01-31&booked_from=2026-10-01&booked_to=2026-10-23&cancelled_by=host&discount=gift&wallet=1&link=friend&review=host_missing&space_id=372&q=evans&sort=total_cents&order=asc');
    await screen.findAllByText('Donna Evans');
    const first = calls.find((c) => c.path.startsWith('/bookings?'))!.path;
    for (const part of ['payment=paypal', 'payment=free', 'total_min=50', 'total_max=100', 'date_from=2026-01-01', 'date_to=2026-01-31', 'booked_from=2026-10-01', 'booked_to=2026-10-23', 'cancelled_by=host', 'discount=gift', 'wallet=1', 'link=friend', 'review=host_missing', 'space_id=372', 'search=evans', 'sort=total_cents', 'order=asc']) {
      expect(first).toContain(part);
    }
    await userEvent.click(screen.getByRole('radio', { name: /Upcoming/ }));
    await waitFor(() => expect(calls.some((c) => c.path.includes('status=upcoming'))).toBe(true));
  });

  it('every sortable header has its arrow; export needs bookings.export', async () => {
    mount('/bookings', ['bookings.view']);
    await screen.findAllByText('Donna Evans');
    for (const name of ['ID', 'Visit', 'Space', 'Status', 'Guest paid', 'Booked']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export CSV/ })).toBeNull();
  });
});

describe('Booking record', () => {
  it('the visit, dogs, money both ways, people, cancellation, what happened, ledgers, friends and messages', async () => {
    mount('/bookings/47062', ['bookings.view', 'bookings.refund', 'customers.view', 'spaces.view']);
    expect(await screen.findByRole('heading', { name: 'Booking #50047062' })).toBeInTheDocument();
    const ledger = screen.getByRole('heading', { name: 'Wallet and host earnings' }).closest('section')!;
    expect(ledger).not.toHaveTextContent(/Entry #\d+/i);
    expect(within(ledger).queryByRole('button', { name: 'Debit this credit' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Payment Method' })).toBeInTheDocument();
    expect(screen.getByText('2 adults, 1 child (Donna, Tom)')).toBeInTheDocument();
    expect(screen.getByText('Gate code 1234')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Vaccination' })).toBeNull();
    expect(screen.queryByText('Vaccination on file')).toBeNull();
    expect(screen.getByRole('cell', { name: '$5.00' })).toBeInTheDocument();
    expect(screen.getByText('Coupon Code (DC-08-26SNIFF)')).toBeInTheDocument();
    expect(screen.getByText('$13.60')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Host view' })).toBeNull();
    expect(screen.getByText('20% commission ($3.40) + $1.00 guest booking fee')).toBeInTheDocument();
    expect(screen.getByText('Total Order Value (AUD)')).toBeInTheDocument();
    expect(screen.getByText('pi_3UMy')).toBeInTheDocument();
    expect(screen.getByText('Yard flooded')).toBeInTheDocument();
    expect(screen.getByText('p700@example.com')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Booking Log' })).toBeInTheDocument();
    expect(screen.getByText('Credit - booking cancellation for ID 50047062')).toBeInTheDocument();
    expect(screen.getByText('+$20.00')).toBeInTheDocument();
    expect(screen.getByText('−$3.40')).toBeInTheDocument();
    expect(screen.getByText(/not paid out yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '#50047062B' })).toHaveAttribute('href', '/bookings/47063');
    expect(screen.getByText(/tom@example.com/)).toBeInTheDocument();
    expect(screen.getByText(/4 messages between the guest and the host/)).toBeInTheDocument();
    expect(screen.getAllByText('No review recorded.')[0]).toBeInTheDocument();
  });

  it('an unknown booking says so; a bad id never calls the server', async () => {
    mount('/bookings/1');
    expect(await screen.findByText('That booking does not exist.')).toBeInTheDocument();
    calls = [];
    mount('/bookings/abc');
    expect(await screen.findAllByText('That booking does not exist.')).not.toHaveLength(0);
    expect(calls.filter((c) => c.path.startsWith('/bookings/abc'))).toHaveLength(0);
  });
});

describe('Bookings scenarios', () => {
  it('a booking with no visit date shows a dash (never a crash); a person missing from the sign-in service says so', async () => {
    handler = (_m, p) =>
      p.startsWith('/bookings?') || p === '/bookings'
        ? ok({ ...LIST, rows: [ROW({ id: 3731, code: '5003731', date: null, booked: null, status: 'completed', status_label: 'Completed', host: { ...person(501, 'Sarah'), email: null, identity: 'missing' } })], total: 1 })
        : undefined;
    mount('/bookings?sort=date&order=asc');
    expect(await screen.findByText('#5003731')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /#5003731/ }).textContent).toContain('—');
    expect(screen.getByText('Not in the sign-in service')).toBeInTheDocument();
  });

  it('a search that takes too long shows the server’s advice and Try again', async () => {
    handler = (_m, p) => (p.startsWith('/bookings') ? { status: 503, body: { success: '0', message: 'This search took too long. Narrow it with a visit date range or a status, then try again.', type: 'too_slow', data: null } } : undefined);
    mount('/bookings?payment=paypal');
    expect(await screen.findByText(/took too long\. Narrow it with a visit date range or a status/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try again/ })).toBeInTheDocument();
  });

  it('nothing matching: an empty state that offers to clear the filters; a search notice is shown', async () => {
    handler = (_m, p) => (p.startsWith('/bookings') ? ok({ ...LIST, rows: [], total: 0, total_pages: 1, counts: { upcoming: 0, completed: 0, cancelled: 0, other: 0 }, notice: 'Search by email, mobile or surname is not available right now - showing matches by booking number, space and first name only.' }) : undefined);
    mount('/bookings?q=evans&discount=gift');
    expect(await screen.findByText('No results match these filters')).toBeInTheDocument();
    expect(screen.getByText(/Search by email, mobile or surname is not available right now/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear all filters' })).toBeInTheDocument();
  });

  it('a friend’s upcoming booking at a space no longer listed: no dogs, no ledger yet, the booking it joined', async () => {
    handler = (_m, p) =>
      p === '/bookings/47070?history=paged'
        ? ok({
            ...RECORD,
            booking: { ...RECORD.booking, id: 47070, code: '500185B', status: 'upcoming', status_label: 'Upcoming', joined: { id: 185, code: '500185' }, invited_friends: false, comment: '', adults: null, kids: 0, adult_names: '' },
            space: { id: 999, name: 'Old Yard', address: '', listed: false },
            cancellation: null,
            dogs: [],
            timeline: [],
            reschedules: [],
            wallet: [],
            host_ledger: [],
            linked: [],
            invitations: [],
            chat: { messages: 0, last_at: null },
            money: { ...RECORD.money, discount_cents: 0, discount_kind: null, paid_cents: 2100, wallet_cents: 0, other_cents: 2100, payment_reference: '' },
          })
        : undefined;
    mount('/bookings/47070');
    expect(await screen.findByRole('heading', { name: 'Booking #500185B' })).toBeInTheDocument();
    expect(screen.getByText('Old Yard (no longer listed)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '#500185' })).toHaveAttribute('href', '/bookings/185');
    expect(screen.getByText('No dogs are recorded on this booking.')).toBeInTheDocument();
    expect(await screen.findByText('Nothing has been recorded for this booking yet.')).toBeInTheDocument();
    expect(screen.getByText('No wallet entries for this booking.')).toBeInTheDocument();
    expect(screen.getByText('The host is credited when the booking completes.')).toBeInTheDocument();
    expect(screen.getByText('The guest and the host have not messaged about this booking.')).toBeInTheDocument();
    expect(screen.queryByText('Cancellation')).toBeNull();
    expect(screen.queryByText('Invited friends')).toBeNull();
  });

  it('a cancellation with nobody recorded reads "Not recorded" and "No reason given"', async () => {
    handler = (_m, p) => (p === '/bookings/47071?history=paged' ? ok({ ...RECORD, booking: { ...RECORD.booking, id: 47071 }, cancellation: { by: 'unknown', by_label: 'Not recorded', who: null, reason: '' } }) : undefined);
    mount('/bookings/47071');
    expect(await screen.findByText('Not recorded')).toBeInTheDocument();
    expect(screen.getByText('No reason given')).toBeInTheDocument();
  });
});

/* Owner, 18 Dec 2026: a way back to the list, "Liable" in plain words, Payment Method beside the Price Summary (the
   summary on the right), "No payment" in the Paid by filter, and the booking's refund history on its page. */
const REFUND_HISTORY = {
  rows: [
    { id: 906, action: 'REFUND_SENT', label: 'Refund marked as sent', at: '2026-12-18T13:00:00.000Z', by: 'Mia Nguyen', reason: '', moves: [], sent: { amount_cents: 2000, method_label: 'Bank transfer', reference: 'EFT-1' } },
    { id: 902, action: 'CANCELLED', label: 'Cancelled with settlement', at: '2026-12-18T09:00:00.000Z', by: 'Mia Nguyen', reason: 'Owner asked', side: 'guest',
      moves: [{ account: 'guest', direction: 'credit', amount_cents: 2000 }, { account: 'host', direction: 'debit', amount_cents: 1600 }, { account: 'gift_card', direction: 'credit', amount_cents: 300 }] },
    { id: 900, action: 'REFUND_CLOSED', label: 'Refund closed without paying', at: '2026-12-17T09:00:00.000Z', by: '', reason: 'Guest said keep it', moves: [], closed_cents: 1500 },
  ],
  truncated: false, identity_revealed: true, identity_pending: 0,
};

describe('Booking record: owner requests of 18 Dec 2026', () => {
  it('a link goes back to the bookings list, keeping the filters the list had', async () => {
    const router = mount('/bookings?status=cancelled&payment=card');
    await userEvent.click((await screen.findAllByRole('link', { name: /#50047062/ }))[0]!);
    const back = await screen.findByRole('link', { name: 'Back to bookings' });
    expect(back).toHaveAttribute('href', '/bookings?status=cancelled&payment=card');
    await userEvent.click(back);
    await waitFor(() => expect(router.state.location.search).toBe('?status=cancelled&payment=card'));
  });

  it('the row menu\'s Open keeps the list\'s filters for the way back too', async () => {
    mount('/bookings?status=cancelled');
    await screen.findAllByText('Donna Evans');
    await userEvent.click(screen.getAllByRole('button', { name: /Actions for/ })[0]!);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'View booking' }));
    expect(await screen.findByRole('link', { name: 'Back to bookings' })).toHaveAttribute('href', '/bookings?status=cancelled');
  });

  it('opened directly, the back link goes to the plain list', async () => {
    mount('/bookings/47062');
    expect(await screen.findByRole('link', { name: 'Back to bookings' })).toHaveAttribute('href', '/bookings');
  });

  it('"Liable" reads "Discount paid by", and only a coupon booking shows it', async () => {
    handler = (_method, path) => (path === '/bookings/47062?history=paged' ? ok({ ...RECORD, money: { ...RECORD.money, liable: 'The host' } }) : undefined);
    mount('/bookings/47062');
    await screen.findByRole('heading', { name: 'Booking #50047062' });
    expect(screen.queryByText('Liable')).toBeNull();
    const fact = screen.getByText('Discount paid by').closest('div')!;
    expect(fact).toHaveTextContent('The host');
  });

  it('a booking with no coupon has no "Discount paid by" line', async () => {
    handler = (_method, path) => (path === '/bookings/47062?history=paged' ? ok({ ...RECORD, money: { ...RECORD.money, liable: null } }) : undefined);
    mount('/bookings/47062');
    await screen.findByRole('heading', { name: 'Booking #50047062' });
    expect(screen.queryByText('Discount paid by')).toBeNull();
  });

  it('Payment Method and the Price Summary sit side by side, the summary on the right', async () => {
    mount('/bookings/47062');
    const payment = (await screen.findByRole('heading', { name: 'Payment Method' })).closest('section')!;
    const summary = screen.getByRole('heading', { name: 'Price Summary' }).closest('section')!;
    expect(payment.parentElement).toBe(summary.parentElement);
    expect(payment.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the Paid by filter names "No payment"', async () => {
    mount('/bookings');
    await screen.findAllByText('Donna Evans');
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    expect(await screen.findByText('No payment')).toBeInTheDocument();
    expect(screen.queryByText(/Nothing to pay/)).toBeNull();
  });

  /* Owner, 22 Dec 2026: every log of a booking is read in the one Booking Log; no extra log cards. */
  it('one Booking Log holds the status lines, the reschedule and every money action, newest first', async () => {
    handler = (_method, path) => (path === '/bookings/47062/refund-history' ? ok(REFUND_HISTORY) : undefined);
    mount('/bookings/47062');
    const log = await screen.findByRole('table', { name: 'Booking Log' });
    await within(log).findByText('Refund marked as sent');
    const lines = within(log).getAllByRole('row').slice(1);
    expect(lines.map((line) => within(line).getAllByRole('cell')[1]!.textContent)).toEqual([
      'Refund marked as sent', 'Cancelled with settlement, for the guest', 'Refund closed without paying', 'Booking Cancel', 'Rescheduled', 'Payment Done',
    ]);
    expect(lines.map((line) => within(line).getAllByRole('cell')[0]!.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(lines[0]).toHaveTextContent('$20.00 sent (Bank transfer)');
    expect(lines[0]).toHaveTextContent('Reference EFT-1');
    expect(lines[0]).toHaveTextContent('By Mia Nguyen');
    expect(within(lines[1]!).getByText('Guest wallet')).toBeInTheDocument();
    expect(lines[1]).toHaveTextContent('+$20.00');
    expect(lines[1]).toHaveTextContent('Host earnings');
    expect(lines[1]).toHaveTextContent('−$16.00');
    expect(lines[1]).toHaveTextContent('Gift card');
    expect(lines[1]).toHaveTextContent('+$3.00');
    expect(lines[1]).toHaveTextContent('Reason: Owner asked');
    expect(lines[2]).toHaveTextContent('$15.00 was to be sent');
    expect(lines[2]).toHaveTextContent('By an admin');
    expect(lines[4]).toHaveTextContent('New visit: 02/11/2026 · 9:00 AM – 11:00 AM (space time)');
    /* Colour is for the booking status only: a money action and a reschedule stay plain. */
    expect(lines[3]).toHaveAttribute('data-row-tone', 'danger');
    expect(lines[0]).not.toHaveAttribute('data-row-tone');
    expect(lines[4]).not.toHaveAttribute('data-row-tone');
  });

  it('the page has one log card: no separate Refund history and no separate Rescheduled Log', async () => {
    handler = (_method, path) => (path === '/bookings/47062/refund-history' ? ok({ rows: [], truncated: false, identity_revealed: false, identity_pending: 0 }) : undefined);
    mount('/bookings/47062');
    const log = await screen.findByRole('table', { name: 'Booking Log' });
    await waitFor(() => expect(within(log).getAllByRole('row')).toHaveLength(4));
    expect(screen.queryByRole('heading', { name: 'Refund history' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Rescheduled Log' })).toBeNull();
    expect(screen.queryByText('No refunds have been recorded for this booking.')).toBeNull();
  });

  it('money actions that cannot load say so with Try again inside the Booking Log, and the other lines still show', async () => {
    handler = (_method, path) => (path === '/bookings/47062/refund-history' ? { status: 500, body: { success: '0', message: 'Something went wrong.', type: 'server_error', data: null } } : undefined);
    mount('/bookings/47062');
    const card = (await screen.findByRole('heading', { name: 'Booking Log' })).closest('section')!;
    expect(await within(card).findByRole('button', { name: /Try again/ })).toBeInTheDocument();
    expect(within(card).getByText('The refund and credit entries of this booking could not be loaded.')).toBeInTheDocument();
    expect(within(within(card).getByRole('table', { name: 'Booking Log' })).getByText('Payment Done')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Payment Method' })).toBeInTheDocument();
  });
});
