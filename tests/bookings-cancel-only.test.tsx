import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import BookingDetailPage from '@/modules/bookings/BookingDetailPage';
import type { Permission } from '@/types';

const person = (id: number, name: string) => ({ id, name, email: `p${id}@example.com`, identity: 'ok' });
const MONEY = {
  total_cents: 2100, guest_fee_cents: 100, commission_cents: 400, dog_fee_cents: 0, gst_cents: 0, discount_cents: 0, discount_title: '', discount_kind: null, discount_host_pays: false,
  paid_cents: 2100, wallet_cents: 0, other_cents: 2100, payment: 'card', payment_label: 'Card', payment_reference: '', host_earns_cents: 1600, gift_card_cents: 0, sniffspace_keeps_cents: 500,
};
const RECORD = () => ({
  booking: { id: 47062, code: '50047062', status: 'upcoming', status_label: 'Upcoming', date: '2026-11-02', from: '09:00 am', to: '11:00 am', zone: 'AEDT', booked: null, completed: null, comment: '', adults: 1, adult_names: '', kids: 0, invited_friends: false, joined: null },
  space: { id: 565, name: 'Big Yard', address: '1 Park St', listed: true },
  guest: { ...person(700, 'Donna Evans'), mobile: null },
  host: { ...person(501, 'Sarah Hill'), mobile: null },
  money: MONEY, cancellation: null, dogs: [], timeline: [], reschedules: [], reviews: [], wallet: [], host_ledger: [], linked: [], invitations: [], chat: { messages: 0, last_at: null },
  refund: null, actions: { can_cancel: true }, notice: null,
});
const TARGET = (o: Record<string, unknown> = {}) => ({
  id: 47062, code: '50047062', role: 'main', status: '1', status_label: 'Upcoming', completed: false,
  space_name: 'Big Yard', guest_name: 'Donna', date: '2026-11-02', from: '09:00 am', to: '11:00 am',
  wallet_credit_cents: 2000, host_debit_cents: 1600, log_row_action: 'inserts_cancel_row', ...o,
});
const PREVIEW = (o: Record<string, unknown> = {}) => ({ bookings: [TARGET()], settlement_quotes: { guest_credit: 'a'.repeat(64), host_debit_guest_credit: 'b'.repeat(64) }, moves_money: true, sends_nothing: true, ...o });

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
        else if (path === '/bookings/47062/cancel-booking' && method === 'GET') answer = ok(PREVIEW());
        else if (path === '/bookings/47062/cancel-booking' && method === 'POST') {
          answer = ok({ side: (body as { side: string }).side, moved_money: false, bookings: [{ id: 47062, code: '50047062', was: '1', log_row: 501, replaced_completed_row: false }] });
        } else answer = ok({});
      }
      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  session.clear();
});

const ALL: Permission[] = ['bookings.view', 'bookings.cancel', 'bookings.refund', 'finance.view', 'customers.view', 'spaces.view'];
function mount(permissions: Permission[] = ALL) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter([{ path: '/bookings/:id', element: <BookingDetailPage /> }], { initialEntries: ['/bookings/47062'] });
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
const open = async () => {
  mount();
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
  return screen.findByRole('dialog');
};
const posts = () => calls.filter((c) => c.method === 'POST');

describe('Cancel booking with optional wallet credit', () => {
  it('asks whose behalf first and will not cancel without it', async () => {
    const dialog = await open();
    await within(dialog).findByText('#50047062');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    expect(within(dialog).getByText('Choose who the booking is cancelled for.')).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });

  /* Owner, 18 Dec 2026: the "On whose behalf" message sat above the fold on a laptop, so it was hard to find. */
  it('a missing side brings the choice into view and puts focus on it', async () => {
    const seen = vi.fn();
    Element.prototype.scrollIntoView = seen;
    const dialog = await open();
    await within(dialog).findByText('#50047062');
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Host asked');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    expect(within(dialog).getByRole('radio', { name: 'For the guest' })).toHaveFocus();
    expect(seen).toHaveBeenCalled();
    expect(within(dialog).getByText('Choose who the booking is cancelled for.')).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });

  it('a missing reason puts focus on the reason box', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const dialog = await open();
    await within(dialog).findByText('#50047062');
    await userEvent.click(within(dialog).getByRole('radio', { name: 'For the host' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    expect(within(dialog).getByRole('textbox', { name: /Reason/ })).toHaveFocus();
    expect(posts()).toHaveLength(0);
  });

  it('needs a reason', async () => {
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'For the guest' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    expect(within(dialog).getByText('Please enter a reason.')).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });

  it('sends only the side and the reason to the cancel-booking request, and never the refund one', async () => {
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'For the host' }));
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Host asked');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));

    expect(posts()).toHaveLength(1);
    expect(posts()[0]!.path).toBe('/bookings/47062/cancel-booking');
    expect(posts()[0]!.body).toEqual({ side: 'host', reason: 'Host asked', settlement_mode: 'none' });
    /* The money endpoints must not be touched by a cancellation. */
    expect(calls.some((c) => c.path.endsWith('/cancel'))).toBe(false);
    expect(calls.some((c) => c.path.includes('/refund/'))).toBe(false);
    expect(calls.some((c) => c.path.includes('/host-credit'))).toBe(false);
    expect(await screen.findByText('Booking #50047062 cancelled')).toBeInTheDocument();
    expect(await screen.findByText('Refunds, credits and debits can be recorded manually.')).toBeInTheDocument();
  });

  it('the chosen side explains itself on an information icon, and says the money comes afterwards', async () => {
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'For the guest' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'What cancelling for the guest records' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/as though the guest asked for it/);
  });

  it.each([
    ['Debit host and credit guest', 'host_debit_guest_credit', 'b', true],
    ['Credit guest only', 'guest_credit', 'a', false],
  ] as const)('posts the selected settlement for %s without changing the requester', async (label, mode, token, debitHost) => {
    const dialog = await open();
    const group = await within(dialog).findByRole('group', { name: 'Automatic settlement' });
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
    expect(within(group).getByRole('radio', { name: 'None' })).toBeChecked();
    await userEvent.click(within(group).getByRole('radio', { name: label }));
    expect(within(dialog).getByText('$20.00')).toBeInTheDocument();
    expect(within(dialog).queryByText('$16.00') !== null).toBe(debitHost);
    await userEvent.click(within(dialog).getByRole('radio', { name: 'For the guest' }));
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Guest request');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    expect(posts()[0]?.body).toEqual({ side: 'guest', reason: 'Guest request', settlement_mode: mode, settlement_quote: token.repeat(64) });
  });

  it('a completed visit says its own history row becomes the cancellation', async () => {
    handler = (method, path) =>
      method === 'GET' && path === '/bookings/47062/cancel-booking'
        ? ok(PREVIEW({ bookings: [TARGET({ status: '4', status_label: 'Completed', completed: true, log_row_action: 'replaces_completed_row' })] }))
        : undefined;
    const dialog = await open();
    expect(await within(dialog).findByText('This visit already completed, so its own history row becomes the cancellation.')).toBeInTheDocument();
  });

  it('a friend’s booking is listed as cancelling with the parent', async () => {
    handler = (method, path) =>
      method === 'GET' && path === '/bookings/47062/cancel-booking'
        ? ok(PREVIEW({ bookings: [TARGET(), TARGET({ id: 47063, code: '50047062B', role: 'friend', guest_name: 'Tom' })] }))
        : undefined;
    const dialog = await open();
    expect(await within(dialog).findByText('#50047062B')).toBeInTheDocument();
    expect(within(dialog).getByText('Friend’s booking')).toBeInTheDocument();
  });

  it("a refusal to open shows the server's own reason in the popup, not a generic toast", async () => {
    handler = (method, path) =>
      method === 'GET' && path === '/bookings/47062/cancel-booking'
        ? { status: 409, body: { success: '0', message: 'This booking is already cancelled.', type: 'already_cancelled', data: null } }
        : undefined;
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    const dialog = await screen.findByRole('dialog');
    /* The reason itself, inside the popup. */
    expect(await within(dialog).findByText('This booking is already cancelled.')).toBeInTheDocument();
    /* ...and not the global "Could not load data" toast, which would hide it. */
    expect(screen.queryByText('Could not load data')).toBeNull();
  });

  it('a gift card booking shows the card’s share going back onto the card, beside the wallet credit', async () => {
    handler = (method, path) => (method === 'GET' && path === '/bookings/47062/cancel-booking'
      ? ok(PREVIEW({ bookings: [TARGET({ wallet_credit_cents: 5000, gift_card_cents: 2500 })] }))
      : undefined);
    const dialog = await open();
    await within(dialog).findByText('#50047062');
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Credit guest only' }));
    expect(within(dialog).getByText('Guest wallet credit').nextElementSibling).toHaveTextContent('$50.00');
    expect(within(dialog).getByText('Back onto the gift card').nextElementSibling).toHaveTextContent('$25.00');
  });

  it('a booking without a gift card shows no gift card line', async () => {
    const dialog = await open();
    await within(dialog).findByText('#50047062');
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Credit guest only' }));
    expect(within(dialog).queryByText('Back onto the gift card')).toBeNull();
  });

  it('says plainly whether the guest and the host will be emailed', async () => {
    handler = (method, path) => (method === 'GET' && path === '/bookings/47062/cancel-booking' ? ok(PREVIEW({ emails_to: ['guest', 'host'], emails_blocked: true })) : undefined);
    let dialog = await open();
    expect(await within(dialog).findByText('Sending is switched off, so the guest and the host will not be emailed.')).toBeInTheDocument();
    cleanup();
    handler = (method, path) => (method === 'GET' && path === '/bookings/47062/cancel-booking' ? ok(PREVIEW({ emails_to: ['guest', 'host'], emails_blocked: false })) : undefined);
    dialog = await open();
    expect(await within(dialog).findByText('The guest and the host will each be emailed that the booking is cancelled.')).toBeInTheDocument();
  });

  it('after cancelling, the toast also says what happened to the emails', async () => {
    handler = (method, path) => (method === 'POST' && path === '/bookings/47062/cancel-booking'
      ? ok({ side: 'guest', moved_money: false, settlement_note: 'Refunds, credits and debits can be recorded manually.', email_note: 'The guest and the host have been emailed.',
        bookings: [{ id: 47062, code: '50047062', was: '1', log_row: 501, replaced_completed_row: false }] })
      : undefined);
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'For the guest' }));
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Yard flooded');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByText('Refunds, credits and debits can be recorded manually. The guest and the host have been emailed.')).toBeInTheDocument();
  });

  it('a refusal from the server is shown and nothing is claimed', async () => {
    handler = (method, path) =>
      method === 'POST' && path === '/bookings/47062/cancel-booking'
        ? { status: 409, body: { success: '0', message: 'This booking changed while you were looking at it. Please open it again.', type: 'changed', data: null } }
        : undefined;
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'For the guest' }));
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Yard flooded');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByText('The booking was not cancelled')).toBeInTheDocument();
    expect(await screen.findByText(/changed while you were looking at it/)).toBeInTheDocument();
  });
});

/*
 * CHANGE (owner, 30 Nov 2026: after a cancellation the booking page's wallet and host earnings
 * must show the new entry straight away, newest first). The popup refreshes the booking on
 * success, and the server hands the ledgers back newest first.
 */
describe('After a cancellation, the booking page updates at once', () => {
  it('reads the booking again and shows the new wallet and host entries first, without a reload', async () => {
    let reads = 0;
    const after = {
      ...RECORD(),
      booking: { ...RECORD().booking, status: 'cancelled', status_label: 'Cancelled' },
      actions: { can_cancel: false },
      /* Newest first, as the server now answers. */
      wallet: [
        { id: 90002, person: { id: 700, name: 'Donna Evans' }, type: 'credit', description: 'Refund for Space Booking ID 50047062', amount_cents: 2000, balance_cents: 2000, day: '2026-11-30', created_space_time: '' },
        { id: 90001, person: { id: 700, name: 'Donna Evans' }, type: 'debit', description: 'Payment for Space Booking ID 50047062', amount_cents: 2100, balance_cents: 0, day: '2026-11-02', created_space_time: '' },
      ],
      host_ledger: [
        { id: 41002, person: { id: 501, name: 'Sarah Hill' }, type: 'debit', description: 'Refund for the Booking id 50047062 Cancelation', amount_cents: 1600, balance_cents: 10000, paid_out: false, paid_day: null, day: '2026-11-30', created_space_time: '', paid_space_time: '' },
      ],
    };
    let historyReads = 0;
    handler = (method, path) => {
      /* The page reads its record with ?history=paged; match the record, not the popup's own read. */
      if (method === 'GET' && path.startsWith('/bookings/47062?')) {
        reads += 1;
        return ok(reads === 1 ? RECORD() : after);
      }
      if (method === 'GET' && path === '/bookings/47062/refund-history') {
        historyReads += 1;
        return ok({ rows: [], truncated: false, identity_revealed: false, identity_pending: 0 });
      }
      return undefined;
    };
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'For the guest' }));
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Yard flooded');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));

    /* No reload: the page asked for the booking a second time on its own. */
    await waitFor(() => expect(reads).toBeGreaterThan(1));
    const refund = await screen.findByText('Refund for Space Booking ID 50047062');
    const payment = screen.getByText('Payment for Space Booking ID 50047062');
    /* The entry the cancellation wrote sits above the older one. */
    expect(refund.compareDocumentPosition(payment) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Refund for the Booking id 50047062 Cancelation')).toBeInTheDocument();
    /* The Refund history card reads again too, so the cancellation appears there without a reload. */
    await waitFor(() => expect(historyReads).toBeGreaterThan(1));
  });
});
