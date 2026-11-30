import { http } from '@/lib/http';
import type { Cents } from '@/types';

export type Period = 'this_month' | 'last_month' | 'last_30_days' | 'this_year' | 'custom';

export interface MoneyFigures {
  bookings: number;
  commission_cents: Cents;
  sales_cents: Cents;
}

export interface ChartRow { label: string; count: number; percent: number }

export interface DashboardSummary {
  top_spaces?: (ChartRow & { id: number })[] | null;
  booking_outcomes?: { total: number; rows: (ChartRow & { key: string })[] } | null;
  filters: { period: Period; from: string; to: string; state: string | null };
  compared_with: { from: string; to: string };
  today: string;
  generated_at: string;
  cached: boolean;
  tiles: {
    customers: { total: number; verified: number; unverified: number; joined_in_period: number } | null;
    dogs: { total: number; active: number; suspended: number; inactive: number; vaccination_due: number } | null;
    spaces: { total: number; live: number; not_live: number; drafts: number } | null;
    bookings: { upcoming: number; past_date_confirmed: number; completed_in_period: number; cancelled_in_period: number } | null;
    money: { current: MoneyFigures; previous: MoneyFigures | null; comparison?: { commission: number | null; sales: number | null } | null } | null;
  };
  errors: Partial<Record<'customers' | 'dogs' | 'spaces' | 'bookings' | 'money' | 'money_previous' | 'top_spaces', string>>;
}

export interface IncomeYear {
  booking_trend?: ChartRow[];
  year: number;
  state: string | null;
  years: { first: number | null; last: number | null };
  months: { month: number; bookings: number; commission_cents: Cents; sales_cents: Cents }[];
  totals: MoneyFigures;
  generated_at: string;
  cached: boolean;
}

export interface SummaryQuery {
  period: Period;
  from?: string;
  to?: string;
  state?: string;
  refresh?: '1';
}

export const dashboardApi = {
  summary: (q: SummaryQuery, signal?: AbortSignal) => http.get<DashboardSummary>('/dashboard', { params: { ...q }, signal }),
  income: (q: { year?: number; state?: string; refresh?: '1' }, signal?: AbortSignal) =>
    http.get<IncomeYear>('/dashboard/income', { params: { ...q }, signal }),
};

export const STATE_OPTIONS = [
  { value: 'NSW', label: 'New South Wales' },
  { value: 'VIC', label: 'Victoria' },
  { value: 'QLD', label: 'Queensland' },
  { value: 'WA', label: 'Western Australia' },
  { value: 'SA', label: 'South Australia' },
  { value: 'TAS', label: 'Tasmania' },
  { value: 'ACT', label: 'Australian Capital Territory' },
  { value: 'NT', label: 'Northern Territory' },
] as const;

export const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'this_year', label: 'This year' },
  { value: 'custom', label: 'Custom dates' },
];
