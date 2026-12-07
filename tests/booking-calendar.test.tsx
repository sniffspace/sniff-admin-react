// CHANGE-2826 - the booking calendar: the month grid from the server's counts, the
// day panel in visit order with links to the booking, space, guest and host, the
// status tabs and state filter reaching the server, month navigation, the address
// carrying the view, the masked state, and the cut-off note.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import BookingCalendarPage from '@/modules/bookings/BookingCalendarPage';
import type { Permission } from '@/types';

const person = (id: number, name: string) => ({ id, name, email: `p${id}@example.com`, identity: 'ok' });
const ROW = (o: Record<string, unknown> = {}) => ({
  id: 47062, code: '50047062', space: { id: 565, name: 'Big Yard' }, guest: person(700, 'Donna Evans'), host: person(501, "Sarah O'Brien"), date: '2026-11-02', from: '09:00 am', to: '11:00 am', zone: 'AEDT',
  status: 'upcoming', status_label: 'Upcoming', cancelled_by: null, total_cents: 2100, discount_cents: 0, paid_cents: 2100, wallet_cents: 0, payment: 'card', payment_label: 'Card', dogs: 2,
  booked: null, invited_friends: false, joined: null, guest_reviewed: false, host_reviewed: false, ...o,
});
const MONTH = (month = '2026-11') => {
  const payload = {
  month,
  days: [
    { date: `${month}-02`, upcoming: 2, completed: 0, cancelled: 1 },
    { date: `${month}-15`, upcoming: 0, completed: 3, cancelled: 0 },
  ],
  status_tabs: [{ key: '', label: 'All bookings', count: 6 }, { key: 'upcoming', label: 'Upcoming bookings', count: 2 }, { key: 'completed', label: 'Completed bookings', count: 3 }, { key: 'cancelled', label: 'Cancelled bookings', count: 1 }],
  cells: [...Array((new Date(month + '-01T00:00:00Z').getUTCDay() + 6) % 7).fill(null), ...Array.from({ length: new Date(Number(month.slice(0,4)), Number(month.slice(5)), 0).getDate() }, (_, i) => ({ date: month + '-' + String(i + 1).padStart(2, '0'), number: i + 1, counts: i === 1 ? [{ key: 'upcoming', label: 'Upcoming', count: 2 }, { key: 'cancelled', label: 'Cancelled', count: 1 }] : i === 14 ? [{ key: 'completed', label: 'Completed', count: 3 }] : [] }))],
  totals: { upcoming: 2, completed: 3, cancelled: 1 },
  today: '2026-11-10',
};
  const weeks = [];
  for (let i = 0; i < payload.cells.length; i += 7) weeks.push(payload.cells.slice(i, i + 7));
  const shift = (n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);
  const navigation = { title: new Date(month + '-01T00:00:00Z').toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' }), previous_month: shift(-1), next_month: shift(1), today_month: '2026-11', default_day: month === '2026-11' ? '2026-11-10' : month + '-01' };
  for (const cell of payload.cells) {
    if (!cell) continue;
    cell.label = cell.date.split('-').reverse().join('/') + ': ' + (cell.counts.map((x: { key: string; label: string; count: number }) => x.key === 'upcoming' ? x.count + (x.count === 1 ? ' upcoming booking' : ' upcoming bookings') : x.count + ' ' + x.label.toLowerCase()).join(', ') || 'no bookings');
    cell.outside_range = false;
  }
  return { ...payload, weeks, navigation };
};
const DAY = (date: string, rows: unknown[] = [ROW(), ROW({ id: 47063, code: '50047063', from: '01:00 pm', to: '03:00 pm', status: 'cancelled', status_label: 'Cancelled', cancelled_by: 'guest' })], extra: Record<string, unknown> = {}) => ({
  date,
  rows,
  total: rows.length, shown: rows.length,
  status_tabs: [{key:'', label:'All bookings', count:rows.length}, ...['upcoming','completed','cancelled'].map(key => ({
    key, label:key.charAt(0).toUpperCase() + key.slice(1) + ' bookings', count:rows.filter(row => (row as {status:string}).status === key).length,
  }))],
  status_counts: ['upcoming', 'completed', 'cancelled'].map(key => ({ key, label: key[0]!.toUpperCase() + key.slice(1), count: rows.filter(row => (row as { status: string }).status === key).length })),
  truncated: false,
  identity_revealed: true,
  notice: null,
  ...extra,
});

type Answer = { status?: number; body: unknown };
type Handler = (method: string, path: string) => Answer | undefined;
let calls: { method: string; path: string }[];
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
      calls.push({ method, path });
      let answer = handler(method, path);
      if (!answer) {
        if (path === '/auth/me') answer = ok(session.user);
        else if (path.startsWith('/bookings/calendar/month?')) answer = ok(MONTH(url.searchParams.get('month') ?? '2026-11'));
        else if (path.startsWith('/bookings/calendar/day?')) answer = ok(DAY(url.searchParams.get('date') ?? '2026-11-10'));
        else if (path === '/identity-access') answer = ok({ status: 'open', revealed: true, expires_in_seconds: 1800, reveal_minutes: 30 });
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

function mount(path: string, permissions: Permission[] = ['bookings.view', 'customers.view', 'spaces.view']) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter([{ path: '/bookings/calendar', element: <BookingCalendarPage /> }], { initialEntries: [path] });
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

describe('Booking calendar', () => {
  it('the month grid: a cell per day with its counts, today marked, the chosen day pressed; the tabs carry the selected day totals', async () => {
    mount('/bookings/calendar?month=2026-11');
    const grid = await screen.findByRole('grid', { name: 'November 2026' });
    expect(within(grid).getAllByRole('gridcell')).toHaveLength(30);
    /* the grid is drawn before the counts arrive, so the labels are awaited */
    const second = await within(grid).findByRole('gridcell', { name: '02/11/2026: 2 upcoming bookings, 1 cancelled' });
    expect(second).toBeInTheDocument();
    expect(within(grid).getByRole('gridcell', { name: '15/11/2026: 3 completed' })).toBeInTheDocument();
    expect(within(grid).getByRole('gridcell', { name: '03/11/2026: no bookings' })).toBeInTheDocument();
    /* today (from the server) is the chosen day when nothing is in the address */
    expect(within(grid).getByRole('gridcell', { name: /^10\/11\/2026/ })).toHaveAttribute('aria-selected', 'true');
    expect(second).toHaveAttribute('aria-selected', 'false');
    expect(await within(screen.getByRole('radio', { name: /^All/ })).findByText('2')).toBeInTheDocument();
    expect(within(screen.getByRole('radio', { name: /Completed/ })).getByText('0')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/bookings/calendar/month?month=2026-11')).toBe(true);
    expect(calls.some((c) => c.path === '/bookings/calendar/day?date=2026-11-10')).toBe(true);
  });

  it('the day panel: bookings in visit order with the booking, space, guest and host linked; who cancelled; a link to the list for that day', async () => {
    mount('/bookings/calendar?month=2026-11&day=2026-11-02');
    const list = await screen.findByRole('list', { name: 'Bookings on 02/11/2026' });
    const rows = await within(list).findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('9:00 AM')).toBeInTheDocument();
    expect(within(rows[0]!).getByText(/to 11:00 AM AEDT/)).toBeInTheDocument();
    expect(within(rows[0]!).getByRole('link', { name: '#50047062' })).toHaveAttribute('href', '/bookings/47062');
    expect(within(rows[0]!).getByRole('link', { name: 'Big Yard' })).toHaveAttribute('href', '/spaces/565');
    expect(within(rows[0]!).getByRole('link', { name: 'Donna Evans' })).toHaveAttribute('href', '/customers/700');
    expect(within(rows[0]!).getByRole('link', { name: "Sarah O'Brien" })).toHaveAttribute('href', '/customers/501');
    expect(within(rows[0]!).getByText(/2 dogs/)).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Cancelled')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('by the guest')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '02/11/2026' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View day in list' })).toHaveAttribute('href', '/bookings?date_from=2026-11-02&date_to=2026-11-02');
    expect(screen.getByRole('gridcell', { name: /^02\/11\/2026/ })).toHaveAttribute('aria-selected', 'true');
    expect(document.body.textContent).not.toContain('***');
  });

  it('clicking a day asks for that day and writes it to the address; the status tab and state reach both reads', async () => {
    const router = mount('/bookings/calendar?month=2026-11');
    await screen.findByRole('grid', { name: 'November 2026' });
    await userEvent.click(screen.getByRole('gridcell', { name: /^15\/11\/2026/ }));
    await waitFor(() => expect(calls.some((c) => c.path === '/bookings/calendar/day?date=2026-11-15')).toBe(true));
    expect(router.state.location.search).toContain('day=2026-11-15');

    await userEvent.click(screen.getByRole('radio', { name: /Cancelled/ }));
    await waitFor(() => expect(calls.some((c) => c.path === '/bookings/calendar/month?month=2026-11&status=cancelled')).toBe(true));
    await waitFor(() => expect(calls.some((c) => c.path === '/bookings/calendar/day?date=2026-11-15&status=cancelled')).toBe(true));

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'State' }), 'WA');
    await waitFor(() => expect(calls.some((c) => c.path === '/bookings/calendar/month?month=2026-11&status=cancelled&state=WA')).toBe(true));
    expect(router.state.location.search).toContain('state=WA');
    expect(screen.getByRole('link', { name: 'View day in list' })).toHaveAttribute('href', '/bookings?date_from=2026-11-15&date_to=2026-11-15&status=cancelled&state=WA');
  });

  it('month navigation: next and previous months (across the year end), and Today jumps back', async () => {
    mount('/bookings/calendar?month=2026-12&day=2026-12-02');
    await screen.findByRole('grid', { name: 'December 2026' });
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(await screen.findByRole('grid', { name: 'January 2027' })).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === '/bookings/calendar/month?month=2027-01')).toBe(true));
    /* a day from another month is not carried over: the 1st is shown */
    await waitFor(() => expect(calls.some((c) => c.path === '/bookings/calendar/day?date=2027-01-01')).toBe(true));
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(await screen.findByRole('grid', { name: 'November 2026' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Today' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Today' }));
    expect(await screen.findByRole('grid', { name: 'November 2026' })).toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: /^10\/11\/2026/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('hidden details: a masked guest shows the first name with a note, nothing masked is printed, and the code bar offers real details here too (owner, 4 Dec 2026)', async () => {
    handler = (_m, path) => {
      if (path === '/identity-access') return ok({ status: 'closed', revealed: false, expires_in_seconds: 0, reveal_minutes: 30 });
      if (path.startsWith('/bookings/calendar/day?')) return ok(DAY('2026-11-02', [ROW({ guest: { id: 700, name: 'Donna', email: 'do***@e****.com', identity: 'masked' }, host: { id: 501, name: 'Sarah', email: null, identity: 'masked' } })], { identity_revealed: false }));
      return undefined;
    };
    mount('/bookings/calendar?month=2026-11&day=2026-11-02');
    const list = await screen.findByRole('list', { name: 'Bookings on 02/11/2026' });
    expect(await within(list).findByRole('link', { name: 'Donna' })).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: 'Sarah' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('***');
    /* Owner, 4 Dec 2026: after the code the day's list shows real details too, so the bar that offers it is here. */
    expect(await screen.findByRole('button', { name: 'Show real details' })).toBeInTheDocument();
  });

  it('an empty day says so; a cut-off day points to the list; a failed month offers Try again', async () => {
    handler = (_m, path) => {
      if (path === '/bookings/calendar/day?date=2026-11-03') return ok(DAY('2026-11-03', []));
      if (path === '/bookings/calendar/day?date=2026-11-02') return ok(DAY('2026-11-02', [ROW()], { total: 600, shown: 500, truncated: true }));
      return undefined;
    };
    mount('/bookings/calendar?month=2026-11&day=2026-11-03');
    expect(await screen.findByText('No bookings on this day.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('gridcell', { name: /^02\/11\/2026/ }));
    expect(await screen.findByText(/Only the first 500 are shown here/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the list for this day' })).toHaveAttribute('href', '/bookings?date_from=2026-11-02&date_to=2026-11-02');

    handler = (_m, path) => (path.startsWith('/bookings/calendar/month?') ? { status: 503, body: { success: '0', message: 'This search took too long.', type: 'too_slow', data: null } } : undefined);
    /* One page per document: the first calendar is taken down before the second opens. */
    cleanup();
    mount('/bookings/calendar?month=2026-10');
    expect(await screen.findAllByText(/The month could not be loaded/)).not.toHaveLength(0);
    expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0);
  });
});
