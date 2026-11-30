import { lazy, Suspense, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, CalendarCheck, Dog, Minus, RefreshCw, TreePine, TriangleAlert, Users, Wallet } from 'lucide-react';
import { Button, Card, PageHead, selectClassName } from '@/components/ui';
import { ErrorState, SectionSkeleton } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { useAuth } from '@/context/useAuth';
import { formatDay, formatMoney, formatNumber, formatRelative } from '@/lib/format';
import { dashboardApi, PERIOD_OPTIONS, STATE_OPTIONS } from './api';
import type { DashboardSummary, Period, SummaryQuery } from './api';
import styles from './Dashboard.module.css';

/* The chart library is the heaviest thing on the page: its own chunk, so the tiles paint first. */
const IncomeChart = lazy(() => import('./IncomeChart'));
const StatusChart = lazy(() => import('./IncomeChart').then(m => ({ default: m.StatusChart })));
const VisitTrend = lazy(() => import('./IncomeChart').then(m => ({ default: m.VisitTrend })));

const PERIODS = PERIOD_OPTIONS.map((p) => p.value);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The dashboard's filters live in the address bar, so refresh and a shared link keep them. */
function useDashboardFilters() {
  const [params, setParams] = useSearchParams();
  const rawPeriod = params.get('period') as Period | null;
  const period: Period = rawPeriod && PERIODS.includes(rawPeriod) ? rawPeriod : 'this_month';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const state = params.get('state') ?? '';
  const year = Number(params.get('year')) || undefined;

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
      { replace: true },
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
          <dl className={styles.tileRows}>
            {rows.map((r) => (
              <div key={r.label} className={styles.tileRow} title={r.hint}>
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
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

  const chartYear = f.year ?? (summary.data ? Number(summary.data.today.slice(0, 4)) : new Date().getFullYear());
  const income = useQuery({
    queryKey: ['dashboard-income', chartYear, f.state || null],
    queryFn: ({ signal }) => dashboardApi.income({ year: chartYear, state: f.state || undefined }, signal),
    staleTime: 60_000,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.fetchQuery({ queryKey: ['dashboard', f.query], staleTime: 0, queryFn: ({ signal }) => dashboardApi.summary({ ...f.query, refresh: '1' }, signal) }),
      queryClient.fetchQuery({
        queryKey: ['dashboard-income', chartYear, f.state || null],
        staleTime: 0, queryFn: ({ signal }) => dashboardApi.income({ year: chartYear, state: f.state || undefined, refresh: '1' }, signal),
      }),
    ]).catch(() => undefined);
  };

  const years = useMemo(() => {
    const y = income.data?.years;
    const current = summary.data ? Number(summary.data.today.slice(0, 4)) : new Date().getFullYear();
    const first = y?.first ?? current;
    const last = Math.max(y?.last ?? current, current);
    const out: number[] = [];
    for (let i = last; i >= first && out.length < 30; i -= 1) out.push(i);
    return out;
  }, [income.data, summary.data]);

  const chartData = (income.data?.months ?? []).map((m) => ({
    name: MONTHS[m.month - 1] ?? String(m.month),
    Commission: m.commission_cents / 100,
    Sales: m.sales_cents / 100,
    bookings: m.bookings,
  }));

  const d: DashboardSummary | undefined = summary.data;
  const t = d?.tiles;
  const periodLabel = d ? (d.filters.from === d.filters.to ? formatDay(d.filters.from) : `${formatDay(d.filters.from)} – ${formatDay(d.filters.to)}`) : '';
  const compareLabel = d ? `${formatDay(d.compared_with.from)} – ${formatDay(d.compared_with.to)}` : '';

  return (
    <>
      <PageHead
        title="Dashboard"
        subtitle={user ? `Welcome back, ${user.name}.` : undefined}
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
        <label className={styles.filter}>
          <span>Period</span>
          <select className={selectClassName} value={f.period} onChange={(e) => f.update({ period: e.target.value === 'this_month' ? undefined : e.target.value, from: undefined, to: undefined })}>
            {PERIOD_OPTIONS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {f.period === 'custom' ? (
          <div className={styles.filter}>
            <DateRangePicker
              label="Dates"
              emptyText="Choose dates"
              value={f.from && f.to ? { from: f.from, to: f.to } : undefined}
              onChange={(v) => f.update({ from: v?.from, to: v?.from ? (v.to ?? v.from) : undefined })}
            />
          </div>
        ) : null}
        <label className={styles.filter}>
          <span>State (spaces, bookings, money)</span>
          <select className={selectClassName} value={f.state} onChange={(e) => f.update({ state: e.target.value || undefined })}>
            <option value="">All states</option>
            {STATE_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </form>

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
            <SectionSkeleton />
          </div>)}
        </div>
      ) : (
        <>
          <p className={styles.periodLine}>
            Showing <strong>{periodLabel}</strong>
            {d.filters.state ? (
              <>
                {' '}
                in <strong>{STATE_OPTIONS.find((s) => s.value === d.filters.state)?.label}</strong>
              </>
            ) : null}
            , compared with {compareLabel}.
          </p>

          {t.bookings && t.bookings.past_date_confirmed > 0 ? (
            <div className={styles.attention} role="status">
              <TriangleAlert size={18} aria-hidden="true" />
              <span>
                <strong>{formatNumber(t.bookings.past_date_confirmed)}</strong> {t.bookings.past_date_confirmed === 1 ? 'booking is' : 'bookings are'} still
                “upcoming” although the visit date has passed. They are completed by the booking-completion job; if this number keeps growing, that job is not running.
              </span>
            </div>
          ) : null}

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
              mainLabel="customer accounts"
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
              mainLabel="dog profiles"
              rows={
                t.dogs
                  ? [
                      { label: 'Active', value: formatNumber(t.dogs.active) },
                      { label: 'Suspended', value: formatNumber(t.dogs.suspended) },
                      { label: 'Inactive', value: formatNumber(t.dogs.inactive) },
                      { label: 'Vaccination due this month', value: formatNumber(t.dogs.vaccination_due) },
                    ]
                  : []
              }
            />
          </div>
          <div className={styles.insightsGrid}>
            {d.booking_outcomes && <Card title="Booking status breakdown" description={periodLabel}>
              {d.booking_outcomes.total ? <div className={styles.outcomeChart}>
                <div className={styles.donut}>
                  <Suspense fallback={null}><StatusChart rows={d.booking_outcomes.rows} /></Suspense>
                  <span><strong>{formatNumber(d.booking_outcomes.total)}</strong>Bookings</span>
                </div>
                <ul className={styles.outcomeList} aria-label="Booking status breakdown">
                  {d.booking_outcomes.rows.map(row => <li key={row.key} data-status={row.key}>
                    <i aria-hidden="true" /><span>{row.label}</span><strong>{formatNumber(row.count)}</strong><small>{row.percent}%</small>
                  </li>)}
                </ul>
              </div> : <p className="text-muted">No bookings in this period.</p>}
            </Card>}
            <Card title="Most visited spaces" description={'Completed visits · ' + periodLabel}>
              {d.top_spaces?.length ? <ol className={styles.ranking}>{d.top_spaces.map(row => <li key={row.id}>
                <div><span>{row.label}</span><strong>{formatNumber(row.count)} {row.count === 1 ? 'visit' : 'visits'}</strong></div>
                <div className={styles.barTrack} aria-hidden="true"><i style={{ width: row.percent + '%' }} /></div>
              </li>)}</ol> : <p className="text-muted">{d.errors.top_spaces || (d.top_spaces ? 'No completed visits in this period.' : 'Space rankings are unavailable.')}</p>}
            </Card>
          </div>
          {d.filters.state ? <p className="text-muted">The state filter does not apply to customers and dogs — accounts do not record a state.</p> : null}
        </>
      )}

      <div className={styles.yearCharts}>
      <Card
        title={`Income ${chartYear}`}
        description="Commission and sales by visit date. Sales exclude the service fee."
        actions={
          <label className={styles.yearPick}>
            <span className="visually-hidden">Year</span>
            <select className={selectClassName} value={chartYear} onChange={(e) => f.update({ year: e.target.value })}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        }
      >
        {income.error && !income.data ? (
          <ErrorState error={income.error} onRetry={() => void income.refetch()} compact />
        ) : !income.data ? (
          <div className={styles.chart}><PawLoader layout="section" label="Loading the chart…" /></div>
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
            <Suspense fallback={<div className={styles.chart} aria-hidden="true" />}>
              <IncomeChart data={chartData} year={chartYear} />
            </Suspense>
          </>
        )}
      </Card>
      {income.data?.booking_trend && <Card title="Completed bookings by month" description={String(chartYear)}>
        <div className={styles.insightTotal}><strong>{formatNumber(income.data.totals.bookings)}</strong> completed visits</div>
        {income.data.totals.bookings ? <div role="img" aria-label={`Completed visits by month in ${chartYear}. ${income.data.booking_trend.map(row => row.label + ' ' + formatNumber(row.count)).join(', ')}`}>
          <Suspense fallback={<div className={styles.trendFrame} />}>
          <VisitTrend rows={income.data.booking_trend} />
        </Suspense></div> : <p className="text-muted">No completed bookings in this year.</p>}
      </Card>}
      </div>
    </>
  );
}
