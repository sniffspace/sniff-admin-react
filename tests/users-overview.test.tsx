import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { buildNav } from '@/data/nav';
import { moduleForPath } from '@/data/modules';
import { MODULE_ROUTES } from '@/modules';
import CustomersPage from '@/modules/customers/CustomersPage';
import type { Permission } from '@/types';

const user = {
  created_date: '2026-12-02T09:15:00.000Z', dog_count: 1,
  id: 37, firstname: 'Alice', lastname: 'J***', identity: 'masked', email: 'a***@example.org', mobile: '04***',
  account_type: 'both', account_label: 'Dog owner and host', sign_in: 'Apple', active: '1', verified: true, deleted: false,
  guest_bookings: 4, space_bookings: 42, guest_wallet_cents: 0, host_wallet_cents: 1250, dogs: [{ id: 11, name: 'Sandy' }],
  spaces: [{ id: 44, space_no: 345, name: 'West lawn', status: 'active', bookings: 42 }], user_status: 'verified',
};
const summary = { total: 3580, verified: 3500, unverified: 80, guest_wallet_cents: 12345, guest_wallet_users: 5, host_wallet_cents: 5500, host_wallet_users: 1, growth_this_month_pct: 2.5 };
const permissions: Permission[] = ['customers.view', 'customers.edit', 'bookings.view', 'dogs.view', 'spaces.view', 'finance.view'];

/**
 * Opens the real table with a synthetic session and records its read requests.
 * @param grants - Permissions held by the test administrator.
 * @param rows - Accounts returned by the server.
 * @returns The router and recorded requests.
 */
function openUsers(grants = permissions, rows = [user]) {
  session.set('fixture', { id: 1, name: 'Admin', email: 'admin@example.org', role: { id: 1, name: 'Admin' }, permissions: grants, avatar: 'A' });
  const requests: URL[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const request = new URL(url, 'http://localhost');
    requests.push(request);
    const page = Number(request.searchParams.get('page') ?? 1);
    const data = request.pathname.endsWith('/auth/me') ? session.user
      : request.pathname.endsWith('/time-conversions') ? { rows: [
        { kind: 'computer', code: 'IST', note: 'Your computer', time: '3:45:00 am', date: '2 Dec 2026' },
        { kind: 'utc', code: 'UTC', note: '', time: '10:15:00 pm', date: '1 Dec 2026' },
      ] }
      : request.pathname.endsWith('/upcoming') ? {
        page, total: 6, total_pages: 2, per_page: 5,
        rows: [{ id: 100 + page, booking_id: 'B' + page, space_name: 'West lawn', space_id: 44, start_local: '23/12/2026, 9:00 am', end_local: '10:00 am', time_zone: 'AEDT' }],
      } : request.pathname.endsWith('/dogs') ? { page, total: 3, per_page: 10, total_pages: 1, rows: [{ id: 13, dogid: 79, name: 'Rosie' }] }
      : { page: 1, total: summary.total, per_page: 25, total_pages: 144, summary, rows };
    return Response.json({ success: '1', type: 'ok', message: 'OK', data });
  }));
  const router = createMemoryRouter([{ path: '/customers', element: <CustomersPage /> }], { initialEntries: ['/customers'] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  return { requests, router };
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); session.clear(); });

it('uses the client labels while keeping the existing URLs and permission gates', () => {
  const nav = buildNav(() => true);
  expect(nav.find(x => x.group.toString() === 'Operations')?.items.slice(0, 4).map(i => i.label)).toEqual(['Bookings', 'Users', 'Spaces', 'Dogs']);
  expect(nav.find(x => x.group === 'Finance')?.items.map(i => i.label)).toEqual(['Transactions', 'Host payments', 'SS Bank']);
  expect(moduleForPath('/customers/37')?.label).toBe('Users');
  expect(MODULE_ROUTES.some(r => r.path === 'finance/ss-bank')).toBe(true);
  expect(buildNav(p => p === 'customers.view').flatMap(x => x.items.map(i => i.label))).toEqual(['Users']);
});

it('puts Dogs in Guest, preserves real zero balances, and draws no summary figures above the list', async () => {
  const { requests } = openUsers();
  expect(await screen.findByText('Alice J***')).toBeVisible();
  expect(requests.some(r => r.searchParams.get('overview') === '1')).toBe(true);
  /* The list starts straight under the breadcrumb: the total tiles were taken off (owner, 23 Dec 2026). */
  expect(screen.queryByLabelText('Matching users')).toBeNull();
  for (const label of ['Total users', 'Guest wallet credit', 'Host wallet credit']) expect(screen.queryByText(label)).toBeNull();
  expect(screen.queryByText('$123.45')).toBeNull();
  expect(screen.getByText('$0.00')).toBeVisible();
  expect(screen.getByText('Sandy').closest('a')).toHaveAttribute('href', '/dogs/11');
  expect(screen.getByText('Guest', { selector: 'th' })).toHaveAttribute('colspan', '3');
  expect(screen.getByText('Dogs', { selector: 'button' }).closest('th')).toHaveAttribute('data-group', 'Guest');
  expect(screen.getByText('Space bookings', { selector: 'button' }).closest('th')).toHaveAttribute('data-group', 'Host space');
});

it('fetches upcoming host visits only on demand and keeps navigation, local time and focus intact', async () => {
  const ui = userEvent.setup();
  const { requests } = openUsers();
  const visits = () => requests.filter(r => r.pathname.endsWith('/upcoming'));
  const trigger = await screen.findByRole('button', { name: /42 space bookings/i });
  expect(visits()).toHaveLength(0);
  await ui.hover(trigger);
  const dialog = await screen.findByRole('dialog', { name: /Upcoming bookings/i });
  expect(await within(dialog).findByRole('link', { name: /B1/ })).toHaveAttribute('href', '/bookings/101');
  fireEvent.scroll(document);
  expect(dialog).toBeInTheDocument();
  expect(dialog).toHaveTextContent('AEDT');
  expect(visits()[0]!.pathname).toMatch(/customers\/37\/upcoming$/);
  expect(visits()[0]!.searchParams.get('role')).toBe('host');
  expect(visits()[0]!.searchParams.get('space_id')).toBe('44');
  await ui.click(within(dialog).getByRole('button', { name: 'Next bookings' }));
  expect(await screen.findByRole('link', { name: /B2/ })).toBeVisible();
  expect(visits()[1]!.searchParams.get('page')).toBe('2');
  await ui.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(trigger).toHaveFocus();
  await ui.click(screen.getByRole('button', { name: /4 guest bookings/i }));
  await waitFor(() => expect(visits().at(-1)?.searchParams.get('role')).toBe('guest'));
  expect(visits().at(-1)?.searchParams.has('space_id')).toBe(false);
});

it('keeps colour for the status alone and only requests the full owner directory when more dogs are opened', async () => {
  const ui = userEvent.setup();
  const { requests } = openUsers(permissions, [{ ...user, dog_count: 27, dogs: [...user.dogs, { id: 12, name: 'Banjo' }] }]);
  await screen.findByText('Sandy');
  const cell = (column: string) => document.querySelector(`td[data-column="${column}"]`)!;
  expect(cell('user_status').querySelector('[data-badge]')).toHaveAttribute('data-badge', 'success');
  expect(cell('user_status')).toHaveTextContent('Verified');
  expect(cell('account_label').querySelector('[data-badge]')).toHaveAttribute('data-badge', 'neutral');
  expect(cell('account_label')).toHaveTextContent('Guest + Host');
  /* A sign-in method is plain words: "Google" in red read like a suspended account. */
  expect(cell('firstname').querySelector('[data-method], [data-badge], [data-colour]')).toBeNull();
  expect(requests.some(r => r.pathname.endsWith('/dogs'))).toBe(false);
  await ui.click(screen.getByRole('button', { name: /25 more dogs/i }));
  const dialog = screen.getByRole('dialog');
  expect(await within(dialog).findByRole('link', { name: /Rosie/ })).toHaveAttribute('href', '/dogs/13');
  expect(requests.find(r => r.pathname.endsWith('/dogs'))?.searchParams.get('owner_id')).toBe('37');
  await ui.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('reads a Sydney join clock once and labels each time conversion column', async () => {
  /* The card is off by default (owner, 22 Dec 2026); this is how it works when the build switches it on. */
  vi.stubEnv('VITE_TIME_CONVERSION', 'true');
  const ui = userEvent.setup();
  openUsers();
  await screen.findByText('Alice J***');
  const joined = document.querySelector('td[data-column="created_date"] time')!;
  expect(joined).toHaveAttribute('datetime', '2026-12-01T22:15:00.000Z');
  const anchor = joined.closest('button')!;
  await ui.click(anchor);
  const table = await screen.findByRole('table', { name: 'Time conversion' });
  expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Location', 'Time', 'Date']);
  expect(within(table).getByText('Your computer')).toBeVisible();
  expect(within(table).getByText('UTC')).toBeVisible();
  expect(anchor).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id);
  await ui.keyboard('{Escape}');
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(anchor).toHaveFocus();
});

it('reserves the date, tag and action columns during initial loading', async () => {
  openUsers();
  const skeleton = document.querySelector('tr[data-skeleton="row"]');
  expect(skeleton?.querySelector('td[data-column="dogs"]')).toHaveAttribute('data-group', 'Guest');
  expect(skeleton?.querySelector('td[data-placeholder="tools"]')).toBeTruthy();
  expect(skeleton?.querySelectorAll('td[data-column="created_date"] span')).toHaveLength(2);
  await screen.findByText('Alice J***');
  expect(document.querySelector('tr[data-skeleton="row"]')).toBeNull();
});

it('has the heading, actions and toolbar every other list has: only the search box and Filters above the table', async () => {
  const ui = userEvent.setup();
  openUsers([...permissions, 'customers.export']);
  await screen.findByText('Alice J***');
  const heading = screen.getByRole('heading', { level: 1, name: 'Users' });
  /* The top bar names the screen, so the list's own title is kept for screen readers and not drawn (owner, 22 Dec 2026). */
  expect(heading).toHaveClass('visually-hidden');
  const header = heading.closest('header')!;
  expect(within(header).queryByRole('button', { name: 'Export CSV' })).toBeNull();
  expect(within(header).getByRole('button', { name: 'New user' })).toBeVisible();
  const toggle = screen.getByRole('button', { name: 'Filters' });
  const bar = toggle.parentElement!;
  expect(within(bar).getByRole('searchbox', { name: 'Search users' })).toBeVisible();
  expect(within(bar).queryAllByRole('combobox')).toHaveLength(0);
  /* Export CSV sits on the toolbar row with the search and Filters; no other loose control joins them. */
  const names = within(bar).getAllByRole('button').map((button) => button.textContent?.trim());
  expect(names.filter((name) => name !== 'Columns')).toEqual(['Filters', 'Export CSV']);
  await ui.click(within(header).getByRole('button', { name: 'New user' }));
  expect(screen.getByRole('dialog', { name: 'New user' })).toBeVisible();
});

it('combines the filters on the server from inside the Filters panel and clears them together', async () => {
  const ui = userEvent.setup();
  const { router } = openUsers();
  await screen.findByText('Alice J***');
  await ui.click(screen.getByRole('button', { name: 'Filters' }));
  const panel = screen.getByRole('group', { name: 'Filters' });
  await ui.selectOptions(within(panel).getByRole('combobox', { name: 'User status' }), 'suspended');
  await ui.click(within(panel).getByRole('checkbox', { name: 'Guest + Host' }));
  await ui.selectOptions(within(panel).getByRole('combobox', { name: 'Space status' }), 'disabled');
  const params = new URLSearchParams(router.state.location.search);
  expect(Object.fromEntries(params)).toEqual({ user_status: 'suspended', account_type: 'both', space_status: 'disabled' });
  const filters = screen.getByRole('list', { name: 'Active filters' });
  expect(within(filters).getAllByRole('listitem')).toHaveLength(4); // one for each filter, and Clear all
  expect(filters).toHaveTextContent('Suspended');
  expect(filters).toHaveTextContent('Guest + Host');
  expect(filters).toHaveTextContent('Space disabled');
  await ui.click(within(filters).getByRole('button', { name: /Remove filter Space status/ }));
  expect(router.state.location.search).toContain('user_status=suspended');
  expect(router.state.location.search).not.toContain('space_status');
  await ui.click(within(filters).getByRole('button', { name: 'Clear all' }));
  await waitFor(() => expect(router.state.location.search).toBe(''));
});

it('offers the space filter only to a role that can read spaces', async () => {
  const ui = userEvent.setup();
  openUsers(['customers.view']);
  await screen.findByText('Alice J***');
  await ui.click(screen.getByRole('button', { name: 'Filters' }));
  expect(screen.getByRole('combobox', { name: 'User status' })).toBeVisible();
  expect(screen.queryByRole('combobox', { name: 'Space status' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'New user' })).toBeNull();
});

it('keeps View and Edit in the row menu only, with no eye or pencil icon beside it', async () => {
  openUsers();
  await screen.findByText('Alice J***');
  /* Owner, 23 Dec 2026: the two shortcut icons in each row were taken off; the three-dot menu holds both. */
  expect(screen.queryByRole('link', { name: /^View profile for/ })).toBeNull();
  expect(screen.queryByRole('link', { name: /^Edit user/ })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Actions for row 37' }));
  expect(await screen.findByRole('menuitem', { name: 'View user' })).toBeVisible();
  expect(screen.getByRole('menuitem', { name: 'Edit user' })).toBeVisible();
});

it('does not display personal links, booking previews or money without their permissions', async () => {
  openUsers(['customers.view']);
  await screen.findByText('Alice J***');
  expect(screen.queryByText('Guest wallet credit')).toBeNull();
  expect(screen.queryByText('Sandy')).toBeNull();
  expect(screen.queryByText('$12.50')).toBeNull();
  expect(screen.queryByRole('button', { name: /space bookings for/i })).toBeNull();
  expect(screen.queryByRole('link', { name: /Edit user/i })).toBeNull();
});
