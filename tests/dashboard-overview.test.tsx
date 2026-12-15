import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import * as downloads from '@/lib/http';
import { session } from '@/lib/session';
import DashboardPage from '@/modules/dashboard/DashboardPage';
import type { Permission } from '@/types';

const permissions: Permission[] = ['dashboard.view', 'bookings.view', 'finance.view', 'finance.export'];
const overview = {
  users_change: 2.4, bookings_change: -13, suspension_due: 18, missing_bank_hosts: 7,
  bank: { balance_cents: -155, credits_cents: 40033, refunds_cents: 3101, admin_credits_cents: 200 },
  flow: { bookings: 14, sales_cents: 65366, host_cents: 53219, commission_cents: 12147,
    processing_cents: 2100, stripe_cents: 213, paypal_cents: null, net_cents: null },
  recent_bookings: [{ id: 167, reference: '467B', space: 'Lake Cottage', state: 'NSW',
    amount_cents: 3333, via: 'Stripe', status: 'Confirmed' }],
};
const summary = {
  filter_options: {
    periods: [{ value: 'last_7_days', label: 'Last 7 days' }, { value: 'this_month', label: 'This month' },
      { value: 'this_quarter', label: 'This quarter' }, { value: 'this_year', label: 'This year' }],
    states: [{ value: 'NSW', label: 'New South Wales' }],
  },
  filters: { period: 'this_month', from: '2026-03-01', to: '2026-03-31', state: null },
  compared_with: { from: '2026-02-01', to: '2026-02-28' },
  today: '2026-03-31', generated_at: '2026-03-31T01:28:00.000Z', errors: {},
  tiles: {
    customers: { total: 20233, verified: 17037, unverified: 3196, joined_in_period: 23 },
    dogs: { added_in_period: 41, total: 9987, active: 4701, suspended: 4480, inactive: 806, vaccination_due: 211 },
    spaces: { added_in_period: 3, total: 123, live: 96, not_live: 27, drafts: 10 },
    bookings: { upcoming: 10, past_date_confirmed: 0, completed_in_period: 14, cancelled_in_period: 1 },
    money: { current: { bookings: 14, sales_cents: 65366, commission_cents: 12147 }, previous: null },
  },
  overview,
};
const income = {
  year: 2026, bucket: 'month', scope_label: '01/03/2026 – 31/03/2026', year_options: [2026, 2025],
  chart_months: [{ month: 3, label: 'Mar', bookings: 14, sales_cents: 65366,
    commission_cents: 12147, processing_cents: 2100, average_cents: null, commission_share: null }],
  totals: { bookings: 17, sales_cents: 79655, commission_cents: 15110, processing_cents: 2550 },
};

beforeAll(async () => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  await import('@/modules/dashboard/IncomeChart');
}, 120_000);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  act(() => session.clear());
});

/**
 * Exercises the page against isolated dashboard and session responses.
 *
 * @param rights - The permissions of the signed-in admin.
 * @param data - The server summary, including partial or empty results.
 * @param path - Initial dashboard URL.
 * @returns Every request path, including filters sent to Node.
 */
function mount(rights = permissions, data: unknown = summary, path = '/') {
  const admin = { id: 1, name: 'Admin', email: 'example@invalid.test',
    role: { id: 1, name: 'Administrator' }, permissions: rights, avatar: 'A' };
  const requests: string[] = [];
  session.set('dashboard-fixture', admin);
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    const endpoint = url.pathname.replace(/^\/api/, '');
    requests.push(endpoint + url.search);
    const answer = endpoint === '/dashboard/income' ? income :
      endpoint === '/dashboard' ? (typeof data === 'function' ? await data(url) : data) : admin;
    return new Response(JSON.stringify({ success: '1', message: 'OK', type: 'ok', data: answer }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }));
  const router = createMemoryRouter([{ path: '/', element: <DashboardPage /> }], { initialEntries: [path] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <AuthProvider>
      <header><span>Dashboard</span><div id="dashboard-subtitle" /><div id="dashboard-toolbar" /></header>
      <RouterProvider router={router} />
    </AuthProvider>
  </QueryClientProvider>);
  return requests;
}

describe('Dashboard overview', () => {
  it('reserves five metrics, the monthly chart, finance and lower sections during the initial request', async () => {
    mount(permissions, () => new Promise(() => {}));
    const status = (await screen.findByText('Loading the dashboard…')).closest('[role="status"]')!;
    expect(status.querySelectorAll('[data-skeleton="metric"]')).toHaveLength(5);
    expect(status.querySelector('[data-skeleton="chart"]')).not.toBeNull();
    expect(status.querySelectorAll('[data-skeleton="records"]')).toHaveLength(3);
    expect(status.textContent).not.toMatch(/\d/);
  });
  it('renders the API counts, separate suspension figure and the income of the chosen period without estimating fees', async () => {
    const requests = mount();
    const metrics = await screen.findByRole('region', { name: 'Key figures' });
    for (const label of ['Total users', 'Verified', 'Registered dogs', 'Active spaces', 'Bookings (Mar)']) {
      expect(within(metrics).getByText(label)).toBeVisible();
    }
    for (const text of ['20,233', '17,037', '18 suspension due', '27 inactive · 123 total', '14']) {
      expect(within(metrics).getByText(text)).toBeVisible();
    }
    expect(metrics).toHaveTextContent('2.4% vs Feb');
    expect(metrics).toHaveTextContent('13% vs Feb');
    for (const added of ['23 joined in Mar', '41 added in Mar', '3 added in Mar']) expect(within(metrics).getByText(added)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Detailed reports/ })).toBeNull();
    const chart = await screen.findByRole('region', { name: 'Income' });
    expect(chart).toHaveTextContent('01/03/2026 – 31/03/2026');
    expect(chart).toHaveTextContent('$796.55');
    expect(chart).toHaveTextContent('$151.10');
    expect(chart).toHaveTextContent('$25.50');
    expect(await within(chart).findByRole('img', { name: /Mar.*\$653\.66.*\$121\.47.*\$21\.00.*14/ })).toBeInTheDocument();
    const flow = screen.getByRole('region', { name: /Revenue flow/ });
    expect(flow).toHaveTextContent('−$532.19');
    expect(flow).toHaveTextContent('$121.47');
    expect(flow).toHaveTextContent('+$21.00');
    expect(flow).toHaveTextContent('−$2.13');
    expect(flow).toHaveTextContent('Unavailable');
    expect(screen.getByRole('link', { name: /SS Bank/ })).toHaveAttribute('href', '/finance/ss-bank');
    expect(screen.getByText('-$1.55')).toBeVisible();
    expect(screen.getByText(/7 hosts missing bank details/)).toBeVisible();
    const table = screen.getByRole('table', { name: 'Recent bookings' });
    expect(within(table).getByRole('link', { name: '#467B' })).toHaveAttribute('href', '/bookings/167');
    expect(table).toHaveTextContent('Lake Cottage NSW');
    expect(table).toHaveTextContent('$33.33');
    expect(requests.filter(path => path.startsWith('/dashboard'))).toEqual([
      '/dashboard?period=this_month&overview=1', '/dashboard/income?period=this_month&overview=1',
    ]);
  });

  it('sends shortcuts, state and refresh to Node and avoids requests for the retired reports', async () => {
    const requests = mount();
    const bar = within(screen.getByRole('banner'));
    const week = await bar.findByRole('button', { name: /Last 7 days/ });
    for (const choice of within(bar.getByRole('group', { name: 'Quick dates' })).getAllByRole('button')) {
      expect(choice.getAttribute('aria-label')).toContain(choice.textContent);
    }
    await userEvent.click(week);
    await waitFor(() => expect(requests).toContain('/dashboard?period=last_7_days&overview=1'));
    await userEvent.click(await bar.findByRole('button', { name: /This quarter/ }));
    await waitFor(() => expect(requests).toContain('/dashboard?period=this_quarter&overview=1'));
    await userEvent.click(bar.getByRole('button', { name: /Filters/ }));
    await userEvent.selectOptions(await screen.findByLabelText('State'), 'NSW');
    await waitFor(() => expect(requests).toContain('/dashboard?period=this_quarter&state=NSW&overview=1'));
    await userEvent.click(await screen.findByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(requests).toContain('/dashboard?period=this_quarter&state=NSW&refresh=1&overview=1'));
    /* The income card asks for exactly what the filter says, every time it changes. */
    for (const filter of ['period=last_7_days', 'period=this_quarter', 'period=this_quarter&state=NSW', 'period=this_quarter&state=NSW&refresh=1']) {
      expect(requests).toContain(`/dashboard/income?${filter}&overview=1`);
    }
    expect(screen.queryByRole('heading', { name: 'Month by month' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Detailed reports/ })).toBeNull();
    expect(screen.queryByText('Space locations')).toBeNull();
    expect(requests.some(request => request.includes('/dashboard/map'))).toBe(false);
  });

  it('asks for the income of chosen custom dates, and for none until both dates are there', async () => {
    const requests = mount(permissions, summary, '/?period=custom');
    await screen.findByText('Choose a start and end date, then Apply.');
    expect(requests.some(request => request.startsWith('/dashboard/income'))).toBe(false);
    cleanup();
    const dated = mount(permissions, summary, '/?period=custom&from=2026-02-03&to=2026-02-09');
    await waitFor(() => expect(dated).toContain('/dashboard/income?period=custom&from=2026-02-03&to=2026-02-09&overview=1'));
  });

  it('omits restricted details and export controls even if a previous response included them', async () => {
    mount(['dashboard.view']);
    await screen.findByText('Total users');
    expect(screen.queryByText(/SS Bank/)).toBeNull();
    expect(screen.queryByText(/Revenue flow/)).toBeNull();
    expect(screen.queryByText(/missing bank details/)).toBeNull();
    expect(screen.queryByText(/Lake Cottage/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Export/ })).toBeNull();
  });

  it('ignores a late response after switching from the week to the quarter and keeps national figures labelled', async () => {
    let finishWeek!: (response: typeof summary) => void;
    const week = new Promise<typeof summary>(resolve => { finishWeek = resolve; });
    const requests = mount(permissions, (url: URL) => {
      const period = url.searchParams.get('period');
      if (period === 'last_7_days') return week;
      return {
        ...summary, filters: { ...summary.filters, state: 'NSW', period, from: period === 'this_quarter' ? '2026-01-01' : '2026-03-01' },
        tiles: { ...summary.tiles, money: { ...summary.tiles.money, current: {
          ...summary.tiles.money.current, bookings: period === 'this_quarter' ? 108 : 14,
        } } },
      };
    }, '/?state=NSW');
    await userEvent.click(await screen.findByRole('button', { name: /Last 7 days/ }));
    await waitFor(() => expect(requests).toContain('/dashboard?period=last_7_days&state=NSW&overview=1'));
    await userEvent.click(await screen.findByRole('button', { name: /This quarter/ }));
    await screen.findByText('Bookings (Q1)');
    finishWeek(summary);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Key figures' })).toHaveTextContent('108'));
    expect(screen.getByText(/Users, dogs and bank figures cover all states/)).toBeVisible();
    expect(screen.getByRole('button', { name: /This quarter/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Bookings (Mar)')).toBeNull();
  });

  it('exports the selected summary as safe CSV without individual booking or identity data', async () => {
    const save = vi.spyOn(downloads, 'saveFile').mockImplementation(() => {});
    mount();
    await screen.findByText('Total users');
    await userEvent.click(screen.getByRole('button', { name: /Export/ }));
    expect(save).toHaveBeenCalledOnce();
    const [blob, filename] = save.mock.calls[0]!;
    expect(filename).toMatch(/2026-03-01.*2026-03-31.*\.csv$/);
    const csv = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob);
    });
    expect(csv).toContain('20233');
    expect(csv).toContain('653.66');
    expect(csv).not.toMatch(/467B|Lake Cottage|@invalid/);
  });

  it('keeps an empty list and a failed card distinct, including genuine zeroes', async () => {
    mount(permissions, { ...summary, overview: { ...overview, recent_bookings: [], bank: null,
      flow: { ...overview.flow, stripe_cents: 0, net_cents: 0, paypal_cents: 0 } },
    errors: { bank: 'The balance is temporarily unavailable.' } });
    expect(await screen.findByText('No recent bookings in this period.')).toBeVisible();
    expect(screen.getByText('The balance is temporarily unavailable.')).toBeVisible();
    const flow = screen.getByRole('region', { name: /Revenue flow/ });
    expect(within(flow).getAllByText('$0.00')).toHaveLength(3);
    expect(flow).not.toHaveTextContent('Unavailable');
  });
});
