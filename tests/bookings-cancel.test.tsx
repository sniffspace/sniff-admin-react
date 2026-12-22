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

const person = (id: number, name: string) => ({ id, name, email: `p${id}@example.com`, identity: 'ok' });
const MONEY = {
  total_cents: 2100, guest_fee_cents: 100, commission_cents: 400, dog_fee_cents: 0, gst_cents: 0, discount_cents: 0, discount_title: '', discount_kind: null, discount_host_pays: false,
  paid_cents: 2100, wallet_cents: 0, other_cents: 2100, payment: 'card', payment_label: 'Card', payment_reference: '', host_earns_cents: 1600, gift_card_cents: 0, sniffspace_keeps_cents: 500,
};
const RECORD = (o: Record<string, unknown> = {}) => ({
  booking: { id: 47062, code: '50047062', status: 'upcoming', status_label: 'Upcoming', date: '2026-11-02', from: '09:00 am', to: '11:00 am', zone: 'AEDT', booked: null, completed: null, comment: '', adults: 1, adult_names: '', kids: 0, invited_friends: false, joined: null },
  space: { id: 565, name: 'Big Yard', address: '1 Park St', listed: true },
  guest: { ...person(700, 'Donna Evans'), mobile: null },
  host: { ...person(501, "Sarah O'Brien"), mobile: null },
  money: MONEY, cancellation: null, dogs: [], timeline: [], reschedules: [], reviews: [], wallet: [], host_ledger: [], linked: [], invitations: [], chat: { messages: 0, last_at: null },
  refund: null, actions: { can_cancel: true }, notice: null, ...o,
});
const TARGET = (o: Record<string, unknown> = {}) => ({
  id: 47062, code: '50047062', status: '1', status_label: 'Upcoming', completed: false, timing: 'before', within_three_hours: false, minutes_before_start: 2880,
  refund: { rule_cents: 2000, gift_card_cents: 0, wallet_cents: 2000, cap_cents: 2000, gift_card_used_cents: 0, rule_note: '' },
  host: { kind: 'none', type: null, amount_cents: 0, description: '', note: '' },
  role: 'main', guest: person(700, 'Donna Evans'), space_name: 'Big Yard', date: '2026-11-02', from: '09:00 am', to: '11:00 am', payment_method: '1',
  /* The server works the price summary out and sends it (owner, 27 Nov 2026). */
  paid: { booking_cents: 2000, dog_fee_cents: 0, total_cents: 2100, guest_fee_cents: 100, discount_cents: 0, discount_title: '', discount_kind: null, discount_host_pays: false, paid_cents: 2100, wallet_cents: 0, other_cents: 2100, host_earns_cents: 1600, commission_cents: 400, sniffspace_keeps_cents: 500 },
  ...o,
});
const PREVIEW = (side: string) => ({
  side,
  fingerprint: `${side === 'guest' ? 'a' : 'b'}${'0'.repeat(31)}`,
  notice: null,
  bookings: [
    TARGET(),
    TARGET({
      id: 47063, code: '50047062B', role: 'friend', guest: person(702, 'Tom Nguyen'),
      refund: { rule_cents: 1000, gift_card_cents: 0, wallet_cents: 1000, cap_cents: 1000, gift_card_used_cents: 0, rule_note: '' },
      host: side === 'host' ? { kind: 'late_host_debit', type: 'd', amount_cents: 200, description: 'Booking cancel for Big Yard', note: 'Charged the commission.' } : { kind: 'none', type: null, amount_cents: 0, description: '', note: '' },
    }),
  ],
});
const REFUND_TO_SEND = { state: 'to_send', state_label: 'To send', amount_cents: 3000, cancelled_at: '2026-10-24T15:10:00.000Z', cancelled_by: { id: 1, name: 'Rohit Admin' }, side: 'host', refund_rule_cents: 3000, gift_card_restored_cents: 0, sent: null, closed: null };
const CANCELLED = RECORD({ booking: { ...RECORD().booking, id: 47061, code: '50047061', status: 'cancelled', status_label: 'Cancelled' }, refund: REFUND_TO_SEND, actions: { can_cancel: false } });
const ROW = (o: Record<string, unknown> = {}) => ({
  id: 47062, code: '50047062', space: { id: 565, name: 'Big Yard' }, guest: person(700, 'Donna Evans'), host: person(501, "Sarah O'Brien"), date: '2026-11-02', from: '09:00 am', to: '11:00 am', zone: 'AEDT',
  status: 'upcoming', status_label: 'Upcoming', cancelled_by: null, total_cents: 2100, discount_cents: 0, paid_cents: 2100, wallet_cents: 0, payment: 'card', payment_label: 'Card', dogs: 1,
  booked: null, invited_friends: false, joined: null, guest_reviewed: false, host_reviewed: false, ...o,
});

type Answer = { status?: number; body: unknown };
type Handler = (method: string, path: string, body: unknown) => Answer | undefined;
let calls: { method: string; path: string; body: unknown }[];
let handler: Handler;
const ok = (data: unknown): Answer => ({ body: { success: '1', message: 'ok', type: 'ok', data } });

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
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path, body });
      let answer = handler(method, path, body);
      if (!answer) {
        if (path === '/auth/me') answer = ok(session.user);
        else if (path === '/bookings/47062?history=paged') answer = ok(RECORD());
        else if (path === '/bookings/47061?history=paged') answer = ok(CANCELLED);
        else if (path.startsWith('/bookings/47062/cancellation?side=')) answer = ok(PREVIEW(path.endsWith('host') ? 'host' : 'guest'));
        else if (path.startsWith('/bookings/47061/cancellation?side=')) answer = ok(PREVIEW(path.endsWith('host') ? 'host' : 'guest'));
        else if (/^\/bookings(\?|$)/.test(path)) answer = ok({ rows: [ROW(), ROW({ id: 47061, code: '50047061', status: 'cancelled', status_label: 'Cancelled', cancelled_by: 'host' })], total: 2, page: 1, per_page: 25, total_pages: 1, counts: { upcoming: 1, completed: 0, cancelled: 1, other: 0 }, notice: null });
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

const ALL: Permission[] = ['bookings.view', 'bookings.cancel', 'bookings.refund', 'finance.view', 'customers.view', 'spaces.view'];
function mount(path: string, permissions: Permission[] = ALL) {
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
const posts = (path: string) => calls.filter((c) => c.method === 'POST' && c.path === path);

describe('Cancel booking button', () => {
  it('shows on an upcoming booking for bookings.cancel only; never on a cancelled one', async () => {
    mount('/bookings/47062');
    expect(await screen.findByRole('button', { name: 'Cancel booking' })).toBeInTheDocument();
    /* The refund comes only AFTER the cancellation (owner, 27 Nov 2026). */
    expect(screen.getByRole('button', { name: 'Refund booking' })).toBeInTheDocument();
  });
  it('a cancelled booking offers Refund booking instead of Cancel booking', async () => {
    mount('/bookings/47061');
    expect(await screen.findByRole('button', { name: 'Refund booking' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();
  });
  it('is not there without bookings.cancel', async () => {
    mount('/bookings/47062', ['bookings.view']);
    await screen.findByRole('heading', { name: 'Booking #50047062' });
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();
  });
  it('is not there on an already cancelled booking', async () => {
    mount('/bookings/47061');
    await screen.findByRole('heading', { name: 'Booking #50047061' });
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();
  });
  it('the list menu offers Cancel booking on an upcoming row and not on a cancelled one', async () => {
    mount('/bookings');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for row 47062' }));
    expect(await screen.findByRole('menuitem', { name: 'Cancel booking' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 47061' }));
    expect(await screen.findByRole('menuitem', { name: 'View booking' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Cancel booking' })).toBeNull();
  });
});

describe('Manual refund', () => {
  const path = '/bookings/47062/refund-booking';
  const side = { amount: 2000, balance: 500, recorded: false, description: 'Refund for booking 50047062' };
  const main = { id: 47062, code: '50047062', total_cents: 2100, fee_cents: 100, guest: side, host: { ...side, amount: 1600 } };
  const open = async (rows = [main]) => {
    handler = (method, url) => method === 'GET' && url === path ? ok({ bookings: rows }) : undefined;
    mount('/bookings/47062');
    await userEvent.click(await screen.findByRole('button', { name: 'Refund booking' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findAllByText('Guest wallet');
    return within(dialog);
  };

  it('quotes the server figures, defaults to guest credit and host debit, and leaves friends unselected', async () => {
    const dialog = await open([main, { ...main, id: 47063, code: '50047062B' }]);
    expect(dialog.getAllByLabelText('Amount ($)').map(input => (input as HTMLInputElement).value)).toEqual(['20.00','16.00','0.00','0.00']);
    expect(dialog.getAllByLabelText('Entry type').map(input => (input as HTMLSelectElement).value)).toEqual(['c','d','c','d']);
    expect(posts(path)).toHaveLength(0);
  });

  it('reviews the entries before posting and sends each side with its own amount, direction and description', async () => {
    const dialog = await open();
    const guest = dialog.getAllByLabelText('Amount ($)')[0]!;
    await userEvent.clear(guest);
    await userEvent.type(guest, '12.50');
    await userEvent.type(dialog.getByRole('textbox', { name: /Reason/ }), 'Rain');
    await userEvent.click(dialog.getByRole('button', { name: 'Review refund' }));
    expect(dialog.getByText(/Guest wallet.*Credit.*12.50/)).toBeInTheDocument();
    expect(posts(path)).toHaveLength(0);
    handler = (method, url) => method === 'POST' && url === path ? ok({ bookings: [{ id: main.id, code: main.code, guest: { type: 'c', amount_cents: 1250 }, host: { type: 'd', amount_cents: 1600 } }] }) : undefined;
    await userEvent.click(dialog.getByRole('button', { name: 'Confirm refund' }));
    await screen.findByText('Refund recorded');
    expect(posts(path)).toHaveLength(1);
    expect(posts(path)[0]!.body).toEqual({ reason:'Rain', entries: { 47062: { guest:{amount_cents:1250,direction:'c',description:side.description},host:{amount_cents:1600,direction:'d',description:side.description} } } });
  });

  it('can adjust the host alone after the guest already received credit', async () => {
    const dialog = await open([{ ...main, guest: { ...side, recorded: true } }]);
    expect(dialog.getByText('Already recorded for this booking.')).toBeInTheDocument();
    expect(dialog.getAllByLabelText('Amount ($)')).toHaveLength(1);
    await userEvent.type(dialog.getByRole('textbox', { name: /Reason/ }), 'Host deduction');
    await userEvent.click(dialog.getByRole('button', { name: 'Review refund' }));
    expect(dialog.getByText(/Host earnings.*Debit.*16.00/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button',{name:'Back to edit'}));
    expect(dialog.getByLabelText('Amount ($)')).toHaveValue('16.00');
    expect(posts(path)).toHaveLength(0);
  });

  it('does not submit an empty adjustment', async () => {
    const dialog = await open();
    for (const input of dialog.getAllByLabelText('Amount ($)')) await userEvent.clear(input);
    await userEvent.type(dialog.getByRole('textbox', { name: /Reason/ }), 'A reason');
    await userEvent.click(dialog.getByRole('button', { name: 'Review refund' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Enter an amount');
    expect(posts(path)).toHaveLength(0);
  });
});

describe('Refund on a cancelled booking', () => {
  it('to send: the amount, who cancelled for which side, and the two actions only with bookings.refund', async () => {
    mount('/bookings/47061');
    expect(await screen.findByText('To send by hand')).toBeInTheDocument();
    expect(screen.getByText(/Rohit Admin, for the host/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as sent' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No refund after all' })).toBeInTheDocument();
  });
  it('no actions without bookings.refund', async () => {
    mount('/bookings/47061', ['bookings.view']);
    expect(await screen.findByText('To send by hand')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as sent' })).toBeNull();
  });
  it('sent and closed refunds read what was done', async () => {
    handler = (_m, p) =>
      p === '/bookings/47061?history=paged'
        ? ok({ ...CANCELLED, refund: { ...REFUND_TO_SEND, state: 'sent', state_label: 'Sent', amount_cents: 3000, sent: { method: 'bank', method_label: 'Bank transfer', reference: 'BANK-123', note: '', amount_cents: 3000, by: 'Rohit Admin', at: '2026-10-25T01:00:00.000Z' } } })
        : undefined;
    mount('/bookings/47061');
    expect(await screen.findByText(/\$30\.00 by bank transfer · reference BANK-123/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as sent' })).toBeNull();
  });

  it('a refund credited when the booking was cancelled (owner, 26 Nov) reads as a SniffBank credit, with nothing left to do', async () => {
    handler = (_m, p) =>
      p === '/bookings/47061?history=paged'
        ? ok({ ...CANCELLED, refund: { ...REFUND_TO_SEND, state: 'sent', state_label: 'Credited to SniffBank', amount_cents: 3000, sent: { method: 'credit', method_label: 'Sniffspace credit (stays in the wallet)', reference: '', note: 'Credited when the booking was cancelled', amount_cents: 3000, by: 'Rohit Admin', at: '2026-11-26T05:00:00.000Z', at_cancel: true } } })
        : undefined;
    mount('/bookings/47061');
    expect(await screen.findByText('Credited to SniffBank')).toBeInTheDocument();
    expect(screen.getByText('Credited to the guest’s wallet')).toBeInTheDocument();
    expect(screen.getByText(/When the booking was cancelled, by Rohit Admin/)).toBeInTheDocument();
    expect(screen.queryByText(/by sniffspace credit/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark as sent' })).toBeNull();
  });

  it('the Amount sent box takes money only, like the cancel popup', async () => {
    mount('/bookings/47061');
    await userEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
    const dialog = await screen.findByRole('dialog');
    const amount = within(dialog).getByRole('textbox', { name: /Amount sent/ });
    await userEvent.clear(amount);
    await userEvent.type(amount, 'ten.5x0');
    expect(amount).toHaveValue('.50'.replace(/^\./, '0.'));
  });

  it('mark as sent: a bank transfer needs a reference, the amount cannot exceed the refund, then the right request', async () => {
    mount('/bookings/47061');
    await userEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/“Sniffspace transferred the balance to your bank account”/)).toBeInTheDocument();
    const amount = within(dialog).getByRole('textbox', { name: /Amount sent/ });
    await userEvent.clear(amount);
    await userEvent.type(amount, '30.01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark as sent' }));
    expect(await within(dialog).findByText(/cannot be more than the refund recorded: \$30\.00/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Enter the payment reference/)).toBeInTheDocument();
    expect(posts('/bookings/47061/refund/sent')).toHaveLength(0);
    await userEvent.clear(amount);
    await userEvent.type(amount, '30.00');
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Payment reference/ }), 'BANK-123');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark as sent' }));
    await waitFor(() => expect(posts('/bookings/47061/refund/sent')).toHaveLength(1));
    expect(posts('/bookings/47061/refund/sent')[0]!.body).toEqual({ method: 'bank', amount_cents: 3000, reference: 'BANK-123', note: '' });
  });

  it('mark as sent as a Sniffspace credit needs no reference', async () => {
    mount('/bookings/47061');
    await userEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: /How was it sent/ }), 'credit');
    expect(within(dialog).getByText(/stays in their wallet/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark as sent' }));
    await waitFor(() => expect(posts('/bookings/47061/refund/sent')).toHaveLength(1));
    expect(posts('/bookings/47061/refund/sent')[0]!.body).toMatchObject({ method: 'credit', amount_cents: 3000, reference: '' });
  });

  it('no refund after all needs a reason', async () => {
    mount('/bookings/47061');
    await userEvent.click(await screen.findByRole('button', { name: 'No refund after all' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close without paying' }));
    expect(await within(dialog).findByText('Please enter a reason.')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Guest took a credit note');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close without paying' }));
    await waitFor(() => expect(posts('/bookings/47061/refund/close')).toHaveLength(1));
    expect(posts('/bookings/47061/refund/close')[0]!.body).toEqual({ reason: 'Guest took a credit note' });
  });
});
