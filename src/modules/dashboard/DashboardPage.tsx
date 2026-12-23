import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, RefreshCw, RotateCcw } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { Button, Card, selectClassName } from '@/components/ui';
import { ErrorState } from '@/components/common/States';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { formatDay, formatRelative } from '@/lib/format';
import { dashboardApi, type Period, type SummaryQuery } from './api';
import { DashboardToolbar } from './DashboardToolbar';
import { Overview, OverviewSkeleton } from './Overview';
import styles from './Dashboard.module.css';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/* The periods the server accepts (dashboard.helper PERIODS); anything else in the address is not sent. */
const PERIODS = new Set<Period>(['last_7_days', 'this_month', 'last_month', 'last_30_days', 'this_quarter', 'this_year', 'custom']);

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

/**
 * Connects URL filters to the dashboard overview.
 *
 * @returns The authorised dashboard with its filter and refresh controls.
 */
export default function DashboardPage() {
  const { can, user } = useAuth();
  const queryClient = useQueryClient();
  const f = useDashboardFilters();
  const [filtersOpen, setFiltersOpen] = useState(f.period === 'custom');
  const selectPeriod = (period: Period) => f.update({
    period: period === 'this_month' ? undefined : period, from: undefined, to: undefined, year: undefined,
  });
  const access = [user?.id, can('finance.view'), can('bookings.view')];
  const summaryKey = ['dashboard', f.query, access];

  useEffect(() => {
    document.title = 'Dashboard · SniffSpace Admin';
  }, []);

  const summary = useQuery({
    queryKey: summaryKey,
    queryFn: ({ signal }) => dashboardApi.summary(f.query, signal),
    enabled: f.customReady,
    staleTime: 60_000,
  });

  const d = summary.data;
  /* The income card answers the same filter as every other figure. A saved address may still name a whole year. */
  const incomeQuery = f.year ? { year: f.year, state: f.state || undefined } : f.query;
  const incomeKey = ['dashboard-income', incomeQuery, access];
  const income = useQuery({
    queryKey: incomeKey,
    queryFn: ({ signal }) => dashboardApi.income(incomeQuery, signal),
    enabled: f.customReady || Boolean(f.year),
    staleTime: 60_000,
  });
  const refresh = async () => {
    await Promise.all([
      queryClient.fetchQuery({ queryKey: summaryKey, staleTime: 0, queryFn: ({ signal }) => dashboardApi.summary({ ...f.query, refresh: '1' }, signal) }),
      queryClient.fetchQuery({
        queryKey: incomeKey,
        staleTime: 0, queryFn: ({ signal }) => dashboardApi.income({ ...incomeQuery, refresh: '1' }, signal),
      }),
    ]).catch(() => undefined);
  };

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
  const periodLabel = d ? (d.filters.from === d.filters.to ? formatDay(d.filters.from) : `${formatDay(d.filters.from)} – ${formatDay(d.filters.to)}`) : '';
  const compareLabel = d ? `${formatDay(d.compared_with.from)} – ${formatDay(d.compared_with.to)}` : '';

  return (
    <div className={styles.dashboard}>
      <h1 className="visually-hidden">Dashboard</h1>
      <DashboardToolbar summary={d} period={f.period} periods={options?.periods}
        changePeriod={selectPeriod} disabled={!f.customReady} failed={summary.isError}
        busy={summary.isFetching || income.isFetching}
        filtersOpen={filtersOpen} toggleFilters={() => setFiltersOpen(open => !open)}
      />
      {filtersOpen && <form noValidate className={styles.filters} onSubmit={(e) => e.preventDefault()} aria-label="Dashboard filters">
        <div className={styles.filterFields}>
        <label className={styles.filter}>
          <span id="dashboard-period-label">Period</span>
          <select aria-labelledby="dashboard-period-label" className={selectClassName} value={f.period} onChange={(e) => selectPeriod(e.target.value as Period)}>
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
        <Button type="button" variant="ghost" size="sm" icon={<RefreshCw size={14} aria-hidden="true" />}
          onClick={() => void refresh()} loading={summary.isFetching || income.isFetching} disabled={!f.customReady}
          title={d ? 'Updated ' + formatRelative(d.generated_at) : undefined}>Refresh</Button>
        <Button type="button" variant="ghost" size="sm" icon={<RotateCcw size={14} aria-hidden="true" />} disabled={f.period === 'this_month' && !f.state && !f.year && !f.from && !f.to}
          onClick={() => f.update({ period: undefined, from: undefined, to: undefined, state: undefined, year: undefined })}>Reset filters</Button>
        </div>
      </form>}
      {filterOptions.error && !options && <ErrorState error={filterOptions.error} onRetry={() => void filterOptions.refetch()} compact />}
      {!f.customReady ? (
        <Card>
          <p className="text-muted">Choose a start and end date, then Apply.</p>
        </Card>
      ) : summary.error ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      ) : !d || !t ? (
        <OverviewSkeleton />
      ) : d.overview ? (
        <Overview dashboard={d} overview={d.overview} income={income.data} error={income.error} retry={() => void income.refetch()} />
      ) : <ErrorState error={new Error('Dashboard figures are unavailable.')} onRetry={() => void summary.refetch()} />}
    </div>
  );
}
