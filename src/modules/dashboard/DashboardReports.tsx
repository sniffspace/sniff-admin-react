import { lazy, Suspense, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, CalendarCheck, ChevronDown, Compass, Dog, Minus, TreePine, TriangleAlert, Users, Wallet } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { Card, selectClassName } from '@/components/ui';
import { ContentSkeleton } from '@/components/common/States';
import { formatDay, formatMoney, formatNumber } from '@/lib/format';
import { MapSkeleton } from './MapSkeleton';
import type { DashboardSummary, IncomeYear } from './api';
import styles from './Dashboard.module.css';

const IncomeChart = lazy(() => import('./IncomeChart'));
const StatusChart = lazy(() => import('./IncomeChart').then(m => ({ default: m.StatusChart })));
const VisitTrend = lazy(() => import('./IncomeChart').then(m => ({ default: m.VisitTrend })));
const Distribution = lazy(() => import('./Charts').then(m => ({ default: m.Distribution })));
const ActivityMap = lazy(() => import('./ActivityMap'));
const MixBars = lazy(() => import('./Charts').then(m => ({ default: m.MixBars })));
const MonthTrend = lazy(() => import('./Charts').then(m => ({ default: m.MonthTrend })));
const MoneyCompare = lazy(() => import('./Charts').then(m => ({ default: m.MoneyCompare })));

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


interface ReportsProps {
  dashboard: DashboardSummary;
  income: IncomeYear;
  year?: number;
  changeYear: (year: number | undefined) => void;
}

/**
 * Displays the standalone detailed reports from preloaded data outside the dashboard.
 *
 * @param props - Summary, income and the selected year controls.
 * @returns The historical metric, trends and location reports.
 */
export default function DashboardReports({ dashboard: d, income, year, changeYear }: ReportsProps) {
  const { can } = useAuth();
  const t = d.tiles;
  const filters = {
    period: d.filters.period, state: d.filters.state || undefined,
    ...(d.filters.period === 'custom' ? { from: d.filters.from, to: d.filters.to } : {}),
  };
  const chartLabel = income.scope_label ?? String(income.year);
  const years = income.year_options ?? [];
  const months = income.chart_months ?? [];
  const hasMonths = Boolean(income.totals.bookings);
  const customerMix = d.charts?.customers, dogMix = d.charts?.dogs, spaceMix = d.charts?.spaces;
  const bookingMix = d.booking_outcomes?.rows, moneyCompare = d.charts?.money;
  const periodLabel = d.filters.from === d.filters.to ? formatDay(d.filters.from) : `${formatDay(d.filters.from)} – ${formatDay(d.filters.to)}`;
  const compareLabel = `${formatDay(d.compared_with.from)} – ${formatDay(d.compared_with.to)}`;
  return (
    <div className={styles.dashboard}>
      <p className={styles.periodLine}>Showing <strong>{periodLabel}</strong>, compared with {compareLabel}.</p>
      <div className={styles.overviewTitle}><h2>At a glance</h2>
        {can('spaces.view') && <a href="#space-locations"><Compass size={15} aria-hidden="true" />Space locations</a>}</div>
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
          title="Users"
          icon={<Users size={18} />}
          tone="message"
          error={d.errors.customers}
          main={t.customers ? formatNumber(t.customers.total) : '—'}
          mainLabel={d.filters.state ? 'user accounts · all states' : 'user accounts'}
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
      {can('spaces.view') && <div id="space-locations" className={styles.mapAnchor} tabIndex={-1}><Suspense fallback={<Card title="Space locations"><MapSkeleton /></Card>}><ActivityMap filters={filters} /></Suspense></div>}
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
        {customerMix && <Card title="Users" description="All accounts">
          <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}><Distribution group={customerMix} variant="strip" label="Users" /></Suspense>
        </Card>}
        {dogMix && <Card title="Dogs" description="By status">
          <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}><Distribution group={dogMix} variant="bars" label="Dogs" /></Suspense>
        </Card>}
        {spaceMix && <Card title="Spaces" description="By listing state">
          <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}><Distribution group={spaceMix} variant="strip" label="Spaces" /></Suspense>
        </Card>}
      </div>
      {d.filters.state ? <p className="text-muted">The state filter does not apply to users and dogs — accounts do not record a state.</p> : null}
      <div className={styles.sectionHead}>
        <div>
          <h2>Month by month</h2>
          <p>{chartLabel ? <>All four charts below show <strong>{chartLabel}</strong>.</> : 'Income, completed bookings, average booking value and commission share.'}</p>
        </div>
        <label className={styles.yearPick}>
          <span>Show these four charts for</span>
          <select className={selectClassName} value={year ?? ''} onChange={(e) => changeYear(Number(e.target.value) || undefined)}>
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
            <div className={styles.chartTotals}>
              <span>
                Commission <strong>{formatMoney(income.totals.commission_cents)}</strong>
              </span>
              <span>
                Sales <strong>{formatMoney(income.totals.sales_cents)}</strong>
              </span>
              <span>
                Bookings <strong>{formatNumber(income.totals.bookings)}</strong>
              </span>
            </div>
            <Suspense fallback={<div className={styles.chart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}>
              <IncomeChart data={months} year={chartLabel} />
            </Suspense>
      </Card>
      {income.booking_trend && <Card title="Completed bookings by month" description={String(chartLabel)}>
        <div className={styles.insightTotal}><strong>{formatNumber(income.totals.bookings)}</strong> completed visits</div>
        {income.totals.bookings ? <div role="img" aria-label={`Completed visits by month in ${chartLabel}. ${income.booking_trend.map(row => row.label + ' ' + formatNumber(row.count)).join(', ')}`}>
          <Suspense fallback={<div className={styles.trendFrame}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}>
          <VisitTrend rows={income.booking_trend} />
        </Suspense></div> : <p className="text-muted">No completed bookings in this period.</p>}
      </Card>}
      <Card title={`Average booking value ${chartLabel}`} description="Sales divided by completed bookings, month by month">
        {hasMonths ? <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}>
          <MonthTrend rows={months} kind="average" />
        </Suspense> : <p className="text-muted">No completed bookings in this period.</p>}
      </Card>
      <Card title={`Commission share of sales ${chartLabel}`} description="Commission as a share of sales, month by month">
        {hasMonths ? <Suspense fallback={<div className={styles.shortChart}><ContentSkeleton shape="chart" label="Loading chart…" /></div>}>
          <MonthTrend rows={months} kind="commission" />
        </Suspense> : <p className="text-muted">No completed bookings in this period.</p>}
      </Card>
      </div>
    </div>
  );
}
