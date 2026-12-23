import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { formatDateTime } from '@/lib/format';
import { ToastViewport } from '@/components/common/Toast';
import HostPayoutsPage from '@/modules/finance/HostPayoutsPage';
import HostCompletedPaymentsPage from '@/modules/finance/HostCompletedPaymentsPage';
import HostPayoutDetailPage from '@/modules/finance/HostPayoutDetailPage';
import TransactionsPage from '@/modules/finance/TransactionsPage';
import SniffBankPage from '@/modules/finance/SniffBankPage';
import GuestWalletPage from '@/modules/finance/GuestWalletPage';
import BankingExplorerPage from '@/modules/finance/BankingExplorerPage';
import { previousMonth } from '@/modules/finance/month';
import type { Permission } from '@/types';

const FP = 'a'.repeat(32);
const HOST = (id: number, name: string, bank = true) => ({ id, name, email: `host${id}@example.com`, mobile: null, account_no: `100${id}`, spaces: 'Big Yard', bank: { on_file: bank, changed_recently: false, changed_at: null } });
const PAYOUT_ROW = (id: number, name: string, o: Record<string, unknown> = {}) => ({
  id,
  host: HOST(id, name),
  credit_rows: 3,
  debit_rows: 1,
  credits_cents: 14200,
  debits_cents: 400,
  amount_cents: 13800,
  fingerprint: FP,
  paid_at: null,
  invoice: { exists: false, name: `invoice_september_2026_${id}.pdf`, made_at: null },
  can_pay: true,
  status: null,
  ...o,
});
/* A paid month in each state the API names (finance.payouts paidStatus). */
const PAID_ROW = (id: number, name: string, status: string, o: Record<string, unknown> = {}) =>
  PAYOUT_ROW(id, name, { fingerprint: null, can_pay: false, status, paid_at: '2026-10-02T10:15:00.000Z', invoice: { exists: status !== 'no_invoice', name: `invoice_september_2026_${id}.pdf`, made_at: '2026-10-02T00:15:00.000Z' }, ...o });
const PAID_MONTHS = {
  rows: [
    PAID_ROW(501, "Sarah O'Brien", 'paid'),
    PAID_ROW(502, 'Tom Nguyen', 'zero', { amount_cents: 0, credits_cents: 3000, debits_cents: 3000 }),
    PAID_ROW(503, 'Ava Smith', 'no_invoice'),
    PAID_ROW(504, 'Liam Chen', 'more_to_settle'),
  ],
  total: 4,
  page: 1,
  per_page: 25,
  total_pages: 1,
  summary: { hosts: 4, amount_cents: 41400, without_bank: 0, to_pay_hosts: 1, paid_hosts: 4 },
  month: { month: 9, year: 2026, label: 'September 2026', future: false },
  notice: null,
};
const PAYOUTS = (state: string) => ({
  rows:
    state === 'paid'
      ? [PAYOUT_ROW(501, "Sarah O'Brien", { fingerprint: null, paid_at: '2026-10-02T10:15:00.000Z', invoice: { exists: true, name: 'invoice_september_2026_501.pdf', made_at: '2026-10-02T00:15:00.000Z' }, can_pay: false, status: 'paid' })]
      : [PAYOUT_ROW(501, "Sarah O'Brien"), { ...PAYOUT_ROW(502, 'Tom Nguyen'), host: HOST(502, 'Tom Nguyen', false), can_pay: false }],
  total: state === 'paid' ? 1 : 2,
  page: 1,
  per_page: 25,
  total_pages: 1,
  summary: { hosts: 2, amount_cents: 27600, without_bank: 1, to_pay_hosts: 2, paid_hosts: 1 },
  month: { month: 9, year: 2026, label: 'September 2026', future: false },
  notice: null,
});
const DETAIL = {
  month: { month: 9, year: 2026, label: 'September 2026', future: false },
  host: HOST(501, "Sarah O'Brien"),
  rows: [
    { id: 9001, type: 'credit', description: 'Booking id 50047001 Completed', amount_cents: 1600, liability_cents: 0, booking: { code: '50047001', id: 47001 }, booking_date: '2026-09-03', created_at: '2026-09-03T08:00:00.000Z', paid: false, paid_at: null },
    { id: 9002, type: 'debit', description: 'Booking cancel for Big Yard', amount_cents: 400, liability_cents: 0, booking: { code: '50047003', id: 47003 }, booking_date: '2026-09-12', created_at: '2026-09-12T08:00:00.000Z', paid: false, paid_at: null },
  ],
  to_pay: { credit_rows: 1, debit_rows: 1, credits_cents: 1600, debits_cents: 400, to_pay_cents: 1200, fingerprint: FP, can_pay: true },
  paid: { credit_rows: 0, debit_rows: 0, credits_cents: 0, debits_cents: 0, amount_cents: 0 },
  invoice: { exists: false, name: 'invoice_september_2026_501.pdf', made_at: null, size: 0 },
  notice: null,
};
const BANK = { rows: [{ id: 3, is_default: true, state: 'ok', account_holder_name: "Sarah O'Brien", bank_name: 'Westpac', bsb_code: '032000', account_number: '123456789', updated_at: null }], notice: null };
const PAID = { host_id: 501, month: 9, year: 2026, amount_cents: 13800, rows: 4, payout_row: 777, invoice: { made: true, reason: '', name: 'invoice_september_2026_501.pdf', url: '' }, email: { sent: false, blocked: true } };
const WALLET = {
  guest: { id: 700, name: 'Donna Evans', email: 'donna@example.com', mobile: null },
  balance_cents: 16400,
  last_row_id: 96330,
  movements: 2,
  rows: [
    { id: 96330, guest: null, type: 'credit', description: 'Credit - booking cancellation for ID 50047062', amount_cents: 16400, balance_cents: 16400, booking: { key: 50047062, id: 47062 }, booking_date: '2026-11-02', created_at: '2026-10-24T19:00:00.000Z', receipt: null },
    { id: 96000, guest: null, type: 'debit', description: 'Payment for Space Booking ID 50047062', amount_cents: 16400, balance_cents: 0, booking: { key: 50047062, id: 47062 }, booking_date: '2026-11-02', created_at: '2026-10-20T19:00:00.000Z', receipt: null },
  ],
  total: 2,
  page: 1,
  per_page: 25,
  cancelled_bookings: [{ id: 47062, code: '50047062', date: '2026-11-02', space_name: 'Big Yard' }],
  notice: null,
};

type Answer = { status?: number; body: unknown; headers?: Record<string, string> };
let calls: { method: string; path: string; body: unknown }[];
let handler: (method: string, path: string, body: unknown) => Answer | undefined;
const ok = (data: unknown): Answer => ({ body: { success: '1', message: 'ok', type: 'ok', data } });
const OPEN = { status: 'open', revealed: true, expires_in_seconds: 1500, reveal_minutes: 29 };
const CLOSED = { status: 'closed', revealed: false, expires_in_seconds: 0, reveal_minutes: 29 };
/* This session's access code window (GET /identity-access). Open unless a test closes it. */
let accessState: typeof OPEN | typeof CLOSED;

beforeEach(() => {
  calls = [];
  handler = () => undefined;
  accessState = OPEN;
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
        else if (path === '/identity-access') answer = ok(accessState);
        else if (/^\/payouts\?/.test(path)) answer = ok(PAYOUTS(url.searchParams.get('state') || 'to_pay'));
        else if (path === '/payouts/501/bank') answer = ok(BANK);
        else if (/^\/payouts\/501\?/.test(path)) answer = ok(DETAIL);
        else if (/^\/transactions\?/.test(path)) answer = ok({ rows: [], total: 0, page: 1, per_page: 25, total_pages: 1, summary: { credits_cents: 0, debits_cents: 0 }, notice: null });
        else if (/^\/sniffbank\/movements\?/.test(path)) answer = ok({ rows: [], total: 0, page: 1, per_page: 25, total_pages: 1, notice: null });
        else if (/^\/sniffbank\/700\/fee\?/.test(path)) answer = ok({ found: true, provider: 'stripe', provider_name: 'Stripe', fee_cents: 309, gross_cents: 16400, share_cents: Math.round((309 * Number(url.searchParams.get('amount_cents'))) / 16400), source: 'stripe_payment', reference: 'ch_1', booking: '50047062' });
        else if (/^\/sniffbank\/700(\?|$)/.test(path)) answer = ok(WALLET);
        else if (/^\/sniffbank\?/.test(path)) answer = ok({ rows: [{ id: 700, guest: WALLET.guest, balance_cents: 16400, movements: 2, last_at: '2026-10-24T19:00:00.000Z' }], total: 1, page: 1, per_page: 25, total_pages: 1, summary: { guests: 9578, positive: 742, owed_cents: 2378190, negative: 1, zero: 8835 }, notice: null });
        else answer = ok({});
      }
      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'content-type': 'application/json', ...(answer.headers || {}) } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

const ALL: Permission[] = ['finance.view', 'finance.payout', 'finance.invoice', 'finance.adjust', 'finance.export', 'customers.view', 'bookings.view'];
function mount(path: string, permissions: Permission[] = ALL) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter(
    [
      { path: '/finance/payouts', element: <HostPayoutsPage /> },
      { path: '/finance/payouts/:hostId', element: <HostPayoutDetailPage /> },
      { path: '/finance/payouts/completed', element: <HostCompletedPaymentsPage /> },
      { path: '/finance/payouts/completed/:hostId', element: <HostPayoutDetailPage /> },
      { path: '/finance/transactions', element: <TransactionsPage /> },
      { path: '/finance/ledger', element: <SniffBankPage /> },
      { path: '/finance/ledger/:userId', element: <GuestWalletPage /> },
      { path: '/finance/banking', element: <BankingExplorerPage /> },
      { path: '/finance/banking/:bookingId', element: <BankingExplorerPage /> },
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

describe('SniffBank banking explorer', () => {
  it('shows source amounts, keeps bank unverified, and checks the provider only on request', async () => {
    handler = (method, path) => method === 'GET' && path.startsWith('/sniffbank/banking/bookings/17')
      ? ok({ booking: { id: 17, code: '500017', guest_id: 4, host_id: 8, status: '4', payment_method: '1', stored_total_cents: 10250, discount_cents: 0, service_fee_cents: 250, stored_commission_cents: 1500, stored_wallet_paid_cents: 0, stored_other_paid_cents: 10250, currency: null, source: 'dtm_booking' }, wallet_rows: [], host_rows: [{ id: 19, person_id: 8, type: 'credit', description: 'Booking completed', amount_cents: 8500, balance_after_cents: 8500, paid: false, occurred_at: null, source: 'dtm_transaction' }], provider: path.includes('check_provider=true') ? { status: 'fee_found', provider: 'stripe', fee_cents: 220, reference: 'ch_test' } : { status: 'not_checked' }, bank: { status: 'unverified', reason: 'No approved bank statement is linked to this booking.' }, journal: { status: 'unavailable' } })
      : undefined;
    mount('/finance/banking/17');
    expect(await screen.findByText('Booking #500017')).toBeInTheDocument();
    expect(screen.getByText(/Bank settlement unverified/i)).toBeInTheDocument();
    expect(calls.filter((c) => c.path.includes('check_provider=true'))).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Check provider' }));
    await waitFor(() => expect(calls.some((c) => c.path.includes('check_provider=true'))).toBe(true));
    expect(await screen.findByText('ch_test')).toBeInTheDocument();
  });
});

describe('Host payouts', () => {
  it('opens on last month (Sydney), shows what is owed and who has no bank account', async () => {
    mount('/finance/payouts');
    expect(await screen.findByText(/\$276\.00 to pay to 2 hosts for September 2026\. 1 has no bank account yet\./)).toBeInTheDocument();
    const { month, year } = previousMonth();
    const first = calls.find((c) => c.path.startsWith('/payouts?'))!.path;
    expect(first).toContain(`month=${month}`);
    expect(first).toContain(`year=${year}`);
    expect(screen.getByText('Missing')).toBeInTheDocument();
  });

  it('Mark as paid: the bank account to pay into, the tick, then the request with the fingerprint', async () => {
    mount('/finance/payouts?month=9&year=2026');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for row 501' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Mark as paid' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('123456789')).toBeInTheDocument();
    expect(within(dialog).getByText('032000')).toBeInTheDocument();
    handler = (m, p) => (m === 'POST' && p === '/payouts/501/paid' ? ok(PAID) : undefined);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    expect(await within(dialog).findByText('Tick the box to confirm the money has been transferred.')).toBeInTheDocument();
    expect(posts('/payouts/501/paid')).toHaveLength(0);
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Transfer reference/ }), 'BANK-9');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /I have transferred \$138\.00/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    await waitFor(() => expect(posts('/payouts/501/paid')).toHaveLength(1));
    expect(posts('/payouts/501/paid')[0]!.body).toEqual({ month: 9, year: 2026, fingerprint: FP, transferred: true, reference: 'BANK-9', note: '' });
    expect(await screen.findByText(/No email was sent: sending is switched off on this server/)).toBeInTheDocument();
  });

  it('a host without a bank account cannot be marked paid; without finance.payout nothing can be', async () => {
    mount('/finance/payouts?month=9&year=2026');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for row 502' }));
    expect(await screen.findByRole('menuitem', { name: 'View month' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Mark as paid' })).toBeNull();
  });
  it('without finance.payout: no selection and no Mark as paid', async () => {
    mount('/finance/payouts?month=9&year=2026', ['finance.view']);
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for row 501' }));
    expect(await screen.findByRole('menuitem', { name: 'View month' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Mark as paid' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Select row 501' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Export CSV' })).toBeNull();
  });

  it('several at once: only payable hosts can be chosen; one request with each fingerprint', async () => {
    mount('/finance/payouts?month=9&year=2026');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select row 501' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select row 502' }));
    expect(screen.getByText(/1 selected · \$138\.00/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark selected as paid' }));
    const dialog = await screen.findByRole('dialog');
    handler = (m, p) => (m === 'POST' && p === '/payouts/paid' ? ok({ results: [{ host_id: 501, status: 'paid', message: 'ok', amount_cents: 13800 }], paid: 1, not_changed: 0, amount_cents: 13800 }) : undefined);
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /I have transferred each/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark 1 as paid' }));
    await waitFor(() => expect(posts('/payouts/paid')).toHaveLength(1));
    expect(posts('/payouts/paid')[0]!.body).toEqual({ month: 9, year: 2026, transferred: true, hosts: [{ id: 501, fingerprint: FP }], reference: '', note: '' });
  });

  /* Owner, 26 Nov 2026: "Mark as paid" asks for the access code first - the invoice needs the host's real name. */
  it('Mark as paid asks for the access code first: the code bar in the dialog, no bank box, and nothing is sent', async () => {
    accessState = CLOSED;
    mount('/finance/payouts?month=9&year=2026');
    expect(screen.queryByRole('button', { name: 'Show real details' })).toBeNull(); // not on the list itself
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for row 501' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Mark as paid' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('button', { name: 'Show real details' })).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/payouts/501/bank')).toBe(false);
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /I have transferred \$138\.00/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    expect(await within(dialog).findByText(/Enter your access code first/)).toBeInTheDocument();
    expect(posts('/payouts/501/paid')).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Not yet' }));

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select row 501' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark selected as paid' }));
    const many = await screen.findByRole('dialog');
    expect(await within(many).findByRole('button', { name: 'Show real details' })).toBeInTheDocument();
    await userEvent.click(within(many).getByRole('checkbox', { name: /I have transferred each/ }));
    await userEvent.click(within(many).getByRole('button', { name: 'Mark 1 as paid' }));
    expect(await within(many).findByText(/Enter your access code first/)).toBeInTheDocument();
    expect(posts('/payouts/paid')).toHaveLength(0);
  });

  it('paid tab: the request asks for paid months; the invoice can be viewed, "Make the invoice again" is hidden for now', async () => {
    mount('/finance/payouts?month=9&year=2026&state=paid');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for row 501' }));
    expect(await screen.findByRole('menuitem', { name: 'View invoice' })).toBeInTheDocument();
    /* Owner, 4 Dec 2026: "Make the invoice again" hidden as of now (SHOW_REMAKE_INVOICE). */
    expect(screen.queryByRole('menuitem', { name: 'Make the invoice again' })).toBeNull();
    expect(calls.some((c) => c.path.includes('state=paid'))).toBe(true);
  });
});

describe('Host completed payments (owner, 3 Dec 2026)', () => {
  it('asks for the paid months only, with no To pay tab, no ticks and no Mark as paid', async () => {
    handler = (m, p) => (m === 'GET' && /^\/payouts\?/.test(p) ? ok(PAID_MONTHS) : undefined);
    mount('/finance/payouts/completed?month=9&year=2026');
    expect(await screen.findByRole('heading', { name: 'Host payments' })).toBeInTheDocument();
    expect(await screen.findByText("Sarah O'Brien")).toBeInTheDocument();
    const asked = calls.filter((c) => c.path.startsWith('/payouts?'));
    expect(asked.length).toBeGreaterThan(0);
    for (const c of asked) expect(c.path).toContain('state=paid');
    expect(screen.queryByRole('radiogroup', { name: 'Payout state' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('4 hosts paid for September 2026: $414.00 in total.');
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 501' }));
    expect(screen.queryByRole('menuitem', { name: 'Mark as paid' })).toBeNull();
    expect(await screen.findByRole('menuitem', { name: 'View invoice' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Make the invoice again' })).toBeNull();
  });

  it('each paid month is coloured and named by what it still needs, with the colour key', async () => {
    handler = (m, p) => (m === 'GET' && /^\/payouts\?/.test(p) ? ok(PAID_MONTHS) : undefined);
    mount('/finance/payouts/completed?month=9&year=2026');
    await screen.findByText("Sarah O'Brien");
    const rowOf = (name: string) => screen.getByText(name).closest('tr')!;
    const expected: [string, string, string][] = [
      ["Sarah O'Brien", 'success', 'Paid'],
      /* Owner, 23 Dec 2026: a month closed at $0.00 is "Paid" like any other; the amount column says $0.00. */
      ['Tom Nguyen', 'success', 'Paid'],
      ['Ava Smith', 'warning', 'Invoice not generated'],
      ['Liam Chen', 'danger', 'More to pay'],
    ];
    for (const [name, tone, word] of expected) {
      expect(rowOf(name)).toHaveAttribute('data-row-tone', tone);
      expect(within(rowOf(name)).getByText(word)).toBeInTheDocument();
    }
    const key = screen.getByRole('note', { name: 'What the row colours mean' });
    expect(within(key).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Green: Paid', 'Amber: Invoice not generated', 'Red: More to pay']);
    /* Owner, 4 Dec 2026: the Invoice column says "Generated", and a dash when there is none. */
    const index = [...screen.getByRole('table').querySelectorAll('thead th')].findIndex((h) => h.textContent?.trim().startsWith('Invoice'));
    expect(index).toBeGreaterThan(-1);
    expect(rowOf("Sarah O'Brien").children[index]).toHaveTextContent(/^Generated$/);
    expect(rowOf('Ava Smith').children[index]).toHaveTextContent(/^—$/);
  });

  it('every column sorts on the server', async () => {
    handler = (m, p) => (m === 'GET' && /^\/payouts\?/.test(p) ? ok(PAID_MONTHS) : undefined);
    mount('/finance/payouts/completed?month=9&year=2026');
    await screen.findByText("Sarah O'Brien");
    const sortOf: [string, string][] = [['Host', 'name'], ['Spaces', 'spaces'], ['Credits', 'credits_cents'], ['Debits', 'debits_cents'], ['Paid', 'amount_cents'], ['Paid on', 'paid_at'], ['Status', 'status'], ['Invoice', 'invoice']];
    for (const [name, key] of sortOf) {
      await userEvent.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(calls.some((c) => c.path.startsWith('/payouts?') && c.path.includes(`sort=${key}`))).toBe(true));
    }
  });

  it('a host is opened inside the list, and the way back returns to it', async () => {
    handler = (m, p) => (m === 'GET' && /^\/payouts\?/.test(p) ? ok(PAID_MONTHS) : undefined);
    mount('/finance/payouts/completed?month=9&year=2026');
    expect(await screen.findByRole('link', { name: /Sarah O'Brien/ })).toHaveAttribute('href', '/finance/payouts/completed/501?month=9&year=2026');
    handler = () => undefined;
    await userEvent.click(screen.getByRole('link', { name: /Sarah O'Brien/ }));
    expect(await screen.findByRole('heading', { name: "Sarah O'Brien · September 2026" })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Host payments' })).toHaveAttribute('href', '/finance/payouts/completed?month=9&year=2026');
  });
});

describe('A host’s month', () => {
  it('a paid month names when its invoice was generated; "Make it again" is hidden for now (owner, 4 Dec 2026)', async () => {
    const madeAt = '2026-10-02T00:15:00.000Z';
    const paidMonth = { ...DETAIL, paid: { credit_rows: 1, debit_rows: 0, credits_cents: 1600, debits_cents: 0, amount_cents: 1600 }, invoice: { exists: true, name: 'invoice_september_2026_501.pdf', made_at: madeAt, size: 2048 } };
    handler = (m, p) => (m === 'GET' && /^\/payouts\/501\?/.test(p) ? ok(paidMonth) : undefined);
    mount('/finance/payouts/501?month=9&year=2026');
    expect(await screen.findByRole('button', { name: 'View invoice' })).toBeInTheDocument();
    expect(screen.getByText('Generated', { selector: 'dt' }).nextElementSibling).toHaveTextContent(formatDateTime(madeAt));
    expect(screen.queryByRole('button', { name: 'Make it again' })).toBeNull();
  });

  it('the rows with their bookings, no invoice generated yet (a dash), and before the access code no bank account is read', async () => {
    accessState = CLOSED;
    mount('/finance/payouts/501?month=9&year=2026');
    expect(await screen.findByRole('heading', { name: "Sarah O'Brien · September 2026" })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '#50047001' })).toHaveAttribute('href', '/bookings/47001');
    expect(screen.getByText('Generated', { selector: 'dt' }).nextElementSibling).toHaveTextContent(/^—$/);
    expect(screen.getByRole('button', { name: 'Show bank details' })).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/payouts/501/bank')).toBe(false);
  });

  /* Owner, 22 Dec 2026: with "Real details are shown" in the top bar, a masked bank account on the same page is confusing. */
  it('while real details are shown, the Bank account card shows the real account at once: no masked copy, nothing to press, the change still marked', async () => {
    const bank = { on_file: true, changed_recently: true, changed_at: '2026-12-17T17:17:11.000Z', masked: { bank_name: 'C*********** B***', bsb: '0623**', account_ending: '321' } };
    handler = (m, p) => (m === 'GET' && /^\/payouts\/501\?/.test(p) ? ok({ ...DETAIL, host: { ...DETAIL.host, bank } }) : undefined);
    mount('/finance/payouts/501?month=9&year=2026');
    const card = (await screen.findByRole('heading', { name: 'Bank account' })).closest('section')!;
    expect(await within(card).findByText('123456789')).toBeInTheDocument();
    expect(within(card).getByText('Westpac')).toBeInTheDocument();
    expect(within(card).queryByText(/Ending 321/)).toBeNull();
    expect(within(card).queryByText('C*********** B***')).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Show bank details' })).toBeNull();
    expect(within(card).getByText('Bank details updated').closest('[data-changed]')).toHaveTextContent('17/12/2026');
    expect(calls.filter((c) => c.path === '/payouts/501/bank')).toHaveLength(1);
  });

  it('real details shown to an admin who may not pay hosts: the masked copy stays and the real account is never asked for', async () => {
    const bank = { on_file: true, changed_recently: false, changed_at: null, masked: { bank_name: 'C*********** B***', bsb: '0623**', account_ending: '321' } };
    handler = (m, p) => (m === 'GET' && /^\/payouts\/501\?/.test(p) ? ok({ ...DETAIL, host: { ...DETAIL.host, bank } }) : undefined);
    mount('/finance/payouts/501?month=9&year=2026', ['finance.view']);
    const card = (await screen.findByRole('heading', { name: 'Bank account' })).closest('section')!;
    expect(within(card).getByText('Ending 321')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Show bank details' })).toBeNull();
    expect(calls.some((c) => c.path === '/payouts/501/bank')).toBe(false);
  });

  const LOCKED: Answer = { status: 403, body: { success: '0', message: 'Enter your access code to see bank details.', type: 'identity_locked', data: null } };
  const CODE = { status: 'code_required', revealed: false, challenge_id: 'c1', masked_email: 'a***@x', expires_in_seconds: 90, resend_after_seconds: 30, sent: true };
  /** A server whose window is shut until the code is entered, and which reads no bank account before that. */
  const codeServer = () => {
    accessState = CLOSED;
    handler = (m, p) => {
      if (m === 'POST' && p === '/identity-access/start') return ok(accessState.revealed ? accessState : CODE);
      if (m === 'POST' && p === '/identity-access/verify') return ok((accessState = OPEN));
      if (m === 'POST' && p === '/identity-access/close') return ok((accessState = CLOSED));
      if (p === '/payouts/501/bank' && !accessState.revealed) return LOCKED;
      return undefined;
    };
  };

  it('Show bank details asks for the access code, then shows the account without a second press', async () => {
    codeServer();
    mount('/finance/payouts/completed/501?month=9&year=2026');
    await userEvent.click(await screen.findByRole('button', { name: 'Show bank details' }));
    const dialog = await screen.findByRole('dialog');
    expect(calls.some((c) => c.path === '/payouts/501/bank')).toBe(false);
    expect(screen.queryByText('The bank account could not be shown')).toBeNull();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /6-digit code/ }), '123456');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Unlock details' }));
    expect(await screen.findByText('123456789')).toBeInTheDocument();
    expect(posts('/identity-access/start')).toHaveLength(1);
  });

  it('closing the code popup shows nothing, and the button asks again', async () => {
    codeServer();
    mount('/finance/payouts/501?month=9&year=2026');
    await userEvent.click(await screen.findByRole('button', { name: 'Show bank details' }));
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.some((c) => c.path === '/payouts/501/bank')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Show bank details' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('Hide again takes the bank details off the page', async () => {
    codeServer();
    accessState = OPEN;
    mount('/finance/payouts/501?month=9&year=2026');
    expect(await screen.findByText('123456789')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hide again' }));
    await waitFor(() => expect(screen.queryByText('123456789')).toBeNull());
    expect(await screen.findByRole('button', { name: 'Show bank details' })).toBeInTheDocument();
  });

  it('when the server has already ended the window, the page finds out and offers the code again', async () => {
    codeServer();
    accessState = OPEN;
    const base = handler;
    /* The screen still believes the window is open; the server refuses the bank account and says the window has ended. */
    handler = (m, p, b) => {
      if (p !== '/payouts/501/bank') return base(m, p, b);
      accessState = CLOSED;
      return LOCKED;
    };
    mount('/finance/payouts/501?month=9&year=2026');
    const button = await screen.findByRole('button', { name: 'Show bank details' });
    expect(screen.queryByText('123456789')).toBeNull();
    await userEvent.click(button);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});

describe('Transactions', () => {
  it('filters from the address reach the server', async () => {
    mount('/finance/transactions?kind=liability&paid=no&created_from=2026-09-01&created_to=2026-09-30&host_id=501');
    await waitFor(() => expect(calls.some((c) => c.path.startsWith('/transactions?'))).toBe(true));
    const p = calls.find((c) => c.path.startsWith('/transactions?'))!.path;
    for (const part of ['kind=liability', 'paid=no', 'created_from=2026-09-01', 'created_to=2026-09-30', 'host_id=501']) expect(p).toContain(part);
  });
});

describe('SniffBank', () => {
  it('who holds what, and the movements view', async () => {
    mount('/finance/ledger');
    expect(await screen.findByText('742 customers hold $23,781.90 in SniffBank.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /All movements/ }));
    await waitFor(() => expect(calls.some((c) => c.path.startsWith('/sniffbank/movements?'))).toBe(true));
  });

  it('add a credit: a note is required, the guest’s line is shown, live’s words are sent', async () => {
    mount('/finance/ledger/700');
    await userEvent.click(await screen.findByRole('button', { name: 'Add a credit' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Amount/ }), '12.50');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add the credit' }));
    expect(await within(dialog).findByText('Please enter a note.')).toBeInTheDocument();
    expect(within(dialog).getByText('Credit by Sniffspace')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('radio', { name: /A cancelled booking/ }));
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: /Cancelled booking/ }), '47062');
    expect(within(dialog).getByText('Sniffspace Credit - booking cancellation for ID 50047062')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Why/ }), 'Goodwill');
    handler = (m, p) => (m === 'POST' && p === '/sniffbank/700/credit' ? ok({ row_id: 96331, description: 'x', amount_cents: 1250, balance_cents: 17650 }) : undefined);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add the credit' }));
    await waitFor(() => expect(posts('/sniffbank/700/credit')).toHaveLength(1));
    expect(posts('/sniffbank/700/credit')[0]!.body).toEqual({ kind: 'booking', booking_id: 47062, amount_cents: 1250, note: 'Goodwill', last_row_id: 96330 });
  });

  it('money sent with Stripe’s own fee: the provider’s figure, its share, then the request', async () => {
    mount('/finance/ledger/700');
    await userEvent.click(await screen.findByRole('button', { name: 'Record money sent' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('textbox', { name: /Amount leaving the wallet/ })).toHaveValue('164.00');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: /The booking it relates to/ }), '47062');
    await userEvent.click(within(dialog).getByRole('radio', { name: /What Stripe or PayPal charged/ }));
    expect(await within(dialog).findByText(/Stripe charged/)).toBeInTheDocument();
    expect(within(dialog).getByText(/on the \$164\.00 payment \(ch_1\)/)).toBeInTheDocument();
    expect(within(dialog).getByText(/For \$164\.00 returned:/)).toBeInTheDocument();
    expect(within(dialog).getByText(/“Payment Gateway Fee” −\$3\.09/)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Payment reference/ }), 'BANK-77');
    handler = (m, p) => (m === 'POST' && p === '/sniffbank/700/transfer' ? ok({ rows: [1, 2], amount_cents: 16400, fee_cents: 309, sent_cents: 16091, balance_cents: 0 }) : undefined);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record the transfer' }));
    await waitFor(() => expect(posts('/sniffbank/700/transfer')).toHaveLength(1));
    expect(posts('/sniffbank/700/transfer')[0]!.body).toEqual({ method: 'bank', amount_cents: 16400, fee_mode: 'provider', booking_id: 47062, reference: 'BANK-77', note: '', last_row_id: 96330 });
  });

  it('money sent: more than the balance is refused; a typed fee needs a note', async () => {
    mount('/finance/ledger/700');
    await userEvent.click(await screen.findByRole('button', { name: 'Record money sent' }));
    const dialog = await screen.findByRole('dialog');
    const amount = within(dialog).getByRole('textbox', { name: /Amount leaving the wallet/ });
    await userEvent.clear(amount);
    await userEvent.type(amount, '200.00');
    await userEvent.click(within(dialog).getByRole('radio', { name: /Enter the fee/ }));
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Fee/ }), '1.35');
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Payment reference/ }), 'R');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record the transfer' }));
    expect(await within(dialog).findByText(/It cannot be more than the balance, \$164\.00/)).toBeInTheDocument();
    expect(within(dialog).getByText('Please enter a note.')).toBeInTheDocument();
    expect(posts('/sniffbank/700/transfer')).toHaveLength(0);
  });
});

describe('Host payments: masked bank details and the updated mark (client, 22 Dec 2026)', () => {
  const MASKED = { bank_name: 'C*********** B***', bsb: '0623**', account_ending: '321' };
  const withBank = (bank: Record<string, unknown>) => ({ ...DETAIL, host: { ...DETAIL.host, bank: { on_file: true, changed_recently: false, changed_at: null, masked: MASKED, ...bank } } });
  /* Masked is what an admin sees BEFORE the access code; the two lists below stay masked after it as well. */
  beforeEach(() => {
    accessState = CLOSED;
  });

  it('a host’s month shows the bank account masked, with only the last three digits, without asking for it', async () => {
    handler = (m, p) => (m === 'GET' && /^\/payouts\/501\?/.test(p) ? ok(withBank({})) : undefined);
    mount('/finance/payouts/501?month=9&year=2026');
    const card = (await screen.findByRole('heading', { name: 'Bank account' })).closest('section')!;
    expect(within(card).getByText('C*********** B***')).toBeInTheDocument();
    expect(within(card).getByText('0623**')).toBeInTheDocument();
    expect(within(card).getByText('Ending 321')).toBeInTheDocument();
    expect(within(card).queryByText('Bank details updated')).toBeNull();
    expect(calls.some((c) => c.path === '/payouts/501/bank')).toBe(false);
  });

  it('bank details changed this month are highlighted and say when, as the old page did', async () => {
    handler = (m, p) => (m === 'GET' && /^\/payouts\/501\?/.test(p) ? ok(withBank({ changed_recently: true, changed_at: '2026-12-17T17:17:11.000Z' })) : undefined);
    mount('/finance/payouts/501?month=9&year=2026');
    const mark = await screen.findByText('Bank details updated');
    const block = mark.closest('[data-changed]')!;
    expect(block).toHaveAttribute('data-changed', 'true');
    expect(block).toHaveTextContent('17/12/2026');
    expect(block).toHaveTextContent('Ending 321');
  });

  it('a host with no bank account says so, and offers nothing to show', async () => {
    handler = (m, p) => (m === 'GET' && /^\/payouts\/501\?/.test(p) ? ok(withBank({ on_file: false, masked: null })) : undefined);
    mount('/finance/payouts/501?month=9&year=2026');
    const card = (await screen.findByRole('heading', { name: 'Bank account' })).closest('section')!;
    expect(within(card).getByText('Missing')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Show bank details' })).toBeNull();
  });

  it('the month’s rows are a table with a total, not a long list', async () => {
    mount('/finance/payouts/501?month=9&year=2026');
    const table = await screen.findByRole('table', { name: 'September 2026 rows' });
    expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Booking', 'Entry', 'Visit', 'Written', 'Paid', 'Amount']);
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent('#50047001');
    expect(rows[1]).toHaveTextContent('Booking id 50047001 Completed');
    expect(rows[1]).toHaveTextContent('Not paid yet');
    expect(rows[1]).toHaveTextContent('+$16.00');
    expect(rows[2]).toHaveTextContent('−$4.00');
    expect(rows[3]).toHaveTextContent('Total');
    expect(rows[3]).toHaveTextContent('$12.00');
  });

  it('a host with many spaces shows the first few and opens the rest on request', async () => {
    const spaces = Array.from({ length: 12 }, (_, i) => `Yard ${i + 1}`).join(', ');
    handler = (m, p) => (m === 'GET' && /^\/payouts\/501\?/.test(p) ? ok({ ...DETAIL, host: { ...DETAIL.host, spaces } }) : undefined);
    mount('/finance/payouts/501?month=9&year=2026');
    const more = await screen.findByRole('button', { name: 'Show all 12 spaces' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/Yard 12/)).toBeNull();
    await userEvent.click(more);
    expect(screen.getByText(/Yard 12/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show fewer spaces' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('the To pay list shows each host’s masked bank account and marks the one that changed, also while real details are shown', async () => {
    accessState = OPEN;
    const rows = [
      { ...PAYOUT_ROW(501, "Sarah O'Brien"), host: { ...HOST(501, "Sarah O'Brien"), bank: { on_file: true, changed_recently: true, changed_at: '2026-12-17T17:17:11.000Z', masked: MASKED } } },
      { ...PAYOUT_ROW(502, 'Tom Nguyen'), host: { ...HOST(502, 'Tom Nguyen'), bank: { on_file: true, changed_recently: false, changed_at: null, masked: { bank_name: 'A** B***', bsb: '0330**', account_ending: '777' } } } },
    ];
    handler = (m, p) => (m === 'GET' && /^\/payouts\?/.test(p) ? ok({ ...PAYOUTS('to_pay'), rows, total: 2 }) : undefined);
    mount('/finance/payouts?month=9&year=2026');
    const first = (await screen.findByText("Sarah O'Brien")).closest('tr')!;
    expect(within(first).getByText('Bank details updated')).toBeInTheDocument();
    expect(within(first).getByText(/Ending 321/)).toBeInTheDocument();
    const second = screen.getByText('Tom Nguyen').closest('tr')!;
    expect(within(second).getByText(/Ending 777/)).toBeInTheDocument();
    expect(within(second).queryByText('Bank details updated')).toBeNull();
  });

  it('Host payments (the paid list) shows the masked bank account too', async () => {
    const rows = PAID_MONTHS.rows.map((r, i) => (i === 0 ? { ...r, host: { ...r.host, bank: { on_file: true, changed_recently: false, changed_at: null, masked: MASKED } } } : r));
    handler = (m, p) => (m === 'GET' && /^\/payouts\?/.test(p) ? ok({ ...PAID_MONTHS, rows }) : undefined);
    mount('/finance/payouts/completed?month=9&year=2026');
    const first = (await screen.findByText("Sarah O'Brien")).closest('tr')!;
    expect(within(first).getByText(/Ending 321/)).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Bank account/ })).toBeInTheDocument();
  });
});
