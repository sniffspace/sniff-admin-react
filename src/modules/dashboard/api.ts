import { http } from '@/lib/http';
import type { Cents, ServerPagination } from '@/types';

export type Period = 'this_month' | 'last_month' | 'last_30_days' | 'this_year' | 'custom';

export interface MoneyFigures {
  bookings: number;
  commission_cents: Cents;
  sales_cents: Cents;
}

export interface ChartRow { label: string; count: number; percent: number }

export interface MetricGroup { total: number; rows: (ChartRow & { key: string })[] }
export interface FilterOptions { periods: { value: Period; label: string }[]; states: { value: string; label: string }[] }
export interface MonthPoint { label: string; month: number; bookings: number; sales_cents: number; commission_cents: number; average_cents: number | null; commission_share: number | null }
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
  filter_options?: FilterOptions;
  charts?: { customers: MetricGroup | null; dogs: MetricGroup | null; spaces: MetricGroup | null; money: { name: string; current: number; previous: number }[] | null };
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
  filter_options?: FilterOptions;
  year_options?: number[];
  scope_label?: string;
  chart_months?: MonthPoint[];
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
  options: (signal?: AbortSignal) => http.get<FilterOptions>('/dashboard/options', { signal }),
  summary: (q: SummaryQuery, signal?: AbortSignal) => http.get<DashboardSummary>('/dashboard', { params: { ...q }, signal }),
  map: (q: SummaryQuery, signal?: AbortSignal) => http.get<ActivityMap>('/dashboard/map', { params: { ...q }, signal }),
  records: (q: MapRequest, signal?: AbortSignal) => http.get<RecordMap>('/dashboard/map/records', { params: { ...q }, signal }),
  income: (q: Partial<SummaryQuery> & { year?: number }, signal?: AbortSignal) =>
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
