import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Eye, ReceiptText } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { FilterPanel } from '@/components/common/FilterPanel';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { ColumnContext } from '@/components/columns/columnModel';
import { RowLegend } from '@/components/common/RowLegend';
import { useAuth } from '@/context/useAuth';
import { useServerTable } from '@/hooks/useServerTable';
import { Timestamp } from '@/components/common/Timestamp';
import { formatDay, formatMoney, formatNumber } from '@/lib/format';
import { ApiError, http } from '@/lib/http';
import type { ColumnDef, DateRange, FilterDef, ListResult, NumberRange } from '@/types';
import { IdentityAccessBar } from '@/modules/identity';
import { BOOKING_STATUS, visitTime, type BookingRow } from '../bookings/api';
import booking from '../bookings/Bookings.module.css';
import type { BankPeriod, FilteredPeriod } from './api';
import styles from './ProviderBookings.module.css';

const BOOKING_STATES = { upcoming: 'Upcoming', completed: 'Completed', cancelled: 'Cancelled' } as const;

const STATES = {
  pending: { label: 'Awaiting sync', tone: 'neutral' },
  synced: { label: 'Synced', tone: 'success' },
  retry: { label: 'Retry pending', tone: 'warning' },
  review: { label: 'Needs review', tone: 'danger' },
  skipped: { label: 'Skipped', tone: 'info' },
} as const;

interface Figures {
  booking_cents?: number;
  guest_cents?: number;
  wallet_cents?: number;
  paid_cents: number | null;
  fee_cents: number | null;
  net_cents: number | null;
}

interface Receipt extends Figures, Partial<Pick<BookingRow, 'space' | 'guest' | 'host'>> {
  id: number;
  booking_id: string;
  booking_date: string | null;
  visit?: Pick<BookingRow, 'space' | 'guest' | 'host' | 'from' | 'to' | 'zone' | 'dogs'>;
  booking_state?: keyof typeof BOOKING_STATES;
  provider: 'stripe' | 'paypal';
  sync_status: keyof typeof STATES;
  sync_at: string | null;
  response: { code?: string | null; status?: string | null; currency?: string | null; http_status?: number | null; source?: string | null } | null;
}

const AMOUNTS = [
  { key: 'guest', label: 'Guest paid ($)' },
  { key: 'paid', label: 'Provider payment ($)' },
  { key: 'fee', label: 'Provider fee ($)' },
  { key: 'net', label: 'Received by SniffSpace ($)' },
] as const;

const TABLE = {
  sortable: ['id', 'booking_id', 'booking_date', 'booking_state', 'provider', 'booking_cents', 'guest_cents', 'paid_cents', 'fee_cents', 'net_cents', 'sync_status', 'sync_at'],
  defaultSort: 'booking_date',
  filterKeys: ['provider', 'booking_state', 'sync_status', 'date', ...AMOUNTS.map(item => item.key)],
};
const FILTERS: FilterDef[] = [
  { key: 'provider', label: 'Provider', type: 'select', options: [{ label: 'Stripe', value: 'stripe' }, { label: 'PayPal', value: 'paypal' }] },
  { key: 'booking_state', label: 'Booking status', type: 'select', options: Object.entries(BOOKING_STATES).map(([value, label]) => ({ value, label })) },
  { key: 'sync_status', label: 'Sync status', type: 'select', options: Object.entries(STATES).map(([value, state]) => ({ value, label: state.label })) },
  ...AMOUNTS.map(item => ({ ...item, type: 'numberrange' as const, min: 0, max: 99999999.99, step: 0.01 })),
];

/**
 * Constrains the first read to the selected ledger month. Explicit ranges and exact IDs override it.
 * @param year - Ledger year.
 * @param month - One-based month.
 * @returns The inclusive booking dates, independent of the computer's time zone.
 */
function monthDates(year: number, month: number) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const last = new Date(Date.UTC(year, month, 0));
  return { date_from: first.toISOString().slice(0, 10), date_to: last.toISOString().slice(0, 10) };
}

/**
 * Shows the booking evidence for each provider, including unmatched records.
 * @param props - The ledger selection used for a bounded initial read.
 * @returns A paged server report and an allowlisted provider response.
 */
export function ProviderBookings({ year, month, selection, renderPeriod, beforePayments, onOverride }: {
  year?: number;
  month?: number;
  selection?: number;
  beforePayments?: ReactNode;
  onOverride?: (active: boolean) => void;
  renderPeriod?: (period?: BankPeriod | FilteredPeriod, label?: string) => ReactNode;
}) {
  const { can } = useAuth();
  const columnSession = useContext(ColumnContext);
  const table = useServerTable(TABLE);
  const [detail, setDetail] = useState<number | null>(null);
  const key = `${year}-${month}-${selection}`;
  const last = useRef(key);
  const { setFilters } = table;
  useEffect(() => {
    if (key === last.current) return;
    last.current = key;
    // A deliberate ledger month takes precedence over a date or reference override.
    setFilters({ date: undefined, q: undefined });
  }, [key, setFilters]);
  const range = table.params.filters.date as DateRange | undefined;
  const customRange = !!range;
  const overridden = customRange || !!table.params.search;
  useEffect(() => { onOverride?.(overridden); }, [onOverride, overridden]);
  const useMonth = !customRange && !table.params.search && year && month;
  const filtered = !!renderPeriod && (table.hasActiveFilters || !!table.params.search);
  const params = { ...table.queryParams, amounts: '1', ...(useMonth ? monthDates(year, month) : {}), ...(filtered ? { period: '1' } : {}) };
  const invalidDates = !!range && ((!range.from && !range.to)
    || [range.from, range.to].some(value => value && (!/^\d{4}-\d{2}-\d{2}$/.test(value)
      || Number(value.slice(0, 4)) < 2015 || Number(value.slice(0, 4)) > 2100
      || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value))
    || !!(range.from && range.to && range.from > range.to));
  const dates = range?.from && range.to ? (range.from === range.to ? formatDay(range.from) : `${formatDay(range.from)} – ${formatDay(range.to)}`)
    : range?.from ? 'From ' + formatDay(range.from) : 'Until ' + formatDay(range?.to);
  const periodLabel = customRange ? dates : useMonth ? new Date(Date.UTC(year, month - 1, 1))
    .toLocaleString('en-AU', { timeZone: 'UTC', month: 'short', year: 'numeric' }) : 'All booking dates';
  const hasAmount = AMOUNTS.some(({ key }) => table.params.filters[key] != null);
  let invalid = invalidDates ? 'Choose real dates from 2015 to 2100 with the start date first.'
    : table.params.search && !/^#?\s*[A-Za-z0-9]{1,10}$/.test(table.params.search) ? 'Enter a booking ID with up to 10 letters or digits.' : '';
  for (const { key, label } of AMOUNTS) {
    const bounds = table.params.filters[key] as NumberRange | undefined;
    if (!bounds) continue;
    const { min, max } = bounds;
    if ((min == null && max == null) || [min, max].some(value => value != null && !/^\d{1,8}(?:\.\d{1,2})?$/.test(String(value)))) {
      invalid = `Enter ${label} from 0 to 99,999,999.99 with up to two decimal places.`;
    } else if (min != null && max != null && min > max) invalid = `The minimum for ${label} must be less than or equal to the maximum.`;
  }
  const report = useQuery({
    queryKey: ['provider-bookings', params], meta: { silent: true },
    queryFn: async ({ signal }) => {
      // Allow a decimal amount to be typed without starting a report per digit.
      if (hasAmount) await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 260);
        signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
      });
      return http.get<ListResult<Receipt> & { summary: Figures & { synced: number }; period?: FilteredPeriod; date_ledger?: BankPeriod; notice?: string }>(
        '/transactions/provider-bookings', { params, signal },
      );
    },
    enabled: !invalid && can('finance.view'),
    retry: (attempt, error) => attempt === 0 && error instanceof ApiError && error.status === 429,
    retryDelay: 2000,
  });
  const { setPage, params: { page } } = table;
  const lastPage = report.data?.total_pages;
  useEffect(() => {
    // A successful sync can remove the final page of an active status filter.
    if (page > 1 && lastPage != null && page > lastPage) setPage(1);
  }, [page, lastPage, setPage]);
  const chosen = report.data?.rows.find(row => row.id === detail);
  const summary = report.data?.summary;
  const selectedPeriod = report.data?.date_ledger ?? report.data?.period;
  const visitColumns: ColumnDef<Receipt>[] = can('bookings.view') && report.data?.rows.some(row => row.visit) ? [
    { key: 'space', label: 'Space', render: row => {
      const space = row.visit?.space;
      const name = space?.name || (space?.id ? `Space ${space.id}` : '—');
      return space?.id && can('spaces.view') ? <Link className={booking.whoName} to={`/spaces/${space.id}`}>{name}</Link> : name;
    } },
    ...(['guest', 'host'] as const).map(key => ({
      key, label: key === 'guest' ? 'Guest' : 'Host', render: (row: Receipt) => {
        const person = row.visit?.[key];
        if (!person) return '—';
        const name = <><span className={booking.whoName}>{person.name}</span><span className={booking.whoSub}>{person.email || 'Hidden'}</span></>;
        return can('customers.view') ? <Link className={booking.who} to={`/customers/${person.id}`}>{name}</Link> : <span className={booking.who}>{name}</span>;
      },
    })),
  ] : [];
  const columns: ColumnDef<Receipt>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '80px' },
    { key: 'booking_date', label: 'Visit', sortable: true, render: row => {
      const id = '#' + (row.booking_id || row.id);
      return <span className={booking.who}>
        <span className={booking.whoName}>{formatDay(row.booking_date)}{' '}
          {can('bookings.view') ? <Link to={`/bookings/${row.id}`} className={booking.code}>{id}</Link> : <span className={booking.code}>{id}</span>}
        </span>
        {row.visit && <span className={booking.whoSub}>
          Space time · {visitTime(row.visit.from)} – {visitTime(row.visit.to)} {row.visit.zone} · {row.visit.dogs} {row.visit.dogs === 1 ? 'dog' : 'dogs'}
        </span>}
      </span>;
    } },
    ...visitColumns,
    { key: 'booking_state', label: 'Status', sortable: true, render: row => {
      const status = BOOKING_STATUS[row.booking_state ?? 'other'] ?? BOOKING_STATUS.other;
      return <Badge tone={status.tone} dot>{status.label}</Badge>;
    } },
    { key: 'provider', label: 'Provider', sortable: true, render: row => row.provider === 'stripe' ? 'Stripe' : 'PayPal' },
    { key: 'booking_cents', label: 'Booking total', type: 'money', align: 'right', sortable: true },
    { key: 'guest_cents', label: 'Guest paid', type: 'money', align: 'right', sortable: true, render: row =>
      <span className={booking.moneyCell}>
        <span>{formatMoney(row.guest_cents)}</span>
        {!!row.wallet_cents && <span className={booking.whoSub}>{formatMoney(row.wallet_cents)} from wallet</span>}
      </span> },
    { key: 'paid_cents', label: 'Provider payment', type: 'money', align: 'right', sortable: true },
    { key: 'fee_cents', label: 'Provider fee', type: 'money', align: 'right', sortable: true, render: row =>
      row.fee_cents != null ? formatMoney(row.fee_cents) : row.sync_status === 'pending' ? 'Pending' : STATES[row.sync_status].label },
    { key: 'net_cents', label: 'Received by SniffSpace', type: 'money', align: 'right', sortable: true },
    { key: 'sync_at', label: 'Last checked', sortable: true, type: 'datetime' },
    { key: 'response', label: 'Response', render: row => row.response
      ? <Button size="sm" variant="secondary" icon={<ReceiptText size={14} />} aria-label={`View provider response for ${row.booking_id}`} onClick={() => setDetail(row.id)}>View</Button>
      : row.sync_status === 'pending' ? '—' : 'No response recorded' },
  ];
  const total = report.data?.total ?? 0;
  const partial = !!summary && summary.synced < total;
  const totals = summary && total && !report.isError ? {
    label: <span className={styles.totalLabel}><b>Total for all matches</b><span>{formatNumber(total)} {total === 1 ? 'payment' : 'payments'}</span>
      {partial && <span className={styles.partial}>Partial receipts · {formatNumber(summary.synced)} verified</span>}</span>,
    cells: {
      booking_cents: formatMoney(summary.booking_cents),
      guest_cents: <span className={booking.moneyCell}>{formatMoney(summary.guest_cents)}
        {!!summary.wallet_cents && <span className={booking.whoSub}>{formatMoney(summary.wallet_cents)} from wallet</span>}
      </span>,
      paid_cents: summary.synced ? formatMoney(summary.paid_cents) : '—',
      fee_cents: summary.synced ? formatMoney(summary.fee_cents) : '—',
      net_cents: summary.synced ? formatMoney(summary.net_cents) : '—',
    },
  } : undefined;
  if (!can('finance.view')) return null;
  return (
    <div className={styles.report}>
      <FilterPanel separateLegend search={<SearchInput value={table.search} onChange={table.setSearch} label="Booking ID" placeholder="Search booking ID…" />}
        values={table.params.filters} onChange={table.setFilter} onClear={table.resetFilters} activeCount={table.activeFilterCount}
        filters={FILTERS} extraChips={range ? [{ key: 'date', label: 'Booking date', value: invalidDates ? 'Invalid dates' : dates }] : []}
        aside={<DateRangePicker compact label="Custom dates" value={invalidDates ? undefined : range}
          emptyText="Custom dates" onChange={value => table.setFilter('date', value)} />} />
      {invalid ? <p role="alert" className={styles.problem}>{invalid}</p> : renderPeriod && (!filtered ? renderPeriod()
        : report.isPending ? <p role="status">Loading selected totals…</p>
        : report.isError ? <p role="alert" className={styles.problem}>The selected totals could not be loaded. Try a shorter date range.</p>
        : selectedPeriod ? renderPeriod(selectedPeriod, periodLabel) : <p role="alert">The selected totals could not be verified.</p>)}
      {beforePayments}
      {!invalid && <section className={styles.payments} aria-label="Booking payments">
        <div className={styles.title}>
          <h2>Booking payments</h2>
          <p>{periodLabel} · {table.params.filters.booking_state ? 'Filtered by booking status' : 'Upcoming, completed and paid cancellations'}</p>
          <div className={styles.colourKey}>
            <RowLegend items={Object.values(BOOKING_STATUS).slice(0, 3)} />
            {columnSession && <span ref={columnSession.setToolbar} />}
          </div>
        </div>
        {visitColumns.length > 0 && <IdentityAccessBar />}
        {report.data?.notice && <p role="status">{report.data.notice}</p>}
        {summary && report.data && !report.isError && <div className={styles.totals} role="status">
          <span><b>{formatNumber(report.data.total)} {report.data.total === 1 ? 'payment' : 'payments'}</b>
            <small className={partial ? styles.partial : undefined}>{formatNumber(summary.synced)} verified{partial && ' · Partial figures'}</small></span>
          <span>Guest paid <b>{formatMoney(summary.guest_cents)}</b></span>
          <span>Provider payments <b>{summary.synced ? formatMoney(summary.paid_cents) : '—'}</b></span>
          <span>Provider fees <b>{summary.synced ? formatMoney(summary.fee_cents) : '—'}</b></span>
          <span>Received by SniffSpace <b>{summary.synced ? formatMoney(summary.net_cents) : '—'}</b></span>
        </div>}
        <p className={styles.explanation}>Guest paid includes wallet credit after discounts. Provider totals cover verified payments only, before any later refunds.</p>
        <Card flush>
          <ServerTable<Receipt> columns={columns} totals={totals} result={report.data} isLoading={report.isPending} isFetching={report.isFetching}
            error={report.error} onRetry={() => void report.refetch()} sortBy={table.params.sort} sortOrder={table.params.order}
            onSort={table.sort} onPage={table.setPage} onPerPage={table.setPerPage} rowTone={row => BOOKING_STATUS[row.booking_state ?? 'other']?.tone ?? 'neutral'}
            rowActions={can('bookings.view') ? [{ key: 'view', label: 'View booking', icon: <Eye size={16} aria-hidden="true" />, to: row => `/bookings/${row.id}` }] : []}
            hasActiveFilters={table.hasActiveFilters || !!table.params.search} onClearFilters={table.resetFilters}
            emptyTitle="No provider payments" emptyMessage="Try another month or search by booking ID." />
        </Card>
      </section>}
      {chosen?.response && <Modal open size="sm" title={`Provider response · #${chosen.booking_id}`} onClose={() => setDetail(null)}>
        <dl className={styles.receipt}>
          {chosen.booking_state && <><dt>Booking status</dt><dd>{BOOKING_STATES[chosen.booking_state]}</dd></>}
          <dt>Provider</dt><dd>{chosen.provider === 'stripe' ? 'Stripe' : 'PayPal'}</dd>
          <dt>Sync status</dt><dd>{STATES[chosen.sync_status].label}</dd>
          <dt>Provider status</dt><dd>{chosen.response.status ?? '—'}</dd>
          <dt>HTTP status</dt><dd>{chosen.response.http_status || 'No reply'}</dd>
          <dt>Result</dt><dd>{chosen.response.code?.replaceAll('_', ' ') ?? '—'}</dd>
          <dt>Source</dt><dd>{chosen.response.source?.replaceAll('_', ' ') ?? '—'}</dd>
          <dt>Currency</dt><dd>{chosen.response.currency ?? '—'}</dd>
          <dt>Booking total</dt><dd>{formatMoney(chosen.booking_cents)}</dd>
          <dt>Guest paid</dt><dd>{formatMoney(chosen.guest_cents)}</dd>
          <dt>From wallet</dt><dd>{formatMoney(chosen.wallet_cents)}</dd>
          <dt>Provider payment</dt><dd>{formatMoney(chosen.paid_cents)}</dd>
          <dt>Provider fee</dt><dd>{formatMoney(chosen.fee_cents)}</dd>
          <dt>Received by SniffSpace</dt><dd>{formatMoney(chosen.net_cents)}</dd>
          <dt>Last checked</dt><dd><Timestamp value={chosen.sync_at} /></dd>
        </dl>
        <p>Amounts show the original payment. Later refunds and host payouts are separate.</p>
      </Modal>}
    </div>
  );
}
