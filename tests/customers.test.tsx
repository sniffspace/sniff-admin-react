import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import CustomersPage from '@/modules/customers/CustomersPage';
import CustomerDetailPage from '@/modules/customers/CustomerDetailPage';
import type { Permission } from '@/types';

/* Real details as the server sends them (read from the Laravel store). */
const ROW = {
  id: 501,
  firstname: 'Sarah',
  lastname: "O'Brien",
  email: 'sarah.obrien@gmail.com',
  mobile: '0412345678',
  identity: 'ok',
  state: 'WA',
  account_type: 'both',
  account_label: 'Dog owner and host',
  user_type: 'personal',
  sign_in: 'Apple',
  active: '1',
  deleted: false,
  deletion_permanent_at: null,
  verified: false,
  flags: { mobileverification: '1', emailverification: '1', idverification: '0', isgreenidverified: '1' },
  is_2fa_enable: '1',
  newsletter: true,
  profile_completed: true,
  /* Stored as the Sydney clock read (2 Sep 2026 10:00 am) and handed over as if UTC. */
  created_date: '2026-09-02T10:00:00.000Z',
  last_login_time: null,
};
const ROW2 = { ...ROW, id: 502, firstname: 'Tom', lastname: null, email: null, mobile: null, identity: 'missing', active: '0' };
const META = {
  active: { label: 'Account', on: 'Active', off: 'Deactivated', offEffect: 'They are signed out of the app and cannot sign in until reactivated.' },
  emailverification: { label: 'Email verified', on: 'Verified', off: 'Not verified', offEffect: 'The app refuses sign-in for an account whose email is not verified.' },
  mobileverification: { label: 'Mobile verified', on: 'Verified', off: 'Not verified' },
  idverification: { label: 'ID verified', on: 'Verified', off: 'Not verified' },
  isgreenidverified: { label: 'Address verified (GreenID)', on: 'Verified', off: 'Not verified' },
};
const COUNTS = { dogs: { total: 2, active: 1 }, spaces: { total: 1, live: 1 }, bookings_as_guest: { upcoming: 1, cancelled: 0, completed: 4 }, bookings_as_host: { upcoming: 0, cancelled: 1, completed: 9 } };
const record = (extra: Record<string, unknown> = {}) => ({
  customer: { ...ROW, suburb: 'Perth', postcode: '6000', gender: 'Female', business_name: '', abn: '', profile_completed_at: null, updated_date: null, ...extra },
  counts: COUNTS,
  flag_meta: META,
  notice: null as string | null,
});
const PREVIEW = { state: 'active', deletion_permanent_at: null, removal_day: null, grace_days: 7, can_delete: true, blockers: { bookings: [], wallet_cents: 0 }, will_remove: { dogs: 2, spaces: 1 } };

type Call = { method: string; path: string; body?: Record<string, unknown> };
type Reply = { status?: number; data?: unknown; message?: string; type?: string; raw?: Response };
let calls: Call[];
let listNotice: string | null;
let customer: ReturnType<typeof record>;
let preview: typeof PREVIEW | Record<string, unknown>;
let override: ((call: Call) => Reply | undefined) | null;

beforeEach(() => {
  calls = [];
  listNotice = null;
  customer = record();
  preview = PREVIEW;
  override = null;
  toast._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '') + url.search;
      const call = { method: init?.method ?? 'GET', path, body: init?.body ? JSON.parse(String(init.body)) : undefined };
      calls.push(call);
      const custom = override?.(call);
      if (custom?.raw) return custom.raw;
      let data: unknown = custom?.data ?? {};
      if (!custom) {
        if (path === '/auth/me') data = session.user;
        else if (call.method === 'GET' && /^\/customers(\?|$)/.test(path)) data = { rows: [ROW, ROW2], total: 2, page: 1, per_page: 25, total_pages: 1, notice: listNotice };
        else if (call.method === 'GET' && path === '/customers/501') data = customer;
        else if (call.method === 'GET' && path === '/customers/501/deletion') data = preview;
        else if (call.method === 'GET' && path.startsWith('/customers/501/messages')) data = { channel: 'email', rows: [], next_before: null };
        else if (call.method === 'POST' && path === '/customers/bulk') data = { action: call.body?.action, changed: 1, unchanged: 1, failed: 0, results: [] };
        else if (call.method === 'POST' && path === '/customers/501/delete') data = { id: 501, mode: call.body?.mode, removal_day: '2026-10-31' };
        else if (call.method !== 'GET') data = { ...ROW, ...(call.body ?? {}) };
      }
      const status = custom?.status ?? 200;
      const ok = status < 400;
      return new Response(JSON.stringify({ success: ok ? '1' : '0', message: custom?.message ?? 'ok', type: custom?.type ?? 'ok', data }), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

const ALL: Permission[] = ['customers.view', 'customers.edit', 'customers.delete', 'customers.export'];
function mount(path: string, permissions: Permission[] = ALL) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter(
    [
      { path: '/customers', element: <CustomersPage /> },
      { path: '/customers/:id', element: <CustomerDetailPage /> },
    ],
    { initialEntries: [path] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Customers list', () => {
  it('shows the real email, mobile and surname, labels and the stored (Sydney) time - never a masked value', async () => {
    const { container } = mount('/customers');
    expect(await screen.findByText("Sarah O'Brien")).toBeInTheDocument();
    expect(screen.getByText('sarah.obrien@gmail.com')).toBeInTheDocument();
    expect(screen.getByText('0412345678')).toBeInTheDocument();
    expect(screen.getAllByText('Dog owner and host')).toHaveLength(2);
    expect(screen.getAllByText('Not fully').length).toBeGreaterThan(0);
    /* the time sits under the date on its own line (ERP density, 26 Nov 2026) */
    expect(screen.getAllByText('02/09/2026').length).toBeGreaterThan(0);
    expect(screen.getAllByText('10:00 am').length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain('***');
    for (const name of ['ID', 'Customer', 'Account', 'Signs in with', 'Verified', 'Status', 'Joined', 'Last sign-in']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument(); // sortable header
    }
    expect(screen.queryByRole('button', { name: 'Mobile' })).toBeNull(); // encrypted: no order in the database
  });

  it('a person with no row in the sign-in service says so instead of showing anything masked', async () => {
    mount('/customers');
    await screen.findByText('Tom');
    expect(screen.getAllByText('Not in the sign-in service').length).toBe(2);
  });

  it('filters and sort in the address reach the server unchanged', async () => {
    mount('/customers?account_type=dog&account_type=both&verified=0&joined_from=2026-01-01&joined_to=2026-01-31&sort=last_login_time&order=asc&q=sarah');
    await screen.findByText("Sarah O'Brien");
    const call = calls.find((c) => c.path.startsWith('/customers?'))!;
    const params = new URLSearchParams(call.path.split('?')[1]);
    expect(params.getAll('account_type')).toEqual(['dog', 'both']);
    expect(params.get('verified')).toBe('0');
    expect(params.get('joined_from')).toBe('2026-01-01');
    expect(params.get('joined_to')).toBe('2026-01-31');
    expect(params.get('sort')).toBe('last_login_time');
    expect(params.get('order')).toBe('asc');
    expect(params.get('search')).toBe('sarah');
  });

  it('shows the server notice (search or the sign-in service unavailable)', async () => {
    listNotice = 'Real email, mobile and surname are not set up yet (LARAVEL_DB_NAME, AES_KEY and AES_IV in the admin’s .env).';
    mount('/customers?q=sarah');
    expect(await screen.findByText(/not set up yet/)).toBeInTheDocument();
  });

  it('deactivate from the row menu asks first, sends active "0" and confirms', async () => {
    mount('/customers');
    await screen.findByText("Sarah O'Brien");
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 501' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Deactivate/ }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ path: '/customers/501/flags', body: { active: '0' } });
    expect(await screen.findByText("Sarah O'Brien has been deactivated.")).toBeInTheDocument();
  });

  it('bulk: tick rows, choose an action, confirm - one request with exactly the ticked ids', async () => {
    mount('/customers');
    await screen.findByText("Sarah O'Brien");
    expect(screen.queryByRole('region', { name: 'Bulk actions' })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select row 501' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select row 502' }));
    const bar = screen.getByRole('region', { name: 'Bulk actions' });
    expect(bar).toHaveTextContent('2 selected');
    await userEvent.click(within(bar).getByRole('button', { name: 'Activate' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('2 customers will be able to sign in');
    expect(dialog).toHaveTextContent('Nothing is sent to them');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Activate' }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/customers/bulk')).toHaveLength(1));
    expect(calls.find((c) => c.path === '/customers/bulk')?.body).toEqual({ action: 'activate', ids: [501, 502] });
    expect(await screen.findByText('Done: 1 activated, 1 already done.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Bulk actions' })).toBeNull();
  });

  it('bulk: "select all" ticks the page; a failure is reported with the reason', async () => {
    override = (c) =>
      c.path === '/customers/bulk'
        ? { data: { action: 'deactivate', changed: 1, unchanged: 0, failed: 1, results: [{ id: 502, ok: false, unchanged: false, message: 'This account has been deleted.' }] } }
        : undefined;
    mount('/customers');
    await screen.findByText("Sarah O'Brien");
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all rows on this page' }));
    const bar = screen.getByRole('region', { name: 'Bulk actions' });
    expect(bar).toHaveTextContent('2 selected');
    await userEvent.click(within(bar).getByRole('button', { name: 'Deactivate' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText('1 deactivated, 1 not changed')).toBeInTheDocument();
    expect(screen.getByText(/Customer 502: This account has been deleted\./)).toBeInTheDocument();
  });

  it('export: sends the current filters (no paging) and saves the file', async () => {
    const created: string[] = [];
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });
    override = (c) =>
      c.path.startsWith('/customers/export.csv')
        ? { raw: new Response('﻿"ID"\r\n"501"\r\n', { status: 200, headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="sniffspace-customers-2026-10-24.csv"' } }) }
        : undefined;
    mount('/customers?status=active&page=2&q=sarah');
    await screen.findByText("Sarah O'Brien");
    await userEvent.click(screen.getByRole('button', { name: /Export CSV/ }));
    await waitFor(() => expect(created).toEqual(['sniffspace-customers-2026-10-24.csv']));
    const params = new URLSearchParams(calls.find((c) => c.path.startsWith('/customers/export.csv'))!.path.split('?')[1]);
    expect(params.get('status')).toBe('active');
    expect(params.get('search')).toBe('sarah');
    expect(params.get('page')).toBeNull();
    expect(params.get('per_page')).toBeNull();
    expect(await screen.findByText('Export ready')).toBeInTheDocument();
    click.mockRestore();
  });

  it('export refused by the server shows its own words', async () => {
    override = (c) =>
      c.path.startsWith('/customers/export.csv') ? { status: 400, type: 'too_many_rows', message: '120,000 customers match. An export can hold up to 100,000 - narrow the filters.' } : undefined;
    mount('/customers');
    await screen.findByText("Sarah O'Brien");
    await userEvent.click(screen.getByRole('button', { name: /Export CSV/ }));
    expect(await screen.findByText('The export did not start')).toBeInTheDocument();
    expect(screen.getByText(/120,000 customers match/)).toBeInTheDocument();
  });

  it('a view-only role sees no write actions, no ticks and no export', async () => {
    mount('/customers', ['customers.view']);
    await screen.findByText("Sarah O'Brien");
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Export CSV/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 501' }));
    expect(screen.getByRole('menuitem', { name: /Open/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Deactivate/ })).toBeNull();
  });

  it('verification cannot be changed from the list: no Verify all in the row menu or the bulk bar', async () => {
    mount('/customers');
    await screen.findByText("Sarah O'Brien");
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 501' }));
    expect(screen.queryByRole('menuitem', { name: /Verify/ })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select row 501' }));
    const bar = screen.getByRole('region', { name: 'Bulk actions' });
    expect(within(bar).queryByRole('button', { name: /Verify/ })).toBeNull();
    expect(within(bar).getAllByRole('button').map((b) => b.textContent)).toEqual(['Activate', 'Deactivate', 'Clear selection']);
  });
});

describe('Customer record', () => {
  it('shows the real profile, counts, the account switch and verification as read-only status', async () => {
    const { container } = mount('/customers/501');
    expect(await screen.findByRole('heading', { name: "Sarah O'Brien" })).toBeInTheDocument();
    expect(screen.getByText('sarah.obrien@gmail.com')).toBeInTheDocument();
    expect(screen.getByText('Female')).toBeInTheDocument();
    expect(screen.getByText('Perth')).toBeInTheDocument();
    expect(screen.getByText('hosted, completed')).toBeInTheDocument();
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    expect(screen.getByRole('switch', { name: 'Account' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('switch', { name: /verified/i })).toBeNull();
    expect(screen.getByText('ID verified').closest('li')).toHaveTextContent('Not verified');
    expect(screen.getByText('Email verified').closest('li')).toHaveTextContent('Verified');
    expect(screen.getByText(/Verification is done by the customer in the app/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Verify all/ })).toBeNull();
    expect(container.textContent).not.toContain('***');
  });

  it('when the sign-in service cannot be read: plain words and the notice, not stars', async () => {
    customer = record({ email: null, lastname: null, mobile: null, gender: null, identity: 'unavailable' });
    customer.notice = 'Real email, mobile and surname could not be loaded from the sign-in service right now. Try again shortly.';
    mount('/customers/501');
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
    expect(screen.getAllByText('Not available').length).toBe(4);
  });

  it('deactivating asks first, says what happens, sends only active "0"', async () => {
    mount('/customers/501');
    await userEvent.click(await screen.findByRole('switch', { name: 'Account' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent("Sarah O'Brien is signed out of the app and cannot sign in until reactivated.");
    expect(dialog).toHaveTextContent('Nothing is sent to them');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.filter((c) => c.method === 'PATCH')).toEqual([{ method: 'PATCH', path: '/customers/501/flags', body: { active: '0' } }]);
    expect(await screen.findByText("Sarah O'Brien has been deactivated.")).toBeInTheDocument();
  });

  it('cancelling the confirmation sends nothing', async () => {
    mount('/customers/501');
    await userEvent.click(await screen.findByRole('switch', { name: 'Account' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('without customers.edit / customers.delete: the switch is disabled and there is no Delete', async () => {
    mount('/customers/501', ['customers.view']);
    expect(await screen.findByRole('switch', { name: 'Account' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('a bad id in the address is a plain error, not a crash', async () => {
    mount('/customers/abc');
    expect(await screen.findByText('That customer does not exist.')).toBeInTheDocument();
  });

  it('messages tab: switches channel, names the job, shows failures with the reason, pages older', async () => {
    override = (c) => {
      if (!c.path.startsWith('/customers/501/messages')) return undefined;
      const params = new URLSearchParams(c.path.split('?')[1]);
      if (params.get('channel') === 'cron') {
        return { data: { channel: 'cron', rows: [{ id: 900, at: '2026-10-08T15:00:05.000Z', title: 'Booking reminder - 24 hours before', detail: 'email + SMS · booking_24_hours · booking 50033', status: 'sent', error: '' }], next_before: null } };
      }
      if (params.get('before') === '600') return { data: { channel: 'email', rows: [{ id: 500, at: '2026-06-01T09:00:00.000Z', title: 'Older one', detail: '', status: 'sent', error: '' }], next_before: null } };
      return {
        data: {
          channel: 'email',
          rows: [
            { id: 692, at: '2026-10-23T15:36:38.000Z', title: 'Sniffspace New Booking #50033', detail: '', status: 'sent', error: '' },
            { id: 600, at: '2026-07-01T12:00:00.000Z', title: 'Space reminder', detail: 'Space complete reminder', status: 'failed', error: 'Mailbox full' },
          ],
          next_before: 600,
        },
      };
    };
    mount('/customers/501?tab=messages');
    expect(await screen.findByText('Sniffspace New Booking #50033')).toBeInTheDocument();
    expect(screen.getByText('23/10/2026, 3:36 pm')).toBeInTheDocument();
    expect(screen.getByText('Reason: Mailbox full')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show older' }));
    expect(await screen.findByText('Older one')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Cron reminders' }));
    expect(await screen.findByText('Booking reminder - 24 hours before')).toBeInTheDocument();
    expect(screen.getByText(/booking_24_hours/)).toBeInTheDocument();
    expect(screen.getByText('08/10/2026, 3:00 pm')).toBeInTheDocument();
  });

  it('messages tab: an empty channel says so', async () => {
    mount('/customers/501?tab=messages');
    expect(await screen.findByText('No emails recorded')).toBeInTheDocument();
  });
});

describe('Delete a customer', () => {
  it('explains every step, needs DELETE typed, and sends the chosen mode (grace by default)', async () => {
    mount('/customers/501');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/signed out of the app on every device/)).toBeInTheDocument();
    expect(dialog).toHaveTextContent('2 dogs, 1 space, saved devices and bank details are removed');
    expect(dialog).toHaveTextContent('bookings, payments and reviews stay');
    expect(dialog).toHaveTextContent('The admin sends nothing');
    expect(dialog).toHaveTextContent('the app itself emails them');
    const confirm = within(dialog).getByRole('button', { name: 'Delete (restorable for 7 days)' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox'), 'delete');
    expect(confirm).toBeDisabled();
    await userEvent.clear(within(dialog).getByRole('textbox'));
    await userEvent.type(within(dialog).getByRole('textbox'), 'DELETE');
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() => expect(calls.filter((c) => c.path === '/customers/501/delete')).toHaveLength(1));
    expect(calls.find((c) => c.path === '/customers/501/delete')?.body).toEqual({ mode: 'grace', confirm: 'DELETE' });
    expect(await screen.findByText(/You can restore the account until 31\/10\/2026/)).toBeInTheDocument();
  });

  it('"Delete now" changes the wording and the request', async () => {
    mount('/customers/501');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(await within(dialog).findByLabelText(/Delete now/));
    expect(dialog).toHaveTextContent('At the next clean-up run');
    await userEvent.type(within(dialog).getByRole('textbox'), 'DELETE');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete now' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/customers/501/delete')?.body).toEqual({ mode: 'now', confirm: 'DELETE' }));
  });

  it('upcoming bookings or a wallet balance block it, with the bookings listed', async () => {
    preview = {
      ...PREVIEW,
      can_delete: false,
      blockers: { bookings: [{ booking_id: 50033, date: '2026-11-02', checkin_time: '09:00', space_name: 'Big Yard', role: 'host', other_party: 'Alex' }], wallet_cents: 12550 },
    };
    mount('/customers/501');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('This account cannot be deleted yet')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Booking #50033 · 02/11/2026 at 09:00 (space time) · Big Yard · as the host (with Alex)');
    expect(dialog).toHaveTextContent('unpaid wallet balance of $125.50');
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    expect(within(dialog).getByRole('button', { name: /Delete/ })).toBeDisabled();
  });

  it('a refusal from the server is shown and the check reloads', async () => {
    override = (c) => (c.path === '/customers/501/delete' ? { status: 409, type: 'active_bookings', message: 'This customer has 1 upcoming booking. Cancel it before deleting the account.' } : undefined);
    mount('/customers/501');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(await within(dialog).findByRole('textbox'), 'DELETE');
    await userEvent.click(within(dialog).getByRole('button', { name: /Delete \(restorable/ }));
    expect(await screen.findByText('The account was not deleted')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/customers/501/deletion').length).toBeGreaterThanOrEqual(2);
  });

  it('a deleted account shows the banner and Restore, which asks and posts once', async () => {
    customer = record({ deleted: true, deletion_permanent_at: '2026-10-31T03:00:00.000Z' });
    mount('/customers/501');
    expect(await screen.findByText(/This account is deleted and is due to be removed for good on 31\/10\/2026, 2:00 pm/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Account' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Nothing is sent to them');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/customers/501/restore')).toHaveLength(1));
    expect(await screen.findByText("Sarah O'Brien is restored.")).toBeInTheDocument();
  });
});
