import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, CircleAlert, CircleDollarSign, Info } from 'lucide-react';
import { ContentSkeleton, ErrorState } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { formatMoney, formatNumber, pluralise } from '@/lib/format';
import type { DashboardIncome, DashboardOverview, DashboardSummary } from './api';
import { periodName, withinPeriod } from './overviewFormat';
import styles from './Overview.module.css';

const IncomeChart = lazy(() => import('./IncomeChart').then(module => ({ default: module.OverviewIncomeChart })));

interface OverviewProps {
  dashboard: DashboardSummary;
  overview: DashboardOverview;
  income?: DashboardIncome;
  error: Error | null;
  retry: () => void;
}

type SummaryProps = Pick<OverviewProps, 'dashboard' | 'overview'>;

/**
 * Presents the change supplied by Node, including a missing comparison baseline.
 *
 * @param props - Signed percentage and the comparison period.
 * @returns A labelled trend indicator.
 */
function Change({ value, label }: { value: number | null; label: string }) {
  if (value == null) return <span>No comparison</span>;
  const direction = value > 0 ? 'Up' : value < 0 ? 'Down' : 'Unchanged';
  return <span className={styles.pill} data-tone={value > 0 ? 'good' : value < 0 ? 'bad' : undefined}>
    <span aria-hidden="true">{value > 0 ? '▲' : value < 0 ? '▼' : '–'}</span>
    <span className="visually-hidden">{direction}</span> {formatNumber(Math.abs(value))}% vs {label}
  </span>;
}

/**
 * Displays the five headline values with their date and geographic scopes.
 *
 * @param props - Server totals, errors and comparisons.
 * @returns The accessible dashboard metrics.
 */
function Metrics({ dashboard, overview }: SummaryProps) {
  const { filters, compared_with: before, tiles: t, errors } = dashboard;
  const month = periodName(filters.period, filters.from);
  const comparison = filters.period === 'custom' ? 'previous period' : filters.period === 'last_7_days' || filters.period === 'last_30_days'
    ? periodName(filters.period, before.from, true).replace('Last', 'previous') : periodName(filters.period, before.from);
  /* A running total cannot shrink to a week, so each one also says what the chosen period brought in. */
  const added = (count: number | undefined, word: string) => count == null ? null :
    <span>{`${formatNumber(count)} ${word} ${withinPeriod(filters.period, filters.from)}`}</span>;
  const cards = [
    { label: 'Total users', number: t.customers?.total, error: errors.customers,
      note: <>{added(t.customers?.joined_in_period, 'joined')}<Change value={overview.users_change} label={comparison} /></> },
    { label: 'Verified', number: t.customers?.verified, error: errors.customers,
      note: formatNumber(t.customers?.unverified) + ' unverified' },
    { label: 'Registered dogs', number: t.dogs?.total, error: errors.dogs,
      note: <>{added(t.dogs?.added_in_period, 'added')}{overview.suspension_due == null ? 'Suspension count unavailable' :
        <span className={styles.pill} data-tone={overview.suspension_due ? 'warn' : undefined}>
          {formatNumber(overview.suspension_due)} suspension due
        </span>}</> },
    { label: 'Active spaces', number: t.spaces?.live, error: errors.spaces,
      note: <>{added(t.spaces?.added_in_period, 'added')}<span>{`${formatNumber(t.spaces?.not_live)} inactive · ${formatNumber(t.spaces?.total)} total`}</span></> },
    { label: `Bookings (${month})`, number: t.money?.current.bookings, error: errors.money,
      note: <Change value={overview.bookings_change} label={comparison} /> },
  ];
  return <section aria-label="Key figures" className={styles.metrics}>
    {cards.map(card => <div className={styles.metric} key={card.label}>
      <h2>{card.label}</h2>
      {card.error ? <span className={styles.error}>{card.error}</span> : <>
        <strong>{formatNumber(card.number)}</strong><div>{card.note}</div>
      </>}
    </div>)}
  </section>;
}

/**
 * Formats money in the direction it moves, preserving zeroes and unknown values.
 *
 * @param cents - The recorded amount in cents.
 * @param sign - The server field's accounting direction.
 * @returns The amount with its sign, or an explicit unavailable label.
 */
function amount(cents: number | null, sign = ''): string {
  if (cents == null) return 'Unavailable';
  return (cents > 0 ? sign : '') + formatMoney(cents);
}

/**
 * Shows the calculated bank balance and period movements without inferring gateway fees.
 *
 * @param props - Current authorised financial overview and any partial errors.
 * @returns A balance card linked to the ledger, and the revenue breakdown.
 */
function Finance({ dashboard, overview }: SummaryProps) {
  const { bank, flow } = overview;
  const { filters, errors } = dashboard;
  const period = periodName(filters.period, filters.from);
  const movements = flow ? [
    { label: `Gross sales (${pluralise(flow.bookings, 'booking')})`, value: amount(flow.sales_cents) },
    { label: 'Host earnings', value: amount(flow.host_cents, '−') },
    { label: 'SniffSpace fee', value: amount(flow.commission_cents), tone: 'good' },
    { label: 'Guest processing fee', value: amount(flow.processing_cents, '+'), tone: 'good' },
    { label: 'Stripe fees', value: amount(flow.stripe_cents, '−'), tone: flow.stripe_cents ? 'bad' : undefined },
    { label: 'PayPal fees', value: amount(flow.paypal_cents, '−'), tone: flow.paypal_cents ? 'bad' : undefined },
    { label: 'Net SS profit (after gateway fees)', value: amount(flow.net_cents),
      tone: flow.net_cents == null ? undefined : flow.net_cents < 0 ? 'bad' : 'good' },
  ] : [];
  return <div className={styles.stack}>
    <section className={styles.bank} aria-label="SniffSpace Bank">
      <div className={styles.heading}>
        <h2>SniffSpace Bank · balance</h2>
        <Link to="/finance/ss-bank">SS Bank <ArrowUpRight size={14} aria-hidden="true" /></Link>
      </div>
      {bank ? <>
        <strong className={styles.balance}>{formatMoney(bank.balance_cents)}</strong>
        <p>Calculated balance · All time · All states</p>
        <dl className={styles.totals}>
          <div><dt>Credits in ({period})</dt><dd>{amount(bank.credits_cents, '+')}</dd></div>
          <div><dt>Refunds out</dt><dd>{amount(bank.refunds_cents, '−')}</dd></div>
          <div><dt>Admin credits</dt><dd>{amount(bank.admin_credits_cents, '−')}</dd></div>
        </dl>
      </> : <p>{errors.bank || 'The bank balance is unavailable.'}</p>}
    </section>
    <section className={styles.card} aria-labelledby="dashboard-flow">
      <h2 id="dashboard-flow">Revenue flow · {periodName(filters.period, filters.from, true)}</h2>
      {flow ? <dl className={styles.flow}>{movements.map(row => <div key={row.label}>
        <dt>{row.label}</dt><dd data-tone={row.tone}>{row.value}</dd>
      </div>)}</dl> : <p className={styles.error}>{errors.money || 'Revenue figures are unavailable.'}</p>}
    </section>
  </div>;
}

/**
 * Matches the authorised overview grid before the first summary arrives.
 *
 * @returns A single loading announcement and decorative cards with no placeholder amounts.
 */
export function OverviewSkeleton() {
  const { can } = useAuth();
  return <div role="status" aria-busy="true" data-skeleton="dashboard" className={styles.overview}>
    <span className="visually-hidden">Loading the dashboard…</span>
    <div className={styles.metrics}>
      {Array.from({ length: 5 }, (_, index) => <div className={styles.metric} key={index}>
        <ContentSkeleton shape="metric" />
      </div>)}
    </div>
    <div className={styles.finances}>
      <div className={`${styles.card} ${styles.income}`}>
        <ContentSkeleton shape="messages" />
        <ContentSkeleton shape="chart" />
      </div>
      {can('finance.view') && <div className={styles.stack}>
        <div className={styles.card}><ContentSkeleton shape="messages" /></div>
        <div className={styles.card}><ContentSkeleton shape="records" /></div>
      </div>}
    </div>
    <div className={styles.bottom}>
      <div className={styles.card}><ContentSkeleton shape="records" /></div>
      {can('bookings.view') && <div className={styles.card}><ContentSkeleton shape="records" /></div>}
    </div>
  </div>;
}

/**
 * Draws the income of the chosen period, by day or by month as the server grouped it.
 *
 * @param props - The period's income and the retry state of its request.
 * @returns The income chart and its totals, or the loading, empty or error state.
 */
function PeriodIncome({ income, error, retry }: Pick<OverviewProps, 'income' | 'error' | 'retry'>) {
  const scope = income?.scope_label ?? String(income?.year ?? '');
  return <section className={`${styles.card} ${styles.income}`} aria-labelledby="dashboard-income">
    <div className={styles.heading}>
      <h2 id="dashboard-income">Income</h2><span>{scope}</span>
    </div>
    {error ? <ErrorState error={error} onRetry={retry} compact /> : !income ? <ContentSkeleton shape="chart" /> : <>
      <div className={styles.legend}>
        <span>Gross income</span><span>SS fee</span><span>Guest processing fee</span><span>Bookings (right axis)</span>
      </div>
      {income.totals.bookings && income.chart_months?.length ?
        <Suspense fallback={<ContentSkeleton shape="chart" />}>
          <IncomeChart rows={income.chart_months} scope={scope} />
        </Suspense> : <p>No completed bookings in this period.</p>}
      <dl className={styles.totals}>
        <div><dt>Gross income</dt><dd>{formatMoney(income.totals.sales_cents)}</dd></div>
        <div><dt>SS fees</dt><dd>{formatMoney(income.totals.commission_cents)}</dd></div>
        <div><dt>Guest processing fees</dt><dd>{formatMoney(income.totals.processing_cents)}</dd></div>
      </dl>
    </>}
  </section>;
}

/**
 * Lists only recorded conditions and calls out any checks that could not run.
 *
 * @param props - The affected counts, server errors and permissions.
 * @returns The attention list or an explicit empty result.
 */
function Attention({ dashboard, overview }: SummaryProps) {
  const { can } = useAuth();
  const { tiles, errors } = dashboard;
  const unverified = tiles.customers?.unverified;
  const inactive = tiles.spaces?.not_live;
  const missing = can('finance.view') ? overview.missing_bank_hosts : null;
  const due = overview.suspension_due;
  const alerts = [
    { count: due, message: pluralise(due ?? 0, 'dog profile') + ' due for suspension this month', icon: CircleAlert, tone: 'bad', when: 'Urgent', error: errors.dogs },
    { count: unverified, message: pluralise(unverified ?? 0, 'unverified user profile') + ' pending', icon: CircleAlert, tone: 'warn', when: 'Ongoing', error: errors.customers },
    { count: missing, message: pluralise(missing ?? 0, 'host') + ' missing bank details', icon: CircleDollarSign, tone: 'warn', when: 'This month', error: can('finance.view') && errors.missing_bank_hosts },
    { count: inactive, message: pluralise(inactive ?? 0, 'inactive space'), icon: Info, tone: 'info', when: 'Review', error: errors.spaces },
  ].filter(row => row.count || row.error);
  return <section className={styles.card} aria-labelledby="dashboard-attention">
    <h2 id="dashboard-attention">Needs attention</h2>
    {alerts.length ? <ul className={styles.alerts}>
      {alerts.map(({ message, icon: Icon, tone, when, error }) => <li key={message} data-tone={tone}>
        <Icon size={16} aria-hidden="true" /> <span>{error || message}</span><small>{error ? 'Unavailable' : when}</small>
      </li>)}
    </ul> : <p>No items need attention.</p>}
  </section>;
}

/**
 * Links the latest authorised bookings to their existing detail screens.
 *
 * @param props - Up to five rows from the selected reporting scope.
 * @returns The booking table, its empty state or a server message.
 */
function RecentBookings({ dashboard, overview }: SummaryProps) {
  const rows = overview.recent_bookings;
  return <section className={`${styles.card} ${styles.bookings}`}>
    <div className={styles.heading}>
      <h2 id="dashboard-bookings">Recent bookings</h2>{!!rows?.length && <span>Last {rows.length}</span>}
    </div>
    {!rows ? <p className={styles.error}>{dashboard.errors.recent_bookings || 'Recent bookings are unavailable.'}</p> :
      !rows.length ? <p>No recent bookings in this period.</p> :
        <table aria-labelledby="dashboard-bookings">
          <thead><tr>{['Ref', 'Space', 'Amount', 'Via', 'Status'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}>
            <td><Link to={'/bookings/' + row.id}>#{row.reference}</Link></td>
            <td>{row.space} {row.state}</td>
            <td>{formatMoney(row.amount_cents)}</td>
            <td>{row.via}</td>
            <td><span className={styles.pill} data-status={row.status}>{row.status}</span></td>
          </tr>)}</tbody>
        </table>}
  </section>;
}

/**
 * Renders the dashboard overview without fetching any individual account or booking data.
 *
 * @param props - Both server reports, with independent chart loading and retry states.
 * @returns The dashboard's headline figures, finance, alerts and recent bookings.
 */
export function Overview({ dashboard, overview, income, error, retry }: OverviewProps) {
  const { can } = useAuth();
  const { filters } = dashboard;
  return <div className={styles.overview}>
    {filters.state && <p className={styles.scope}>
      <strong>{filters.state}</strong> · Spaces, bookings and income only. Users, dogs and bank figures cover all states.
    </p>}
    <Metrics dashboard={dashboard} overview={overview} />
    <div className={styles.finances}>
      <PeriodIncome income={income} error={error} retry={retry} />
      {can('finance.view') && <Finance dashboard={dashboard} overview={overview} />}
    </div>
    <div className={styles.bottom}>
      <Attention dashboard={dashboard} overview={overview} />
      {can('bookings.view') && <RecentBookings dashboard={dashboard} overview={overview} />}
    </div>
  </div>;
}
