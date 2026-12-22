// Credit the host for a booking with NO refund to the guest (owner, 27 Nov 2026 -
// docs/ADMIN-MONEY-ACTIONS-CONCEPT.md shape 1, from the real requests on bookings
// 50044491 and 50046486). Every call is a stub; nothing is written and nothing is sent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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
  price_summary: { rows: [{ label: 'Visit', cents: 2200, included: false }], subtotal_cents: null, discount: null, total_cents: 2300,
    host_earnings_cents: 1800, platform_fees: { commission_percent: 18, commission_cents: 400, guest_fee_cents: 100, total_cents: 500 } },
  total_cents: 2300, guest_fee_cents: 100, commission_cents: 400, dog_fee_cents: 0, gst_cents: 0, discount_cents: 0, discount_title: '', discount_kind: null, discount_host_pays: false,
  paid_cents: 2300, wallet_cents: 0, other_cents: 2300, payment: 'card', payment_label: 'Card', payment_reference: '', host_earns_cents: 1800, gift_card_cents: 0, sniffspace_keeps_cents: 500,
};
const RECORD = (o: Record<string, unknown> = {}) => ({
  booking: { id: 46486, code: '50046486', status: 'completed', status_label: 'Completed', date: '2026-09-24', from: '09:00 am', to: '11:00 am', zone: 'AWST', booked: null, completed: null, comment: '', adults: 1, adult_names: '', kids: 0, invited_friends: false, joined: null },
  space: { id: 565, name: 'Specialist dog training lab', address: '1 Park St', listed: true },
  guest: { ...person(700, 'Donna Evans'), mobile: null },
  host: { ...person(6953, 'Sarah Hill'), mobile: null },
  money: MONEY, cancellation: null, dogs: [], timeline: [], reschedules: [], reviews: [], wallet: [], host_ledger: [], linked: [], invitations: [], chat: { messages: 0, last_at: null },
  refund: null, actions: { can_cancel: false }, notice: null, ...o,
});
const PREVIEW = (o: Record<string, unknown> = {}) => ({
  booking: { id: 46486, code: '50046486', space_id: 565, space_name: 'Specialist dog training lab', status: '4' },
  host: { id: 6953, balance_cents: 544800, last_row_id: 44331 },
  amount: { proposed_cents: 1800, share_cents: 1800, held_cents: 0, max_cents: 2300, paid_cents: 2300 },
  descriptions: [
    { key: 'credited_cancelation', seen: '2026-09-30', text: 'Cancellation credit for booking #50046486' },
    { key: 'amount_credited', seen: '2026-09-29', text: 'Credit for booking #50046486' },
  ],
  already_credited: null,
  guest_untouched: true,
  sends_nothing: true,
  ...o,
});

type Answer = { status?: number; body: unknown };
type Handler = (method: string, path: string, body: unknown) => Answer | undefined;
let calls: { method: string; path: string; body: unknown }[];
let handler: Handler;
const ok = (data: unknown): Answer => ({ body: { success: '1', message: 'ok', type: 'ok', data } });
const bad = (status: number, type: string, message: string): Answer => ({ status, body: { success: '0', message, type, data: null } });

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
        else if (path === '/bookings/46486?history=paged') answer = ok(RECORD());
        else if (path === '/bookings/46486/host-credit' && method === 'GET') answer = ok(PREVIEW());
        else if (path === '/bookings/46486/host-credit' && method === 'POST') answer = ok({ row_id: 44332, code: '50046486', host_id: 6953, amount_cents: 1800, balance_cents: 546600, description: String((body as { description: string }).description) });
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
function mount(permissions: Permission[] = ALL) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter([{ path: '/bookings/:id', element: <BookingDetailPage /> }], { initialEntries: ['/bookings/46486'] });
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
const posts = () => calls.filter((c) => c.method === 'POST' && c.path === '/bookings/46486/host-credit');
/** The body of the one credit that was sent; fails loudly if nothing was. */
const sentBody = () => {
  const sent = posts();
  expect(sent.length).toBeGreaterThan(0);
  return sent[0]!.body;
};

describe('Credit the host button', () => {
  it('shows for bookings.refund and not without it', async () => {
    mount();
    expect(await screen.findByRole('button', { name: 'Credit the host' })).toBeInTheDocument();
  });
  it('is not there without bookings.refund', async () => {
    mount(['bookings.view']);
    await screen.findByRole('heading', { name: 'Booking #50046486' });
    expect(screen.queryByRole('button', { name: 'Credit the host' })).toBeNull();
  });
});

describe('Credit the host dialog', () => {
  const open = async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Credit the host' }));
    return screen.findByRole('dialog');
  };

  it('offers the app’s own share and live’s wordings, newest first, with the booking number already in them', async () => {
    const dialog = await open();
    const amount = (await within(dialog).findByLabelText(/^Credit \(\$\)/)) as HTMLInputElement;
    expect(amount.value).toBe('18.00');
    expect(within(dialog).getByText('Suggested credit: $18.00. The host’s share of this booking is $18.00 (its total less the guest booking fee, the commission and any discount the host carries).')).toBeInTheDocument();
    expect(within(dialog).queryByText(/80%/)).toBeNull();
    const description = within(dialog).getByLabelText(/^Description/) as HTMLTextAreaElement;
    expect(description.value).toBe('Cancellation credit for booking #50046486');
    const wording = within(dialog).getByLabelText('Wording') as HTMLSelectElement;
    expect([...wording.options].map((o) => o.textContent)).toEqual(['Cancellation credit for booking #50046486', 'Credit for booking #50046486', 'Type my own…']);
  });

  it('says plainly that the guest is not refunded and the booking is unchanged', async () => {
    const dialog = await open();
    await within(dialog).findByLabelText(/^Credit \(\$\)/);
    expect(within(dialog).getByRole('heading', { name: 'Price Summary' })).toBeInTheDocument();
    expect(within(dialog).queryByText(/What happens/i)).toBeNull();
    expect(within(dialog).getByText('Total Order Value (AUD)')).toBeInTheDocument();
    expect(within(dialog).getByText('Total SniffSpace fees')).toBeInTheDocument();
    expect(within(dialog).getByText('Host balance after credit')).toBeInTheDocument();
    expect(within(dialog).getByText('$5,466.00')).toBeInTheDocument();
  });

  /* Owner, 22 Dec 2026: the popup exists for the credit, and the price summary pushed it off a small screen. */
  it('the credit amount comes before the price summary, which folds like the one in the refund popup', async () => {
    const dialog = await open();
    const amount = await within(dialog).findByLabelText(/^Credit \(\$\)/);
    const prices = within(dialog).getByRole('heading', { name: 'Price Summary' });
    expect(Boolean(amount.compareDocumentPosition(prices) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    const fold = prices.closest('details')!;
    expect(fold.open).toBe(true);
    await userEvent.click(prices);
    expect(fold.open).toBe(false);
  });

  it('sends the amount in cents, the wording and the row the admin saw', async () => {
    const dialog = await open();
    await within(dialog).findByLabelText(/^Credit \(\$\)/);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Credit the host' }));
    expect(posts()).toHaveLength(1);
    expect(sentBody()).toEqual({ amount_cents: 1800, description: 'Cancellation credit for booking #50046486', last_row_id: 44331, note: '' });
    expect(await screen.findByText('$18.00 credited to the host')).toBeInTheDocument();
    expect(await screen.findByText(/The guest was not refunded and nothing was sent/)).toBeInTheDocument();
  });

  it('uses the selected credit description', async () => {
    const dialog = await open();
    await within(dialog).findByLabelText(/^Credit \(\$\)/);
    await userEvent.selectOptions(within(dialog).getByLabelText('Wording'), 'amount_credited');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Credit the host' }));
    expect(sentBody()).toMatchObject({ description: 'Credit for booking #50046486' });
  });

  it('takes the admin’s own words when a request dictates them', async () => {
    const dialog = await open();
    await within(dialog).findByLabelText(/^Credit \(\$\)/);
    const description = within(dialog).getByLabelText(/^Description/);
    await userEvent.clear(description);
    await userEvent.type(description, 'Credit for Booking # 50046486 to Paypal');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Credit the host' }));
    expect(sentBody()).toMatchObject({ description: 'Credit for Booking # 50046486 to Paypal' });
  });

  it('the Credit ($) box takes money only and refuses more than the booking’s total', async () => {
    const dialog = await open();
    const amount = (await within(dialog).findByLabelText(/^Credit \(\$\)/)) as HTMLInputElement;
    await userEvent.clear(amount);
    await userEvent.type(amount, '-12.3x4');
    expect(amount.value).toBe('12.34');

    await userEvent.clear(amount);
    await userEvent.type(amount, '23.01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Credit the host' }));
    expect(within(dialog).getByText(/cannot be more than the booking’s total of \$23\.00/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);

    await userEvent.clear(amount);
    await userEvent.type(amount, '23.00');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Credit the host' }));
    expect(posts()).toHaveLength(1);
  });

  it('needs a description', async () => {
    const dialog = await open();
    await within(dialog).findByLabelText(/^Credit \(\$\)/);
    await userEvent.clear(within(dialog).getByLabelText(/^Description/));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Credit the host' }));
    expect(within(dialog).getByText(/Please say what this credit is for/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });

  it('a host already credited for this booking is shown and cannot be credited again', async () => {
    handler = (method, path) =>
      method === 'GET' && path === '/bookings/46486/host-credit'
        ? ok(PREVIEW({ already_credited: { row_id: 44332, amount_cents: 2400, description: 'Credit for booking #50046486', created_date: '2026-09-30 01:10:02' } }))
        : undefined;
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Credit the host' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/already been credited \$24\.00 for this booking\./)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Credit the host' })).toBeDisabled();
    expect(within(dialog).queryByLabelText(/^Credit \(\$\)/)).toBeNull();
  });

  it('when the ledger moved meanwhile the refusal is shown and nothing is claimed', async () => {
    handler = (method, path) =>
      method === 'POST' && path === '/bookings/46486/host-credit' ? bad(409, 'changed', 'This host’s earnings have changed since you opened this (a payout or another entry was added). Please look again before crediting.') : undefined;
    const dialog = await open();
    await within(dialog).findByLabelText(/^Credit \(\$\)/);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Credit the host' }));
    expect(await screen.findByText('The host was not credited')).toBeInTheDocument();
    expect(await screen.findByText(/look again before crediting/)).toBeInTheDocument();
  });
});

describe('The suggested host credit explains itself', () => {
  it('a host already paid its share is suggested $0.00, and told why', async () => {
    const { hostShareHint } = await import('@/modules/bookings/hostShareHint');
    expect(hostShareHint({ proposed_cents: 0, share_cents: 1800, held_cents: 1800 }))
      .toBe('Suggested credit: $0.00. The host’s share of this booking is $18.00 (its total less the guest booking fee, the commission and any discount the host carries), and the host already holds $18.00 for it.');
  });
  it('an older answer without the share still reads correctly', async () => {
    const { hostShareHint } = await import('@/modules/bookings/hostShareHint');
    expect(hostShareHint({ proposed_cents: 2400 })).toBe('Suggested credit: $24.00. The host’s share of this booking is $24.00 (its total less the guest booking fee, the commission and any discount the host carries).');
  });
});

describe('A shared friend code whose completion credit cannot be placed', () => {
  it('suggests nothing and says why', async () => {
    const { hostShareHint } = await import('@/modules/bookings/hostShareHint');
    expect(hostShareHint({ proposed_cents: 0, share_cents: 1800, held_cents: 0, held_unclear: true }))
      .toBe('No credit is suggested: the host’s completion credit under this shared friend code cannot be matched to this visit. Check the host’s earnings before crediting.');
  });
});
