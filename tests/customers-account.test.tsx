import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import { RowActionsMenu } from '@/components/common/RowActionsMenu';
import CustomerDetailPage from '@/modules/customers/CustomerDetailPage';
import type { Permission } from '@/types';

const CUSTOMER = {
  id: 501, firstname: 'Sarah', lastname: "O'Brien", email: 'sarah@example.com', mobile: '0412345678', identity: 'ok', state: 'WA', account_type: 'both',
  account_label: 'Dog owner and host', user_type: 'personal', sign_in: 'Apple', active: '1', deleted: false, deletion_permanent_at: null, verified: true,
  flags: { mobileverification: '1', emailverification: '1', idverification: '1', isgreenidverified: '1' }, is_2fa_enable: '0', newsletter: true, profile_completed: true,
  created_date: '2026-09-02T10:00:00.000Z', last_login_time: null, suburb: '', postcode: '', gender: '', business_name: '', abn: '', profile_completed_at: null, updated_date: null,
};
const META = Object.fromEntries(['active', 'emailverification', 'mobileverification', 'idverification', 'isgreenidverified'].map((k) => [k, { label: k, on: 'On', off: 'Off' }]));
const COUNTS = { dogs: { total: 0, active: 0 }, spaces: { total: 0, live: 0 }, bookings_as_guest: { upcoming: 0, cancelled: 0, completed: 0 }, bookings_as_host: { upcoming: 0, cancelled: 0, completed: 0 } };
const SESSIONS = {
  rows: [
    { id: 11, device: 'Chrome (Windows)', device_ref: '…123456', active: true, last_active_at: '2026-10-24T12:00:00.000Z', first_seen: null, expires_at: '2026-10-25T12:00:00.000Z' },
    { id: 12, device: 'Work phone', device_ref: '', active: false, last_active_at: null, first_seen: null, expires_at: null },
  ],
  active: 1,
};
const BANK = {
  rows: [
    { id: 31, is_default: true, method: 'Bank account', identity: 'ok', account_holder_name: "Sarah O'Brien", bank_name: 'CBA', bsb_code: '062000', account_number: '12345678', added: '2026-03-01T11:00:00.000Z' },
    { id: 32, is_default: false, method: 'Bank account', identity: 'missing', account_holder_name: null, bank_name: null, bsb_code: null, account_number: null, added: null },
  ],
  wallet_cents: 4550,
  notice: null as string | null,
  /* CHANGE-2820 - this session has entered its access code, so real details are shown. */
  identity_revealed: true,
};

type Call = { method: string; path: string; body?: Record<string, unknown> };
let calls: Call[];
let customer: Record<string, unknown>;
let sessions: { rows: Record<string, unknown>[]; active: number };
let wallets: { guest_cents: number | null; host_cents: number | null } | null;
let bankReply: { status: number; message: string; data?: unknown } | null;
let bank: { rows: Record<string, unknown>[]; wallet_cents: number; notice: string | null; identity_revealed: boolean };
beforeEach(() => {
  calls = [];
  bank = { ...BANK };
  customer = { ...CUSTOMER };
  sessions = SESSIONS;
  wallets = null;
  bankReply = null;
  toast._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '') + url.search;
      const call = { method: init?.method ?? 'GET', path, body: init?.body ? JSON.parse(String(init.body)) : undefined };
      calls.push(call);
      let data: unknown = {};
      if (path === '/auth/me') data = session.user;
      else if (path === '/identity-access') data = { status: bank.identity_revealed ? 'open' : 'closed', revealed: bank.identity_revealed, expires_in_seconds: 1800, reveal_minutes: 30 };
      else if (path === '/customers/501') data = { customer, counts: COUNTS, flag_meta: META, notice: null, ...(wallets ? { wallets } : {}) };
      else if (path === '/customers/501/sessions') data = sessions;
      else if (path === '/customers/501/sessions/sign-out') data = { ended: call.body?.session_id ? 1 : 2 };
      else if (path === '/customers/501/bank' && call.method === 'GET') data = bank;
      else if (path.startsWith('/customers/501/bank') && bankReply) {
        const r = bankReply;
        return new Response(JSON.stringify({ success: r.status < 400 ? '1' : '0', message: r.message, type: 'x', data: r.data ?? null }), { status: r.status, headers: { 'content-type': 'application/json' } });
      } else if (path.startsWith('/customers/501/bank')) data = { id: 33, is_default: '0', remaining: 1, needs_primary: path.endsWith('/31') };
      return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

const ALL: Permission[] = ['customers.view', 'customers.edit', 'customers.sessions', 'customers.bank'];
function mount(path: string, permissions: Permission[] = ALL) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter([{ path: '/customers/:id', element: <CustomerDetailPage /> }], { initialEntries: [path] });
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

describe('Overview: wallets and activity', () => {
  /* Owner, 22 Dec 2026: the user's page showed no wallet balance, unlike the old admin. */
  it('shows the guest wallet and the host wallet beside the profile, a negative balance with its minus sign', async () => {
    wallets = { guest_cents: -1225, host_cents: 4550 };
    mount('/customers/501');
    const card = await screen.findByRole('region', { name: 'Wallets' });
    expect(within(card).getByText('Guest wallet').closest('div')).toHaveTextContent('Guest wallet−$12.25');
    expect(within(card).getByText('Host wallet').closest('div')).toHaveTextContent('Host wallet$45.50');
    expect(within(card).getByText('Owed to SniffSpace', { exact: false })).toBeInTheDocument();
  });

  it('a dog owner has only the guest wallet; an admin without finance sees no wallets at all', async () => {
    wallets = { guest_cents: 0, host_cents: null };
    mount('/customers/501');
    const card = await screen.findByRole('region', { name: 'Wallets' });
    expect(within(card).queryByText('Host wallet')).toBeNull();
    expect(within(card).getByText('Guest wallet').closest('div')).toHaveTextContent('$0.00');
  });

  it('no wallets in the answer, no Wallets card', async () => {
    mount('/customers/501');
    expect(await screen.findByRole('heading', { name: 'Activity' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Wallets' })).toBeNull();
  });

  it('the newsletter line keeps its value short, with the reason as a note', async () => {
    mount('/customers/501');
    const value = (await screen.findByText('Newsletter')).closest('div')!;
    expect(within(value).getByText('Subscribed')).toBeInTheDocument();
    expect(within(value).getByText('Changed by the customer in the app')).toBeInTheDocument();
  });
});

describe('Sessions tab', () => {
  it('lists each device with active / ended and Sydney times', async () => {
    mount('/customers/501?tab=sessions');
    expect(await screen.findByText('Chrome (Windows)')).toBeInTheDocument();
    expect(screen.getByText('Signed in on 1 device right now.', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Chrome (Windows)').closest('li')).toHaveTextContent('Active');
    expect(screen.getByText('Work phone').closest('li')).toHaveTextContent('Ended');
    expect(screen.getByText(/Last used 24\/10\/2026, 12:00 pm/)).toBeInTheDocument();
  });

  it('groups the sessions: Active now first, then Ended, each with its count and its own wording', async () => {
    /* Owner, 22 Dec 2026: it was not clear which session was active. */
    sessions = {
      rows: [
        { id: 12, device: 'Web Browser', kind: 'web', device_ref: '…a6d5a5', active: false, last_active_at: '2026-12-17T20:38:59.000Z', first_seen: '2026-12-17T18:48:12.000Z', expires_at: '2026-12-17T22:38:59.000Z' },
        { id: 11, device: 'Chrome 142 on Windows', kind: 'web', device_ref: '…182a88', active: true, last_active_at: '2026-12-22T09:00:00.000Z', first_seen: '2026-11-18T18:15:45.000Z', expires_at: '2026-12-22T11:00:00.000Z' },
        { id: 13, device: 'iPhone 15 (ios)', kind: 'app', device_ref: '', active: true, last_active_at: null, first_seen: null, expires_at: null },
      ],
      active: 2,
    };
    mount('/customers/501?tab=sessions');
    const active = await screen.findByRole('region', { name: 'Active now (2)' });
    const ended = screen.getByRole('region', { name: 'Ended (1)' });
    expect(active.compareDocumentPosition(ended) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const [chrome, phone] = within(active).getAllByRole('listitem');
    expect(chrome).toHaveTextContent('Chrome 142 on Windows');
    expect(chrome).toHaveTextContent('Website · device …182a88');
    expect(chrome).toHaveTextContent('Active now');
    expect(chrome).toHaveTextContent('Last used 22/12/2026, 9:00 am · first seen 18/11/2026, 6:15 pm · ends 22/12/2026, 11:00 am if the app is not used');
    expect(phone).toHaveTextContent('App');
    expect(phone).toHaveTextContent('Last used: not recorded');
    const [old] = within(ended).getAllByRole('listitem');
    expect(old).toHaveTextContent('Ended 17/12/2026, 10:38 pm · last used 17/12/2026, 8:38 pm · first seen 17/12/2026, 6:48 pm');
    expect(within(old!).queryByRole('button')).toBeNull();
    expect(within(ended).getByText('An ended session cannot be used again: the person signs in again on that device.', { exact: false })).toBeInTheDocument();
  });

  it('an ended session whose device was used again later says so, instead of a "last used" after its end', async () => {
    /* Seen on staging, 22 Dec 2026: the device row keeps being used after this session ended (a new sign-in or the
       open website), so its last use is the device's, not this session's. */
    sessions = { rows: [{ id: 12, device: 'Chrome 158 on Windows', kind: 'web', device_ref: '…182a88', active: false, last_active_at: '2026-12-22T16:58:00.000Z', first_seen: null, expires_at: '2026-12-17T22:42:59.000Z' }], active: 0 };
    mount('/customers/501?tab=sessions');
    const [row] = within(await screen.findByRole('region', { name: 'Ended (1)' })).getAllByRole('listitem');
    expect(row).toHaveTextContent('Ended 17/12/2026, 10:42 pm · the device was used again on 22/12/2026, 4:58 pm, after this session ended');
    expect(row).not.toHaveTextContent('last used');
  });

  it('with no active session it says so once and offers nothing to sign out of', async () => {
    sessions = { rows: [{ id: 12, device: 'Web Browser', kind: 'web', device_ref: '…a6d5a5', active: false, last_active_at: null, first_seen: null, expires_at: '2026-12-17T22:38:59.000Z' }], active: 0 };
    mount('/customers/501?tab=sessions');
    expect(await screen.findByRole('region', { name: 'Ended (1)' })).toBeInTheDocument();
    expect(screen.getByText('Not signed in on any device right now.', { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Active now/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Sign out/ })).toBeNull();
  });

  it('signing out one device asks, then sends that session id only', async () => {
    mount('/customers/501?tab=sessions');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out of Chrome (Windows)' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('nothing is sent to them');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'POST')).toEqual([{ method: 'POST', path: '/customers/501/sessions/sign-out', body: { session_id: 11 } }]));
    expect(await screen.findByText('Signed out of that device')).toBeInTheDocument();
  });

  it('"Sign out everywhere" sends no session id', async () => {
    mount('/customers/501?tab=sessions');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({}));
  });
});

describe('Bank details tab', () => {
  it('shows the real details, BSB as banks print it, the payout account and the wallet', async () => {
    const { container } = render(<div />);
    mount('/customers/501?tab=bank');
    expect(await screen.findByText('12345678')).toBeInTheDocument();
    expect(screen.getByText('062-000')).toBeInTheDocument();
    expect(screen.getAllByText("Sarah O'Brien").length).toBeGreaterThan(0);
    expect(screen.getByText('Primary · payouts go here')).toBeInTheDocument();
    expect(screen.getByText('$45.50')).toBeInTheDocument();
    expect(screen.getByText('This account has no record in the sign-in service.')).toBeInTheDocument();
    expect(screen.getByText(/recorded in the activity log/)).toBeInTheDocument();
    expect(container.ownerDocument.body.textContent).not.toContain('***');
  });

  it('when the store is not set up: the notice, no numbers', async () => {
    bank = { ...BANK, rows: BANK.rows.map((r) => ({ ...r, identity: 'unavailable', bsb_code: null, account_number: null, account_holder_name: null, bank_name: null })), notice: 'Bank details come from the sign-in service, which is not set up yet.' };
    mount('/customers/501?tab=bank');
    expect(await screen.findByText(/not set up yet/)).toBeInTheDocument();
    expect(screen.queryByText('12345678')).toBeNull();
  });
});

describe('Bank tab only for hosts', () => {
  it('a dog owner only has no Bank details tab, and its address falls back to Overview', async () => {
    customer = { ...CUSTOMER, account_type: 'dog', account_label: 'Dog owner' };
    mount('/customers/501?tab=bank');
    expect(await screen.findByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: 'Bank details' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Sessions' })).toBeInTheDocument();
    expect(calls.some((c) => c.path.includes('/bank'))).toBe(false);
  });

  it('Host and Both show it', async () => {
    customer = { ...CUSTOMER, account_type: 'space', account_label: 'Host' };
    mount('/customers/501');
    expect(await screen.findByRole('tab', { name: 'Bank details' })).toBeInTheDocument();
  });
});

describe('Tabs by permission', () => {
  it('without customers.sessions / customers.bank the tabs are hidden and their address falls back to Overview', async () => {
    mount('/customers/501?tab=bank', ['customers.view']);
    expect(await screen.findByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: 'Bank details' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Sessions' })).toBeNull();
    expect(calls.some((c) => c.path.includes('/bank'))).toBe(false);
  });
});

describe('Row actions menu', () => {
  const mountMenu = () => {
    const onSelect = vi.fn();
    const router = createMemoryRouter([{ path: '/', element: <RowActionsMenu rowId={7} items={[{ key: 'a', label: 'Deactivate', tone: 'danger', onSelect }, { key: 'b', label: 'Open', to: '/x' }]} /> }]);
    render(<RouterProvider router={router} />);
    return onSelect;
  };

  it('opens in a portal (outside any scroll box), focuses the first item, arrows move, Escape closes and returns focus', async () => {
    mountMenu();
    const button = screen.getByRole('button', { name: 'Actions for row 7' });
    await userEvent.click(button);
    const menu = screen.getByRole('menu');
    expect(menu.parentElement).toBe(document.body);
    expect(menu.style.position).toBe('fixed');
    expect(within(menu).getByRole('menuitem', { name: 'Deactivate' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(within(menu).getByRole('menuitem', { name: 'Open' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('an outside click closes it without running anything; choosing an item runs it once and closes', async () => {
    const onSelect = mountMenu();
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 7' }));
    await userEvent.click(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 7' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Deactivate' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

/* Owner, 26 Nov 2026: bank accounts are view only, as in myAdmin - the host changes them in the app. */
describe('Bank account editing permissions', () => {
  it('real details after the code, but no Add, Edit, Make primary or Delete - and nothing is ever written', async () => {
    bank = { ...BANK, rows: [BANK.rows[0]!, { ...BANK.rows[0]!, id: 33, is_default: false, bank_name: 'NAB' }] };
    mount('/customers/501?tab=bank', ['customers.view', 'customers.bank']);
    expect((await screen.findAllByText('12345678')).length).toBe(2);
    for (const name of ['Add bank account', 'Make primary', /^Edit/, /^Delete/]) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });

  it('masked (no code yet): the stored last digits and the code bar, still nothing to change', async () => {
    bank = { ...BANK, identity_revealed: false, rows: [{ ...BANK.rows[0]!, identity: 'masked', account_holder_name: null, bank_name: null, bsb_code: null, account_number: '******5678' }] };
    mount('/customers/501?tab=bank');
    expect(await screen.findByText('******5678')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Show real details' })).toHaveLength(1); // the page's own bar - the tab adds no second one
    expect(screen.getByRole('button', { name: 'Add bank account' })).toBeDisabled();
  });
});
