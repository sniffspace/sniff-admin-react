import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import DashboardPage from '@/modules/dashboard/DashboardPage';
import DashboardReports from '@/modules/dashboard/DashboardReports';
import type { DashboardSummary } from '@/modules/dashboard/api';

/* Recharts measures its box; jsdom has none. */
beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const SUMMARY: DashboardSummary = {
  overview: { users_change: 1, bookings_change: 2, suspension_due: 4, missing_bank_hosts: null,
    bank: null, flow: null, recent_bookings: null },
  filter_options: {"periods": [{"value": "this_month", "label": "This month"}, {"value": "last_month", "label": "Last month"}, {"value": "last_30_days", "label": "Last 30 days"}, {"value": "this_year", "label": "This year"}, {"value": "custom", "label": "Custom dates"}], "states": [{"value": "NSW", "label": "New South Wales"}, {"value": "VIC", "label": "Victoria"}]},
  filters: { period: 'this_month', from: '2026-10-01', to: '2026-10-09', state: null },
  compared_with: { from: '2026-09-01', to: '2026-09-09' },
  today: '2026-10-09',
  generated_at: new Date().toISOString(),
  cached: false,
  booking_outcomes: { total: 400, rows: [
    { key: 'upcoming', label: 'Upcoming', count: 35, percent: 8.8 },
    { key: 'completed', label: 'Completed', count: 332, percent: 83 },
    { key: 'cancelled', label: 'Cancelled', count: 33, percent: 8.3 },
  ] },
  top_spaces: [{ id: 1, label: 'River Park', count: 46, percent: 100 }, { id: 2, label: 'West Field', count: 23, percent: 50 }],
  tiles: {
    customers: { total: 19668, verified: 19338, unverified: 330, joined_in_period: 75 },
    dogs: { total: 19917, active: 6242, suspended: 13655, inactive: 20, vaccination_due: 511 },
    spaces: { total: 146, live: 76, not_live: 70, drafts: 25 },
    bookings: { upcoming: 712, past_date_confirmed: 9, completed_in_period: 332, cancelled_in_period: 33 },
    money: {
      current: { bookings: 332, commission_cents: 167600, sales_cents: 838600 },
      comparison: { commission: 10, sales: 0 },
      previous: { bookings: 300, commission_cents: 152364, sales_cents: 838600 },
    },
  },
  errors: {},
};
const INCOME = {
  scope_label: '2026',
  chart_months: [{ label: 'Mar', month: 3, bookings: 4, commission_cents: 2000, sales_cents: 10000, average_cents: 2500, commission_share: 20 }],
  year_options: [2026, 2025, 2024, 2023, 2022, 2021],
  year: 2026,
  state: null,
  years: { first: 2021, last: 2026 },
  months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, bookings: i === 2 ? 4 : 0, commission_cents: i === 2 ? 2000 : 0, sales_cents: i === 2 ? 10000 : 0 })),
  booking_trend: Array.from({ length: 12 }, (_, i) => ({ label: new Date(Date.UTC(2026, i, 1)).toLocaleString('en-AU', { month: 'short', timeZone: 'UTC' }), count: i === 2 ? 4 : 0, percent: i === 2 ? 100 : 0 })),
  totals: { bookings: 4, commission_cents: 2000, sales_cents: 10000 },
  generated_at: new Date().toISOString(),
  cached: false,
};

let calls: string[];
let summaryAnswer: () => DashboardSummary;
beforeEach(() => {
  calls = [];
  summaryAnswer = () => SUMMARY;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '');
      calls.push(path + url.search);
      const state = url.searchParams.get('state');
      const summary = summaryAnswer() as typeof SUMMARY;
      const data =
        path === '/dashboard/options' ? SUMMARY.filter_options : path === '/dashboard/income' ? INCOME : path === '/dashboard' ? { ...summary, filters: { ...summary.filters, state } } : {};
      return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  act(() => session.clear());
});

/**
 * Renders the live dashboard or the standalone historical reports against the same fixture.
 *
 * @param url - The initial address for the dashboard.
 * @param reports - Whether to exercise the detached report components.
 * @returns A rendered screen and its test controls.
 */
function mount(url = '/', reports = false) {
  session.set('tok', { id: 1, name: 'Admin Owner', email: 'o@x', role: { id: 1, name: 'Administrator' }, permissions: ['dashboard.view'], avatar: 'AO' });
  const element = reports ? <DashboardReports dashboard={summaryAnswer()} income={INCOME} changeYear={vi.fn()} /> : <DashboardPage />;
  const router = createMemoryRouter([{ path: '/', element }], { initialEntries: [url] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Dashboard', () => {
  it('shows every tile with Australian formatting, the period line and the comparison', async () => {
    mount('/', true);
    const money = await screen.findByRole('region', { name: 'Money' });
    expect(within(money).getByText('$1,676.00')).toBeInTheDocument();
    expect(within(money).getByText('$8,386.00')).toBeInTheDocument();
    expect(within(money).getByText(/\+10% vs before/)).toBeInTheDocument();
    expect(within(money).getByText((_, el) => el?.tagName === 'SPAN' && el.textContent?.trim() === '0% vs before')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Users' })).getByText('19,668')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Spaces' })).getByText('76')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Dogs' })).getByText('511')).toBeInTheDocument();
    expect(screen.getByText(/01\/10\/2026 – 09\/10\/2026/, { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(/compared with 01\/09\/2026 – 09\/09\/2026/)).toBeInTheDocument();
  });

  it('warns about bookings whose date has passed but are still upcoming', async () => {
    mount('/', true);
    const note = await screen.findByText(/still “upcoming” although the visit date has passed/);
    expect(note.closest('[role="status"]')).toHaveTextContent('9 bookings are');
  });

  it('shows period outcomes and ranked visits separately from annual visits and income', async () => {
    mount('/', true);
    const breakdown = await screen.findByRole('list', { name: 'Booking status breakdown' });
    expect(within(breakdown).getByText('83%')).toBeInTheDocument();
    const ranking = screen.getByRole('heading', { name: 'Most visited spaces' }).closest('section')!;
    expect(within(ranking).getAllByRole('listitem').map(row => row.textContent)).toEqual(['River Park46 visits', 'West Field23 visits']);
    expect(await screen.findByRole('img', { name: /Completed visits by month in 2026.*Mar 4/ })).toBeInTheDocument();
  });

  it('shows explicit empty states for a period without visits', async () => {
    summaryAnswer = () => ({ ...SUMMARY, top_spaces: [], booking_outcomes: { total: 0, rows: [] } });
    mount('/', true);
    expect(await screen.findByText('No completed visits in this period.')).toBeInTheDocument();
    expect(screen.getByText('No bookings in this period.')).toBeInTheDocument();
  });

  it('the filters come from the address bar and reach the server', async () => {
    mount('/?period=this_year&state=NSW&year=2025');
    await screen.findByRole('region', { name: 'Key figures' });
    expect(calls.find((c) => c.startsWith('/dashboard?'))).toBe('/dashboard?period=this_year&state=NSW&overview=1');
    expect(calls.find((c) => c.startsWith('/dashboard/income'))).toBe('/dashboard/income?year=2025&state=NSW&overview=1');
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    expect(screen.getByLabelText(/Period/)).toHaveValue('this_year');
    expect(screen.getByText(/Users, dogs and bank figures cover all states/)).toBeInTheDocument();
  });

  it('changing the period asks the server again', async () => {
    mount();
    await screen.findByRole('region', { name: 'Key figures' });
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.selectOptions(screen.getByLabelText(/Period/), 'last_month');
    await waitFor(() => expect(calls).toContain('/dashboard?period=last_month&overview=1'));
  });

  it('custom dates: nothing is requested until chosen; the range picker sends both days in order', async () => {
    mount('/?period=custom');
    expect(await screen.findByText('Choose a start and end date, then Apply.')).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith('/dashboard?'))).toBe(false);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const [y, m] = today.split('-').map(Number) as [number, number];
    const label = (d: number) => new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-AU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
    await userEvent.click(screen.getByRole('button', { name: 'Dates' }));
    await userEvent.click(screen.getByRole('button', { name: label(10) }));
    await userEvent.click(screen.getByRole('button', { name: label(1) }));
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    const mm = String(m).padStart(2, '0');
    await waitFor(() => expect(calls).toContain(`/dashboard?period=custom&from=${y}-${mm}-01&to=${y}-${mm}-10&overview=1`));
    // the clear button takes the dates away again: back to "choose", nothing new is asked for
    const asked = calls.length;
    await userEvent.click(screen.getByRole('button', { name: /^Clear Dates/ }));
    expect(await screen.findByText('Choose a start and end date, then Apply.')).toBeInTheDocument();
    expect(calls.slice(asked).some((c) => c.startsWith('/dashboard?'))).toBe(false);
  });

  it('a tile the server could not count shows its message; the others still show', async () => {
    summaryAnswer = () => ({ ...SUMMARY, tiles: { ...SUMMARY.tiles, dogs: null }, errors: { dogs: 'This number took too long to count. Try a shorter period.' } });
    mount('/', true);
    const dogs = await screen.findByRole('region', { name: 'Dogs' });
    expect(within(dogs).getByText(/took too long to count/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Users' })).getByText('19,668')).toBeInTheDocument();
  });

  it('the chart card shows the year totals and offers only years that have data (plus this year)', async () => {
    mount('/', true);
    expect(await screen.findByText('Income 2026')).toBeInTheDocument();
    expect(within(screen.getByRole('heading', { name: 'Income 2026' }).closest('section')!).getByText('$20.00')).toBeInTheDocument();
    const picker = screen.getByLabelText('Show these four charts for');
    const years = within(picker).getAllByRole('option').map((o) => o.textContent);
    expect(years).toEqual(['Selected period', '2026', '2025', '2024', '2023', '2022', '2021']);
    /* The one control stands over the four charts it changes, under a heading that says so - it is
       no longer tucked inside the Income card, where the other three changed with no visible reason. */
    expect(screen.getByRole('heading', { level: 2, name: 'Month by month' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Income 2026' }).closest('section')!.contains(picker)).toBe(false);
    expect(screen.getByText(/All four charts below show/)).toHaveTextContent('All four charts below show 2026.');
  });

  it('an address carrying a period or a year the server does not know is read as the default, not sent', async () => {
    mount('/?period=everything&year=1800');
    await screen.findByRole('region', { name: 'Key figures' });
    const sent = calls.filter((c) => c.startsWith('/dashboard'));
    expect(sent.some((c) => c.includes('everything') || c.includes('1800'))).toBe(false);
    expect(sent.some((c) => c.includes('period=this_month'))).toBe(true);
  });
});
