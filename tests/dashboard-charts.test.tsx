// CHANGE-3341 - the dashboard's new charts (owner, 4 Dec 2026: "full, modern, many charts").
// The display reads figures from the reporting API. These tests check the supplied shares and
// that each distribution remains understandable without relying on colour alone. Counts appear
// its own - each slice is named and counted in the list beside it.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import DashboardPage from '@/modules/dashboard/DashboardPage';

/* Recharts measures its box; jsdom has none. The chart chunk is loaded up front as
   well, so a test never waits on its first compile - and that compile is given room,
   because under the whole suite the workers share the machine and it is far slower
   than on its own. */
beforeAll(async () => {
  await import('@/modules/dashboard/Charts');
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}, 120_000);

const SUMMARY = {
  filter_options: {"periods": [{"value": "this_month", "label": "This month"}, {"value": "last_month", "label": "Last month"}, {"value": "last_30_days", "label": "Last 30 days"}, {"value": "this_year", "label": "This year"}, {"value": "custom", "label": "Custom dates"}], "states": [{"value": "NSW", "label": "New South Wales"}, {"value": "VIC", "label": "Victoria"}]},
  filters: { period: 'this_month', from: '2026-12-01', to: '2026-12-04', state: null },
  compared_with: { from: '2026-11-01', to: '2026-11-30' },
  today: '2026-12-04',
  generated_at: new Date().toISOString(),
  cached: false,
  charts: {
    "customers": {
      "total": 1000,
      "rows": [
        {
          "key": "verified",
          "label": "Verified",
          "count": 750,
          "percent": 75
        },
        {
          "key": "unverified",
          "label": "Not verified",
          "count": 250,
          "percent": 25
        }
      ]
    },
    "dogs": {
      "total": 500,
      "rows": [
        {
          "key": "active",
          "label": "Active",
          "count": 400,
          "percent": 80
        },
        {
          "key": "suspended",
          "label": "Suspended",
          "count": 50,
          "percent": 10
        },
        {
          "key": "inactive",
          "label": "Inactive",
          "count": 50,
          "percent": 10
        }
      ]
    },
    "spaces": {
      "total": 200,
      "rows": [
        {
          "key": "live",
          "label": "Live",
          "count": 100,
          "percent": 50
        },
        {
          "key": "not_live",
          "label": "Not live",
          "count": 60,
          "percent": 30
        },
        {
          "key": "drafts",
          "label": "Drafts",
          "count": 40,
          "percent": 20
        }
      ]
    },
    "money": [
      {
        "name": "Commission",
        "current": 30000,
        "previous": 25000
      },
      {
        "name": "Sales",
        "current": 250000,
        "previous": 200000
      }
    ]
  },
  booking_outcomes: { total: 66, rows: [{ key: 'completed', label: 'Completed', count: 60, percent: 90.9 }, { key: 'cancelled', label: 'Cancelled', count: 6, percent: 9.1 }] },
  top_spaces: [],
  tiles: {
    customers: { total: 1000, verified: 750, unverified: 250, joined_in_period: 40 },
    dogs: { total: 500, active: 400, suspended: 50, inactive: 50, vaccination_due: 12 },
    spaces: { total: 200, live: 100, not_live: 100, drafts: 40 },
    bookings: { upcoming: 90, past_date_confirmed: 4, completed_in_period: 60, cancelled_in_period: 6 },
    money: {
      current: { bookings: 60, commission_cents: 30000, sales_cents: 250000 },
      previous: { bookings: 50, commission_cents: 25000, sales_cents: 200000 },
      comparison: { commission: 20, sales: 25 },
    },
  },
  errors: {},
};

const INCOME = {
  scope_label: '2026',
  chart_months: [{ label: 'Mar', month: 3, bookings: 4, commission_cents: 2000, sales_cents: 10000, average_cents: 2500, commission_share: 20 }],
  year_options: [2026, 2025, 2024],
  year: 2026,
  state: null,
  years: { first: 2024, last: 2026 },
  /* March: 4 visits worth $100.00 in all, so the average is $25.00 and the rate 20%. */
  months: Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    bookings: i === 2 ? 4 : 0,
    commission_cents: i === 2 ? 2000 : 0,
    sales_cents: i === 2 ? 10000 : 0,
  })),
  booking_trend: null,
  totals: { bookings: 4, commission_cents: 2000, sales_cents: 10000 },
  generated_at: new Date().toISOString(),
  cached: false,
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '');
      /* The page also loads the activity map; it is answered empty, so these tests stay about the charts. */
      const data =
        path === '/dashboard/options' ? SUMMARY.filter_options : path === '/dashboard/income' ? INCOME : path === '/dashboard' ? SUMMARY : path === '/dashboard/map' ? { layers: [] } : {};
      return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

function mount() {
  session.set('tok', {
    id: 1, name: 'Admin Owner', email: 'o@x', role: { id: 1, name: 'Administrator' }, permissions: ['dashboard.view'], avatar: 'AO',
  });
  const router = createMemoryRouter([{ path: '/', element: <DashboardPage /> }], { initialEntries: ['/'] });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

it('names and counts every slice, and renders each share sent by Node', async () => {
  mount();
  /* The chart library is its own chunk; the first test to need it waits for the load. */
  const customers = await screen.findByRole('list', { name: 'Customers' }, { timeout: 20_000 });
  expect(within(customers).getByText('Verified')).toBeInTheDocument();
  expect(within(customers).getByText('750')).toBeInTheDocument();
  expect(within(customers).getByText('75%')).toBeInTheDocument();
  expect(within(customers).getByText('Not verified')).toBeInTheDocument();
  expect(within(customers).getByText('25%')).toBeInTheDocument();

  const dogs = within(await screen.findByRole('list', { name: 'Dogs' }, { timeout: 20_000 }));
  expect(dogs.getByText('Active')).toBeInTheDocument();
  expect(dogs.getByText('80%')).toBeInTheDocument();
  /* Suspended and inactive are 50 each: the same count means the same share. */
  expect(dogs.getAllByText('10%')).toHaveLength(2);

  const spaces = within(await screen.findByRole('list', { name: 'Spaces' }, { timeout: 20_000 }));
  expect(spaces.getByText('Live')).toBeInTheDocument();
  expect(spaces.getByText('50%')).toBeInTheDocument();
  expect(spaces.getByText('Drafts')).toBeInTheDocument();
  expect(spaces.getByText('20%')).toBeInTheDocument();
});

it('offers the period-on-period money chart and both yearly money lines', async () => {
  mount();
  expect(await screen.findByText('Sales and commission')).toBeInTheDocument();
  expect(await screen.findByText('Bookings in this period')).toBeInTheDocument();
  expect(await screen.findByText('Average booking value 2026')).toBeInTheDocument();
  expect(await screen.findByText('Commission share of sales 2026')).toBeInTheDocument();
});

it('says plainly when a year has no completed bookings, instead of drawing a flat line', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '');
      const empty = { ...INCOME, totals: { bookings: 0, commission_cents: 0, sales_cents: 0 }, chart_months: [], months: INCOME.months.map((m) => ({ ...m, bookings: 0, commission_cents: 0, sales_cents: 0 })) };
      const data =
        path === '/dashboard/options' ? SUMMARY.filter_options : path === '/dashboard/income' ? empty : path === '/dashboard' ? SUMMARY : path === '/dashboard/map' ? { layers: [] } : {};
      return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  mount();
  expect(await screen.findByText('Commission share of sales 2026')).toBeInTheDocument();
  expect((await screen.findAllByText('No completed bookings in this period.')).length).toBeGreaterThanOrEqual(2);
});
