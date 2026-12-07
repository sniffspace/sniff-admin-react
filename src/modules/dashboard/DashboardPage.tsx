import { useAuth } from '@/context/useAuth';
import { lazy, Suspense, useEffect } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, CalendarCheck, CalendarDays, ChevronDown, Compass, RotateCcw, Dog, Minus, RefreshCw, TreePine, TriangleAlert, Users, Wallet } from 'lucide-react';
import { Button, Card, PageHead, selectClassName } from '@/components/ui';
import { ContentSkeleton, ErrorState } from '@/components/common/States';
import { MapSkeleton } from './MapSkeleton';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { formatDay, formatMoney, formatNumber, formatRelative } from '@/lib/format';
import { dashboardApi } from './api';
import type { DashboardSummary, MapRequest, Period, SummaryQuery } from './api';
import styles from './Dashboard.module.css';

/* The chart library is the heaviest thing on the page: its own chunk, so the tiles paint first. */
const IncomeChart = lazy(() => import('./IncomeChart'));
const StatusChart = lazy(() => import('./IncomeChart').then(m => ({ default: m.StatusChart })));
const VisitTrend = lazy(() => import('./IncomeChart').then(m => ({ default: m.VisitTrend })));
const Distribution = lazy(() => import('./Charts').then(m => ({ default: m.Distribution })));
const ActivityMap = lazy(() => import('./ActivityMap'));
const MixBars = lazy(() => import('./Charts').then(m => ({ default: m.MixBars })));
const MonthTrend = lazy(() => import('./Charts').then(m => ({ default: m.MonthTrend })));
const MoneyCompare = lazy(() => import('./Charts').then(m => ({ default: m.MoneyCompare })));

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/* The periods the server accepts (dashboard.helper PERIODS); anything else in the address is not sent. */
const PERIODS = new Set<Period>(['this_month', 'last_month', 'last_30_days', 'this_year', 'custom']);

/** The dashboard's filters live in the address bar, so refresh and a shared link keep them. */
function useDashboardFilters() {
  const [params, setParams] = useSearchParams();
  const rawPeriod = params.get('period') as Period | null;
  /* An address typed or shared by hand can carry anything: a period the server does not know is read as this month. */
  const period = rawPeriod && PERIODS.has(rawPeriod) ? rawPeriod : 'this_month';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const state = params.get('state') ?? '';
  /* A year the server would refuse (a word, 1800, 20260) is read as no year rather than sent. */
  const askedYear = Number(params.get('year'));
  const year = Number.isInteger(askedYear) && askedYear >= 2015 && askedYear <= 2100 ? askedYear : undefined;

  const query: SummaryQuery = { period };
  if (period === 'custom' && DAY.test(from) && DAY.test(to)) {
    query.from = from;
    query.to = to;
  }
  if (state) query.state = state;
  const customReady = period !== 'custom' || Boolean(query.from && query.to);

  const update = (patch: Record<string, string | undefined>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  return { period, from, to, state, year, query, customReady, update };
}

function Delta({ change, label }: { change?: number | null; label: string }) {
  if (change === undefined) return null;
  if (change === null) return <span className={styles.deltaNeutral}>New vs {label}</span>;
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  const cls = change > 0 ? styles.deltaUp : change < 0 ? styles.deltaDown : styles.deltaNeutral;
  return (
    <span className={cls}>
      <Icon size={14} aria-hidden="true" /> {change > 0 ? '+' : ''}
      {change}% vs {label}
    </span>
  );
}

/**
 * Displays the server's headline metric and a keyboard-accessible breakdown.
 *
 * @param props - The metric title, value, source rows and optional error.
 * @returns The overview card for one dashboard subject.
 */
function Tile({
  title,
  icon,
  tone,
  main,
  mainLabel,
  rows,
  error,
}: {
  title: string;
  icon: ReactNode;
  tone: 'brand' | 'info' | 'calendar' | 'warning' | 'message';
  main: ReactNode;
  mainLabel: string;
  rows: { label: string; value: ReactNode; hint?: string }[];
  error?: string;
}) {
  return (
    <section className={`${styles.tile} ${styles[`tone_${tone}`] ?? ''}`} aria-label={title}>
      <header className={styles.tileHead}>
        <span className={styles.tileIcon} aria-hidden="true">
          {icon}
        </span>
        <h2 className={styles.tileTitle}>{title}</h2>
      </header>
      {error ? (
        <p className={styles.tileError} role="status">
          {error}
        </p>
      ) : (
        <>
          <div className={styles.tileMain}>
            <span className={styles.tileValue}>{main}</span>
            <span className={styles.tileValueLabel}>{mainLabel}</span>
          </div>
          <details className={styles.tileDetails}>
            <summary aria-label={title + ' breakdown'} title={title + ' breakdown'}><ChevronDown size={17} aria-hidden="true" /></summary>
            <dl className={styles.tileRows}>
            {rows.map((r) => (
              <div key={r.label} className={styles.tileRow} title={r.hint}>
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
            </dl>
          </details>
        </>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const f = useDashboardFilters();

  useEffect(() => {
    document.title = 'Dashboard · SniffSpace Admin';
  }, []);

  const summary = useQuery({
    queryKey: ['dashboard', f.query],
    queryFn: ({ signal }) => dashboardApi.summary(f.query, signal),
    enabled: f.customReady,
    staleTime: 60_000,
  });

  const incomeQuery = f.year ? { year: f.year, state: f.state || undefined } : f.query;
  const income = useQuery({
    queryKey: ['dashboard-income', incomeQuery],
    queryFn: ({ signal }) => dashboardApi.income(incomeQuery, signal),
    enabled: f.customReady || Boolean(f.year),
    staleTime: 60_000,
  });

  const refresh = async () => {
    await Promise.all([
      ...queryClient.getQueryCache().findAll({ queryKey: ['dashboard-map-records'], type: 'active' }).map(({ queryKey }) =>
        queryClient.fetchQuery({ queryKey, staleTime: 0, queryFn: ({ signal }) =>
          dashboardApi.records({ ...queryKey[1] as MapRequest, refresh: '1' }, signal) })),
      queryClient.fetchQuery({ queryKey: ['dashboard', f.query], staleTime: 0, queryFn: ({ signal }) => dashboardApi.summary({ ...f.query, refresh: '1' }, signal) }),
      queryClient.fetchQuery({
        queryKey: ['dashboard-income', incomeQuery],
        staleTime: 0, queryFn: ({ signal }) => dashboardApi.income({ ...incomeQuery, refresh: '1' }, signal),
      }),
    ]).catch(() => undefined);
  };

  const d: DashboardSummary | undefined = summary.data;
  const t = d?.tiles;
  const providedOptions = d?.filter_options ?? income.data?.filter_options;
  const filterOptions = useQuery({
    queryKey: ['dashboard-filter-options'],
    queryFn: ({ signal }) => dashboardApi.options(signal),
    enabled: !providedOptions && (!f.customReady || summary.isError),
    staleTime: Infinity,
  });
  useEffect(() => {
    if (providedOptions) queryClient.setQueryData(['dashboard-filter-options'], providedOptions);
  }, [providedOptions, queryClient]);
  const options = providedOptions ?? filterOptions.data;
  const chartLabel = income.data?.scope_label ?? (income.data?.year ? String(income.data.year) : '');
  const years = income.data?.year_options ?? [];
  const months = income.data?.chart_months ?? [];
  const hasMonths = Boolean(income.data?.totals.bookings);
  const customerMix = d?.charts?.customers, dogMix = d?.charts?.dogs, spaceMix = d?.charts?.spaces;
  const bookingMix = d?.booking_outcomes?.rows, moneyCompare = d?.charts?.money;
  const periodLabel = d ? (d.filters.from === d.filters.to ? formatDay(d.filters.from) : `${formatDay(d.filters.from)} – ${formatDay(d.filters.to)}`) : '';
  const compareLabel = d ? `${formatDay(d.compared_with.from)} – ${formatDay(d.compared_with.to)}` : '';

  return (
    <div className={styles.dashboard}>
      <PageHead
        title="Dashboard"
        actions={
          <div className={styles.updated}>
            {d ? <span className="text-muted">Updated {formatRelative(d.generated_at)}</span> : null}
            <Button size="sm" icon={<RefreshCw size={14} aria-hidden="true" />} onClick={() => void refresh()} loading={summary.isFetching || income.isFetching} disabled={!f.customReady}>
              Refresh
            </Button>
          </div>
        }
      />

      <form className={styles.filters} onSubmit={(e) => e.preventDefault()} aria-label="Dashboard filters">
        <div className={styles.filterFields}>
        <label className={styles.filter}>
          <span id="dashboard-period-label">Period</span>
          <select aria-labelledby="dashboard-period-label" className={selectClassName} value={f.period} onChange={(e) => f.update({ period: e.target.value === 'this_month' ? undefined : e.target.value, from: undefined, to: undefined, year: undefined })}>
            {(options?.periods ?? []).map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.filter}>
          <span id="dashboard-state-label">State</span>
          <select aria-labelledby="dashboard-state-label" className={selectClassName} value={f.state} onChange={(e) => f.update({ state: e.target.value || undefined })}>
            <option value="">All states</option>
            {(options?.states ?? []).map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {f.period === 'custom' ? (
          <div className={styles.dateFilter}>
            <DateRangePicker
              label="Dates"
              emptyText="Choose dates"
              value={f.from && f.to ? { from: f.from, to: f.to } : undefined}
              onChange={(v) => f.update({ from: v?.from, to: v?.from ? (v.to ?? v.from) : undefined, year: undefined })}
            />
          </div>
        ) : null}
        </div>
        <div className={styles.filterMeta}>
          {d && f.customReady && <p className={styles.periodLine}>
            <CalendarDays size={15} aria-hidden="true" /> <span>{f.period === 'custom' ? <>Compared with {compareLabel}.</> : <>Showing <strong>{periodLabel}</strong>
            {d.filters.state ? (
              <>
                {' '}
                in <strong>{options?.states.find((s) => s.value === d.filters.state)?.label}</strong>
              </>
            ) : null}
            , compared with {compareLabel}.</>}</span>
          </p>}
        <Button type="button" variant="ghost" size="sm" icon={<RotateCcw size={14} aria-hidden="true" />} disabled={f.period === 'this_month' && !f.state && !f.year && !f.from && !f.to}
          onClick={() => f.update({ period: undefined, from: undefined, to: undefined, state: undefined, year: undefined })}>Reset filters</Button>
        </div>
      </form>

      {f.customReady && <div className={styles.overviewTitle}><h2>At a glance</h2>
        {can('spaces.view') && <a href="#space-locations"><Compass size={15} aria-hidden="true" />Space locations</a>}</div>}
      {filterOptions.error && !options && <ErrorState error={filterOptions.error} onRetry={() => void filterOptions.refetch()} compact />}
      {!f.customReady ? (
        <Card>
          <p className="text-muted">Choose a start and end date, then Apply.</p>
        </Card>
      ) : summary.error && !d ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      ) : !d || !t ? (
        <div role="status" aria-busy="true" className={styles.grid}>
          <span className="visually-hidden">Loading the dashboard…</span>
          {['Money', 'Bookings', 'Spaces', 'Customers', 'Dogs'].map(tile => <div className={styles.tile} key={tile} aria-hidden="true">
            <ContentSkeleton shape="metric" />
          </div>)}
        </div>
      ) : (
        <>
          <div className={styles.grid}>
            <Tile
              title="Money"
              icon={<Wallet size={18} />}
              tone="brand"
              error={d.errors.money}
              main={t.money ? formatMoney(t.money.current.commission_cents) : '—'}
              mainLabel="commission in the period"
              rows={
                t.money
                  ? [
                      { label: 'Vs previous', value: <Delta change={t.money.comparison?.commission} label="before" /> },
                      { label: 'Sales (excl. service fee)', value: formatMoney(t.money.current.sales_cents) },
                      { label: 'Completed bookings', value: formatNumber(t.money.current.bookings) },
                      { label: 'Sales vs previous', value: <Delta change={t.money.comparison?.sales} label="before" /> },
                    ]
                  : []
              }
            />
            <Tile
              title="Bookings"
              icon={<CalendarCheck size={18} />}
              tone="calendar"
              error={d.errors.bookings}
              main={t.bookings ? formatNumber(t.bookings.upcoming) : '—'}
              mainLabel="upcoming from today"
              rows={
                t.bookings
                  ? [
                      { label: 'Completed in the period', value: formatNumber(t.bookings.completed_in_period) },
                      { label: 'Cancelled in the period', value: formatNumber(t.bookings.cancelled_in_period) },
                      { label: 'Past date, still upcoming', value: formatNumber(t.bookings.past_date_confirmed), hint: 'Waiting for the completion job' },
                    ]
                  : []
              }
            />
            <Tile
              title="Spaces"
              icon={<TreePine size={18} />}
              tone="info"
              error={d.errors.spaces}
              main={t.spaces ? formatNumber(t.spaces.live) : '—'}
              mainLabel="live in search"
              rows={
                t.spaces
                  ? [
                      { label: 'All spaces', value: formatNumber(t.spaces.total) },
                      { label: 'Not live', value: formatNumber(t.spaces.not_live), hint: 'Switched off, a draft, or no open day in its calendar' },
                      { label: 'Drafts', value: formatNumber(t.spaces.drafts) },
                    ]
                  : []
              }
            />
            <Tile
              title="Customers"
              icon={<Users size={18} />}
              tone="message"
              error={d.errors.customers}
              main={t.customers ? formatNumber(t.customers.total) : '—'}
              mainLabel={d.filters.state ? 'customer accounts · all states' : 'customer accounts'}
              rows={
                t.customers
                  ? [
                      { label: 'Joined in the period', value: formatNumber(t.customers.joined_in_period) },
                      { label: 'Verified', value: formatNumber(t.customers.verified) },
                      { label: 'Not fully verified', value: formatNumber(t.customers.unverified) },
                    ]
                  : []
              }
            />
            <Tile
              title="Dogs"
              icon={<Dog size={18} />}
              tone="warning"
              error={d.errors.dogs}
              main={t.dogs ? formatNumber(t.dogs.total) : '—'}
              mainLabel={d.filters.state ? 'dog profiles · all states' : 'dog profiles'}
              rows={
                t.dogs
                  ? [
                      { label: 'Active', value: formatNumber(t.dogs.active) },
                      { label: 'Suspended', value: formatNumber(t.dogs.suspended) },
                      { label: 'Inactive', value: formatNumber(t.dogs.inactive) },
                      { label: 'Vaccination due in the next month', value: formatNumber(t.dogs.vaccination_due) },
                    ]
                  : []
              }
            />
          </div>
          {t.bookings && t.bookings.past_date_confirmed > 0 && (
            <div className={styles.attention} role="status">
              <details>
                <summary><TriangleAlert size={16} aria-hidden="true" /><span><strong>{formatNumber(t.bookings.past_date_confirmed)}</strong> {t.bookings.past_date_confirmed === 1 ? 'booking is' : 'bookings are'} still “upcoming” although the visit date has passed.</span><ChevronDown size={16} aria-hidden="true" /></summary>
                <p>The booking-completion job updates past visits. Review these bookings if the count keeps growing.</p>
              </details>
            </div>
          )}
        </>
      )}
      {d && (
        <>
          <div className={styles.insightsGrid}>
            {d.booking_outcomes && <Card title="Booking status breakdown" description={periodLabel}>
              {d.booking_outcomes.total ? <div className={styles.outcomeChart}>
                <div className={styles.donut}>
                  <Suspense fallback={<ContentSkeleton shape="chart" />}><StatusChart rows={d.booking_outcomes.rows} /></Suspense>
                  <span><strong>{formatNumber(d.booking_outcomes.total)}</strong>Bookings</span>
                </div>
                <ul className={styles.outcomeList} aria-label="Booking status breakdown">
                  {d.booking_outcomes.rows.map(row => <li key={row.key} data-status={row.key}>
                    <i aria-hidden="true" /><span>{row.label}</span><strong>{formatNumber(row.count)}</strong><small>{row.percent}%</small>
                  </li>)}
                </ul>
              </div> : <p className="text-muted">No bookings in this period.</p>}
            </Card>}
            {moneyCompare && <Card title="Sales and commission" description={`${periodLabel} vs ${compareLabel}`}>
              <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}>
                <MoneyCompare rows={moneyCompare} currentLabel="This period" previousLabel="Period before" />
              </Suspense>
            </Card>}
          </div>
        </>
      )}
      <div id="space-locations" className={styles.mapAnchor} tabIndex={-1}><Suspense fallback={<Card title="Space locations"><MapSkeleton /></Card>}><ActivityMap filters={f.query} /></Suspense></div>
      {d && (
        <>
          <div className={styles.periodCharts}>
            <Card title="Most visited spaces" description={'Completed visits · ' + periodLabel}>
              {d.top_spaces?.length ? <ol className={styles.ranking}>{d.top_spaces.map(row => <li key={row.id}>
                <div><span>{row.label}</span><strong>{formatNumber(row.count)} {row.count === 1 ? 'visit' : 'visits'}</strong></div>
                <div className={styles.barTrack} aria-hidden="true"><i style={{ width: row.percent + '%' }} /></div>
              </li>)}</ol> : <p className="text-muted">{d.errors.top_spaces || (d.top_spaces ? 'No completed visits in this period.' : 'Space rankings are unavailable.')}</p>}
            </Card>
            {bookingMix && <Card title="Bookings in this period" description={periodLabel}>
              <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}><MixBars rows={bookingMix} /></Suspense>
            </Card>}
          </div>
          <div className={styles.mixGrid}>
            {customerMix && <Card title="Customers" description="Every account, verified or not">
              <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}><Distribution group={customerMix} variant="strip" label="Customers" /></Suspense>
            </Card>}
            {dogMix && <Card title="Dogs" description="By status">
              <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}><Distribution group={dogMix} variant="bars" label="Dogs" /></Suspense>
            </Card>}
            {spaceMix && <Card title="Spaces" description="By listing state">
              <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}><Distribution group={spaceMix} variant="strip" label="Spaces" /></Suspense>
            </Card>}
          </div>
          {d.filters.state ? <p className="text-muted">The state filter does not apply to customers and dogs — accounts do not record a state.</p> : null}
        </>
      )}

      {(f.customReady || f.year) ? <>
      {/* One control over the four charts it changes: it used to sit inside the Income card alone,
          so the other three changed with no visible reason (owner, 7 Dec 2026). */}
      <div className={styles.sectionHead}>
        <div>
          <h2>Month by month</h2>
          <p>{chartLabel ? <>All four charts below show <strong>{chartLabel}</strong>.</> : 'Income, completed bookings, average booking value and commission share.'}</p>
        </div>
        <label className={styles.yearPick}>
          <span>Show these four charts for</span>
          <select className={selectClassName} value={f.year ?? ''} onChange={(e) => f.update({ year: e.target.value || undefined })}>
            <option value="">Selected period</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={styles.yearCharts}>
      <Card
        title={`Income ${chartLabel}`}
        description="Commission and sales by visit date. Sales exclude the service fee."
      >
        {income.error && !income.data ? (
          <ErrorState error={income.error} onRetry={() => void income.refetch()} compact />
        ) : !income.data ? (
          <div className={styles.chart}><ContentSkeleton shape="chart" label="Loading the chart…" /></div>
        ) : (
          <>
            <div className={styles.chartTotals}>
              <span>
                Commission <strong>{formatMoney(income.data.totals.commission_cents)}</strong>
              </span>
              <span>
                Sales <strong>{formatMoney(income.data.totals.sales_cents)}</strong>
              </span>
              <span>
                Bookings <strong>{formatNumber(income.data.totals.bookings)}</strong>
              </span>
            </div>
            <Suspense fallback={<div className={styles.chart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}>
              <IncomeChart data={months} year={chartLabel} />
            </Suspense>
          </>
        )}
      </Card>
      {income.data?.booking_trend && <Card title="Completed bookings by month" description={String(chartLabel)}>
        <div className={styles.insightTotal}><strong>{formatNumber(income.data.totals.bookings)}</strong> completed visits</div>
        {income.data.totals.bookings ? <div role="img" aria-label={`Completed visits by month in ${chartLabel}. ${income.data.booking_trend.map(row => row.label + ' ' + formatNumber(row.count)).join(', ')}`}>
          <Suspense fallback={<div className={styles.trendFrame}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}>
          <VisitTrend rows={income.data.booking_trend} />
        </Suspense></div> : <p className="text-muted">No completed bookings in this period.</p>}
      </Card>}
      <Card title={`Average booking value ${chartLabel}`} description="Sales divided by completed bookings, month by month">
        {!income.data ? (income.isError ? <p className="text-muted">Income figures are unavailable.</p> : <ContentSkeleton shape="chart" label="Loading chart…" />) : hasMonths ? <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}>
          <MonthTrend rows={months} kind="average" />
        </Suspense> : <p className="text-muted">No completed bookings in this period.</p>}
      </Card>
      <Card title={`Commission share of sales ${chartLabel}`} description="Commission as a share of sales, month by month">
        {!income.data ? (income.isError ? <p className="text-muted">Income figures are unavailable.</p> : <ContentSkeleton shape="chart" label="Loading chart…" />) : hasMonths ? <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}>
          <MonthTrend rows={months} kind="commission" />
        </Suspense> : <p className="text-muted">No completed bookings in this period.</p>}
      </Card>
      </div></> : null}
    </div>
  );
}
