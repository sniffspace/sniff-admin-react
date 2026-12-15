import { http } from '@/lib/http';
import type { Cents, ServerPagination } from '@/types';

export type Period = 'last_7_days' | 'this_month' | 'last_month' | 'last_30_days' | 'this_quarter' | 'this_year' | 'custom';

export interface MoneyFigures {
  bookings: number;
  commission_cents: Cents;
  sales_cents: Cents;
  processing_cents?: Cents;
}

export interface DashboardOverview {
  users_change: number | null;
  bookings_change: number | null;
  suspension_due: number | null;
  missing_bank_hosts: number | null;
  bank: {
    balance_cents: Cents;
    credits_cents: Cents;
    refunds_cents: Cents;
    admin_credits_cents: Cents;
  } | null;
  flow: (MoneyFigures & {
    host_cents: Cents;
    processing_cents: Cents;
    stripe_cents: Cents | null;
    paypal_cents: Cents | null;
    net_cents: Cents | null;
  }) | null;
  recent_bookings: {
    id: number;
    reference: string;
    space: string;
    state: string;
    amount_cents: Cents;
    via: string;
    status: string;
  }[] | null;
}

export interface ChartRow { label: string; count: number; percent: number }

export interface MetricGroup { total: number; rows: (ChartRow & { key: string })[] }
export interface FilterOptions { periods: { value: Period; label: string }[]; states: { value: string; label: string }[] }
export interface MonthlyIncome extends MoneyFigures { label: string; month: number }
export interface MonthPoint extends MonthlyIncome { average_cents: number | null; commission_share: number | null }
export type MapLayer = 'spaces';
export interface MapPoint { id: string; label: string; suburb: string; state: string; postcode: string; latitude: number; longitude: number; count: number; spaces: number }
export interface MapBounds { north: number; south: number; east: number; west: number }
export interface PlacePin { id: string; label: string; count: number; latitude: number; longitude: number }
export interface MapRegion { id: string; code: string; label: string; points: PlacePin[]; latitude: number; longitude: number; count: number; locations: number; bounds: MapBounds }
export interface LocationLayer {
  key: MapLayer; label: string; total: number; missing: number; mapped: number; location_count: number;
  scope_label: string; area_label: string; points: MapPoint[]; bounds: MapBounds | null; regions: MapRegion[];
  top_locations: { id: string; label: string; count: number }[];
}
export interface ActivityMap { layers: LocationLayer[] }
export interface VenuePin {
  id: number; label: string; locality: string; latitude: number; longitude: number; count: number; summary: string; accessible_label: string;
}
export interface MapRecord {
  id: number; title: string; detail: string; pin_id: number | null; locality: string; venue: string | null;
  address: string | null; address_label: string; pin_note: string | null; href: string; action: string;
}
export interface RecordMap {
  layers: { key: MapLayer; label: string }[]; layer?: MapLayer; scope?: string; coverage?: string; missing_label?: string;
  pins: VenuePin[]; bounds?: MapBounds | null; selected?: VenuePin | null; rows: MapRecord[]; missing?: number;
  empty_message?: string;
  preview_rows?: MapRecord[]; identity_revealed?: boolean; total?: number; pagination?: ServerPagination;
}
export interface MapRequest extends Pick<SummaryQuery, 'state' | 'refresh'> {
  pin?: number; unlocated?: '1'; search?: string; page: number; per_page: number;
}
export interface DashboardSummary {
  overview?: DashboardOverview;
  filter_options?: FilterOptions;
  charts?: { customers: MetricGroup | null; dogs: MetricGroup | null; spaces: MetricGroup | null; money: { name: string; current: number; previous: number }[] | null } | null;
  top_spaces?: (ChartRow & { id: number })[] | null;
  booking_outcomes?: { total: number; rows: (ChartRow & { key: string })[] } | null;
  filters: { period: Period; from: string; to: string; state: string | null };
  compared_with: { from: string; to: string };
  today: string;
  generated_at: string;
  cached: boolean;
  tiles: {
    customers: { total: number; verified: number; unverified: number; joined_in_period: number } | null;
    dogs: { total: number; active: number; suspended: number; inactive: number; vaccination_due: number; added_in_period?: number } | null;
    spaces: { total: number; live: number; not_live: number; drafts: number; added_in_period?: number } | null;
    bookings: { upcoming: number; past_date_confirmed: number; completed_in_period: number; cancelled_in_period: number } | null;
    money: { current: MoneyFigures; previous: MoneyFigures | null; comparison?: { commission: number | null; sales: number | null } | null } | null;
  };
  errors: Partial<Record<'customers' | 'dogs' | 'spaces' | 'bookings' | 'money' | 'money_previous' | 'top_spaces' |
    'bank' | 'recent_bookings' | 'missing_bank_hosts', string>>;
}

export interface DashboardIncome {
  filter_options?: FilterOptions;
  scope_label?: string;
  /** What one step of the chart stands for; absent from an older server, which only knows months. */
  bucket?: 'day' | 'month';
  chart_months: MonthlyIncome[];
  year: number;
  state: string | null;
  totals: MoneyFigures;
  generated_at: string;
  cached: boolean;
}

export interface IncomeYear extends DashboardIncome {
  chart_months: MonthPoint[];
  booking_trend?: ChartRow[];
  year_options?: number[];
  years: { first: number | null; last: number | null };
  months: (MoneyFigures & { month: number })[];
}

export interface SummaryQuery {
  period: Period;
  from?: string;
  to?: string;
  state?: string;
  refresh?: '1';
}

export const dashboardApi = {
  options: (signal?: AbortSignal) => http.get<FilterOptions>('/dashboard/options', { signal }),
  summary: (q: SummaryQuery, signal?: AbortSignal) => http.get<DashboardSummary>('/dashboard', { params: { ...q, overview: '1' }, signal }),
  map: (q: SummaryQuery, signal?: AbortSignal) => http.get<ActivityMap>('/dashboard/map', { params: { ...q }, signal }),
  records: (q: MapRequest, signal?: AbortSignal) => http.get<RecordMap>('/dashboard/map/records', { params: { ...q }, signal }),
  income: (q: Partial<SummaryQuery> & { year?: number }, signal?: AbortSignal) =>
    http.get<DashboardIncome>('/dashboard/income', { params: { ...q, overview: '1' }, signal }),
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
