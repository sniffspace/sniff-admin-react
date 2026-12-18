import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import CustomerDetailPage from '@/modules/customers/CustomerDetailPage';
import type { Permission } from '@/types';

/**
 * CHANGE-2820 - the access code that shows a customer's real details.
 *
 * The screen must show the masked values it is given, offer the code, walk the
 * admin through it, and only then ask the server again. The flow runs on a
 * customer's own page; once entered, lists and filters show real details too until the window ends (owner,
 * 4 Dec 2026, replacing the 26 Nov rule). The 30-minute window,
 * the code itself and what the server refuses are proven on the server side
 * (node-admin identity-access-qc / identity-masking-qc).
 */

const MASKED_ROW = {
  id: 501,
  firstname: 'Sarah',
  lastname: 'R****',
  email: 'sa***********@g****.com',
  mobile: '04******75',
  identity: 'masked',
  state: 'NSW',
  account_type: 'both',
  account_label: 'Dog owner and host',
  user_type: 'personal',
  sign_in: 'Email code',
  active: '1',
  deleted: false,
  deletion_permanent_at: null,
  verified: true,
  flags: { mobileverification: '1', emailverification: '1', idverification: '1', isgreenidverified: '1' },
  is_2fa_enable: '0',
  newsletter: false,
  profile_completed: true,
  created_date: '2026-01-01 00:00:00',
  last_login_time: null,
  suburb: '',
  postcode: '',
  gender: '',
  business_name: '',
  abn: '',
  profile_completed_at: null,
  updated_date: null,
};
const REAL_ROW = { ...MASKED_ROW, identity: 'ok', lastname: 'Robinson', email: 'sarah.robinson@gmail.com', mobile: '0412345675' };
const COUNTS = { dogs: { total: 0, active: 0 }, spaces: { total: 0, live: 0 }, bookings_as_guest: { upcoming: 0, cancelled: 0, completed: 0 }, bookings_as_host: { upcoming: 0, cancelled: 0, completed: 0 } };
const META = Object.fromEntries(['active', 'emailverification', 'mobileverification', 'idverification', 'isgreenidverified'].map((k) => [k, { label: k, on: 'On', off: 'Off' }]));
/* GET /customers/501 - a record's own page: real details once this session has entered its code. */
const recordBody = (revealed: boolean) => ({ customer: revealed ? REAL_ROW : MASKED_ROW, counts: COUNTS, flag_meta: META, notice: null, identity_revealed: revealed });

type Answer = { status?: number; body: unknown };
let calls: { method: string; path: string; body: unknown }[];
let revealed: boolean;
let startAnswer: Answer | undefined;
let verifyAnswer: Answer | undefined;
let resendAnswer: Answer | undefined;
const ok = (data: unknown): Answer => ({ body: { success: '1', message: 'ok', type: 'ok', data } });
const bad = (status: number, message: string, type = 'error'): Answer => ({ status, body: { success: '0', message, type, data: null } });

const CHALLENGE = {
  status: 'code_required',
  revealed: false,
  challenge_id: 'challenge-1',
  masked_email: 'ad**@e****.test',
  expires_in_seconds: 90,
  resend_after_seconds: 30,
  sent: true,
};
const OPEN = { status: 'open', revealed: true, expires_in_seconds: 1800, reveal_minutes: 30 };

beforeEach(() => {
  calls = [];
  revealed = false;
  startAnswer = undefined;
  verifyAnswer = undefined;
  resendAnswer = undefined;
  toast._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '') + url.search;
      const method = (init?.method || 'GET').toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path, body });
      let answer: Answer | undefined;
      if (path === '/auth/me') answer = ok(session.user);
      else if (path === '/identity-access') answer = ok(revealed ? OPEN : { status: 'closed', revealed: false, expires_in_seconds: 0, reveal_minutes: 30 });
      else if (path === '/identity-access/start') answer = startAnswer ?? ok(CHALLENGE);
      else if (path === '/identity-access/verify') {
        answer = verifyAnswer ?? ok(OPEN);
        if (!verifyAnswer) revealed = true;
      } else if (path === '/identity-access/resend') answer = resendAnswer ?? ok({ ...CHALLENGE, challenge_id: 'challenge-2' });
      else if (path === '/identity-access/close') {
        revealed = false;
        answer = ok({ status: 'closed', revealed: false, expires_in_seconds: 0, reveal_minutes: 30 });
      } else if (path === '/customers/501') answer = ok(recordBody(revealed));
      else answer = ok({});
      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

const PERMISSIONS: Permission[] = ['customers.view', 'customers.edit', 'customers.export'];
function mount() {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions: PERMISSIONS, avatar: 'A' });
  const router = createMemoryRouter([{ path: '/customers/:id', element: <CustomerDetailPage /> }], { initialEntries: ['/customers/501'] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const enterCode = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
  await user.click(await screen.findByRole('button', { name: /show real details/i }));
  const field = await screen.findByLabelText(/6-digit code/i);
  await user.type(field, code);
  await user.click(screen.getByRole('button', { name: /unlock details/i }));
};

it('shows the masked values it is given, and says they are hidden', async () => {
  mount();
  expect(await screen.findByText('sa***********@g****.com', {}, { timeout: 10_000 })).toBeTruthy();
  expect(screen.getByText('04******75')).toBeTruthy();
  expect(await screen.findByText(/Real details are hidden/i)).toBeTruthy();
  expect(screen.queryByText('sarah.robinson@gmail.com')).toBeNull();
});

it('asks for a code, says where it was sent, and shows the real values once it is right', async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByText('sa***********@g****.com');

  await user.click(await screen.findByRole('button', { name: /show real details/i }));
  expect(await screen.findByText(/ad\*\*@e\*\*\*\*\.test/)).toBeTruthy();
  expect(calls.some((c) => c.path === '/identity-access/start' && c.method === 'POST')).toBe(true);

  await user.type(await screen.findByLabelText(/6-digit code/i), '123456');
  await user.click(screen.getByRole('button', { name: /unlock details/i }));

  await waitFor(() => expect(screen.getByText('sarah.robinson@gmail.com')).toBeTruthy());
  const verify = calls.find((c) => c.path === '/identity-access/verify');
  expect(verify?.body).toEqual({ challenge_id: 'challenge-1', code: '123456' });
  /* The bar says so, and so does the toast - both are meant to. */
  expect(screen.getAllByText(/Real details are shown/i).length).toBeGreaterThan(0);
});

it('CHANGE-2832: the button asks the server first; the popup opens with the address and no generic toast repeats it', async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByText('sa***********@g****.com');
  expect(screen.queryByLabelText(/6-digit code/i)).toBeNull();
  await user.click(await screen.findByRole('button', { name: /show real details/i }));
  await screen.findByLabelText(/6-digit code/i);
  expect(calls.filter((c) => c.path === '/identity-access/start')).toHaveLength(1);
  /* the mock answers every request with the message "ok": it must not surface as a toast here */
  await new Promise((r) => setTimeout(r, 800));
  expect(screen.queryByText(/^ok$/)).toBeNull();
});

it('only digits go in, and a short code is refused before anything is sent', async () => {
  const user = userEvent.setup();
  mount();
  await user.click(await screen.findByRole('button', { name: /show real details/i }));
  const field = (await screen.findByLabelText(/6-digit code/i)) as HTMLInputElement;

  await user.type(field, 'a1b2c3d4e5');
  expect(field.value).toBe('12345');

  await user.click(screen.getByRole('button', { name: /unlock details/i }));
  expect((await screen.findAllByText('Please enter the 6-digit code.')).length).toBeGreaterThan(0);
  expect(calls.some((c) => c.path === '/identity-access/verify')).toBe(false);
});

it('a wrong code keeps the popup open and says what the server said', async () => {
  const user = userEvent.setup();
  verifyAnswer = bad(400, 'That code is not correct. 4 tries left.', 'code_wrong');
  mount();
  await enterCode(user, '000000');
  expect(await screen.findByText('That code is not correct. 4 tries left.')).toBeTruthy();
  expect(screen.getByLabelText(/6-digit code/i)).toBeTruthy();
  expect(screen.queryByText('sarah.robinson@gmail.com')).toBeNull();
});

it('a new code can be asked for, and the newest one is the one sent to the server', async () => {
  const user = userEvent.setup();
  /* The server decides the wait; here it has already passed. */
  startAnswer = ok({ ...CHALLENGE, resend_after_seconds: 0 });
  mount();
  await user.click(await screen.findByRole('button', { name: /show real details/i }));
  await screen.findByLabelText(/6-digit code/i);

  await user.click(await screen.findByRole('button', { name: /send a new code/i }));
  await waitFor(() => expect(calls.some((c) => c.path === '/identity-access/resend')).toBe(true));

  await user.type(await screen.findByLabelText(/6-digit code/i), '654321');
  await user.click(screen.getByRole('button', { name: /unlock details/i }));
  await waitFor(() => expect(calls.find((c) => c.path === '/identity-access/verify')?.body).toEqual({ challenge_id: 'challenge-2', code: '654321' }));
});

it('when sending is switched off the popup says so instead of pretending an email went out', async () => {
  const user = userEvent.setup();
  startAnswer = ok({ ...CHALLENGE, sent: false });
  mount();
  await user.click(await screen.findByRole('button', { name: /show real details/i }));
  expect(await screen.findByText(/Sending is switched off on this server/i)).toBeTruthy();
});

it('a window that is already open sends no code and shows the real values at once', async () => {
  const user = userEvent.setup();
  /* The server is already letting this session through - start says so and sends nothing. */
  startAnswer = ok(OPEN);
  mount();
  await screen.findByText('sa***********@g****.com');
  revealed = true;
  await user.click(await screen.findByRole('button', { name: /show real details/i }));
  await waitFor(() => expect(screen.queryByLabelText(/6-digit code/i)).toBeNull());
  await waitFor(() => expect(screen.getByText('sarah.robinson@gmail.com')).toBeTruthy());
  expect(calls.some((c) => c.path === '/identity-access/verify')).toBe(false);
});

it('"Hide again" masks everything straight away', async () => {
  const user = userEvent.setup();
  mount();
  await enterCode(user, '123456');
  await waitFor(() => expect(screen.getByText('sarah.robinson@gmail.com')).toBeTruthy());

  await user.click(await screen.findByRole('button', { name: /hide again/i }));
  await waitFor(() => expect(screen.getByText('sa***********@g****.com')).toBeTruthy());
  expect(screen.queryByText('sarah.robinson@gmail.com')).toBeNull();
});

it('the popup can be closed without entering anything', async () => {
  const user = userEvent.setup();
  mount();
  await user.click(await screen.findByRole('button', { name: /show real details/i }));
  await screen.findByLabelText(/6-digit code/i);
  await user.click(screen.getByRole('button', { name: /^cancel$/i }));
  await waitFor(() => expect(screen.queryByLabelText(/6-digit code/i)).toBeNull());
  expect(screen.getByText('sa***********@g****.com')).toBeTruthy();
});

it('a store that cannot be reached is said plainly, with no code box left waiting', async () => {
  const user = userEvent.setup();
  startAnswer = bad(503, 'The sign-in service is not available right now, so your code could not be sent. Try again shortly.', 'identity_unavailable');
  mount();
  await user.click(await screen.findByRole('button', { name: /show real details/i }));
  expect(await screen.findByText(/not available right now/i)).toBeTruthy();
});

/** The bar's clock, in seconds. */
const clockSeconds = () => {
  const [minutes = 0, seconds = 0] = screen.getByRole('timer').textContent!.trim().split(':').map(Number);
  return minutes * 60 + seconds;
};

it('counts the 30 minutes down on screen, from the server’s own number', async () => {
  // A real-time tick during the assertion would compete with the simulated clock.
  vi.useFakeTimers();
  try {
    revealed = true;
    mount();
    for (let tick = 0; tick < 20 && !screen.queryByRole('timer'); tick += 1) {
      await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    }
    expect(screen.getByRole('timer')).toBeTruthy();
    const started = clockSeconds();
    expect(started).toBeGreaterThan(29 * 60 + 50);
    expect(started).toBeLessThanOrEqual(30 * 60);

    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(clockSeconds()).toBe(started - 5);

    /* Stay inside the minute: at 60 s the screen re-asks and the server slides the window. */
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(clockSeconds()).toBe(started - 35);
    expect(screen.getByRole('timer').textContent).toMatch(/^\d{1,2}:[0-5]\d$/);
  } finally {
    vi.useRealTimers();
  }
});

it('when the time is up the page masks itself without a reload', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    revealed = true;
    mount();
    await waitFor(() => expect(screen.getByText('sarah.robinson@gmail.com')).toBeTruthy());

    /* The window really has ended on the server. */
    revealed = false;
    await vi.advanceTimersByTimeAsync(30 * 60 * 1000 + 2000);
    await waitFor(() => expect(screen.getByText('sa***********@g****.com')).toBeTruthy());
    expect(screen.getByText(/Real details are hidden/i)).toBeTruthy();
    expect(screen.queryByRole('timer')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('no clock while the details are hidden', async () => {
  mount();
  await screen.findByText('sa***********@g****.com');
  expect(screen.queryByRole('timer')).toBeNull();
});

/* ---------------- the bar is on every screen that shows a person ---------------- */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

/* Owner, 4 Dec 2026: once the code is entered real details show everywhere - lists and filters too - until the
   window ends, so the bar that offers the code (and hides them again) is on every list that shows people or codes as
   well as on each record's own page and in the payout dialogs ("Real details are hidden - it shows on the listing
   too, right?"). The finance pages are not listed here: their server side is changed by the finance work, which
   decides where their bar goes. */
it('the access bar is on every record page, in the payout dialogs and on every list that shows people or codes', () => {
  const records = [
    'customers/CustomerDetailPage.tsx',
    'customers/CustomerEditPage.tsx',
    'bookings/BookingDetailPage.tsx',
    'spaces/SpaceDetailPage.tsx',
    'spaces/SpaceEditPage.tsx',
    'dogs/DogDetailPage.tsx',
    'chat/ChatDetailPage.tsx',
    'coupons/CouponDetailPage.tsx',
    'gift-cards/GiftCardDetailPage.tsx',
    'space-alerts/SpaceAlertDetailPage.tsx',
    'reviews/ReviewDetailPage.tsx',
    'finance/HostPayoutDetailPage.tsx',
    'finance/PayoutDialogs.tsx',
  ];
  const lists = [
    'customers/CustomersPage.tsx',
    'access/AdminUsersPage.tsx',
    'bookings/BookingsPage.tsx',
    'bookings/BookingCalendarPage.tsx',
    'bookings/GuestBookingsPage.tsx',
    'spaces/SpacesPage.tsx',
    'spaces/SpaceLogsPage.tsx',
    'dogs/DogsPage.tsx',
    'chat/ChatWorkspace.tsx',
    'coupons/CouponsPage.tsx',
    'gift-cards/GiftCardsPage.tsx',
    'space-alerts/SpaceAlertsPage.tsx',
    'reviews/ReviewsPage.tsx',
  ];
  const root = join(process.cwd(), 'src/modules');
  const has = (file: string) => readFileSync(join(root, file), 'utf8').includes('<IdentityAccessBar');
  expect(records.filter((file) => !has(file))).toEqual([]);
  expect(lists.filter((file) => !has(file))).toEqual([]);
  expect(walk(root).filter((f) => f.endsWith('IdentityAccessBar.tsx')).length).toBe(1);
});

it('the bar and the code dialog say real details show everywhere - lists and filters too - and that downloaded files stay masked (owner, 4 Dec 2026)', () => {
  const read = (file: string) => readFileSync(join(process.cwd(), 'src/modules/identity', file), 'utf8');
  const bar = read('IdentityAccessBar.tsx');
  expect(bar).toMatch(/shown in full everywhere - on each record’s own page, in lists and in filters/);
  expect(bar).toMatch(/see them in full everywhere - records, lists and filters - for 30 minutes/);
  expect(bar).toMatch(/Downloaded files \(exports\) (always )?stay masked/);
  expect(bar).not.toMatch(/Lists and exports (always )?stay masked|as in myAdmin/);
  const dialog = read('IdentityAccessDialog.tsx');
  expect(dialog).toMatch(/everywhere for 30 minutes - records, lists and filters\. Downloaded files stay masked\./);
  for (const source of [bar, dialog]) expect(source).not.toMatch(/on each record's own page\.`/);
});
