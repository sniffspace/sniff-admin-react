import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney, formatNumber } from '@/lib/format';
import styles from './Dashboard.module.css';
import { axisMoney, axisTick, crosshair, grid, hoverBand, tooltipCard, tooltipItem, tooltipLabel } from './chartTheme';

import type { ChartRow, MetricGroup, MonthPoint } from './api';

const colours: Record<string, string> = {
  verified: 'var(--color-chart-1)', unverified: 'var(--color-chart-3)', live: 'var(--color-chart-1)',
  not_live: 'var(--color-chart-3)', drafts: 'var(--color-chart-5)', active: 'var(--color-chart-1)',
  suspended: 'var(--color-chart-3)', inactive: 'var(--color-chart-5)', other: 'var(--color-chart-4)',
  upcoming: 'var(--color-chart-2)', completed: 'var(--color-chart-1)', cancelled: 'var(--color-chart-6)',
};

/** Displays the API's count and share as a proportional strip or individually labelled status bars. */
export function Distribution({ group, variant, label }: { group: MetricGroup; variant: 'strip' | 'bars'; label: string }) {
  return <div className={styles.distribution}>
    <p className={styles.distributionTotal}><strong>{formatNumber(group.total)}</strong> {label}</p>
    {variant === 'strip' && <div className={styles.splitBar} aria-hidden="true">
      {group.rows.map(row => <span key={row.key} style={{ width: row.percent + '%', background: colours[row.key] }} />)}
    </div>}
    <ul aria-label={label} className={styles.statusList}>{group.rows.map(row => <li key={row.key}>
      <div><i aria-hidden="true" style={{ background: colours[row.key] }} /><span>{row.label}</span>
        <strong>{formatNumber(row.count)}</strong><small>{row.percent}%</small></div>
      {variant === 'bars' && <div aria-hidden="true" className={styles.meterTrack}><span style={{ width: row.percent + '%', background: colours[row.key] }} /></div>}
    </li>)}</ul>
  </div>;
}

/**
 * A plain column per part, for a set whose parts are counted rather than shared
 * out of a whole - so a donut would misread them as slices of one number.
 *
 * @param {object} props - The parts to show.
 * @returns {JSX.Element} The columns.
 */
export function MixBars({ rows }: { rows: (ChartRow & {key: string})[] }) {
  return (
    <div className={styles.shortChart}>
      <ResponsiveContainer width="100%" height={196}>
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="28%">
          <CartesianGrid {...grid} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} interval={0} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={44} tick={axisTick} />
          <Tooltip cursor={hoverBand} contentStyle={tooltipCard} labelStyle={tooltipLabel} itemStyle={tooltipItem} formatter={(value) => [formatNumber(Number(value)), 'Bookings']} />
          <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false}>
            {rows.map((row) => (
              <Cell key={row.key} fill={colours[row.key]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}


/** Shows a monthly financial series with exact values in its accompanying table. */
export function MonthTrend({ rows, kind }: { rows: MonthPoint[]; kind: 'average' | 'commission' }) {
  const key = kind === 'average' ? 'average_cents' : 'commission_share';
  const print = (n: number) => kind === 'average' ? formatMoney(n) : n + '%';
  return <div className={styles.shortChart}>
    <div aria-hidden="true"><ResponsiveContainer width="100%" height={184}>
      <LineChart accessibilityLayer={false} data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
        <CartesianGrid {...grid} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} />
        <YAxis width={66} tickLine={false} axisLine={false} tickFormatter={kind === 'average' ? axisMoney : print} tick={axisTick} />
        <Tooltip cursor={crosshair} contentStyle={tooltipCard} labelStyle={tooltipLabel} itemStyle={tooltipItem} formatter={v => [print(Number(v)), kind === 'average' ? 'Average booking' : 'Share of sales']} />
        <Line type="linear" dataKey={key} stroke={kind === 'average' ? 'var(--color-chart-2)' : 'var(--color-chart-4)'}
          strokeWidth={2} dot={{ r: 4, strokeWidth: 0, fill: kind === 'average' ? 'var(--color-chart-2)' : 'var(--color-chart-4)' }}
          activeDot={{ r: 5, stroke: 'var(--color-bg-surface)', strokeWidth: 2 }} connectNulls={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer></div>
    <details className={styles.chartDetails}><summary>Monthly figures</summary>
      <table><caption className="visually-hidden">{kind === 'average' ? 'Average booking value' : 'Commission and sales'} by month</caption>
        <thead><tr><th scope="col">Month</th><th scope="col">{kind === 'average' ? 'Visits' : 'Commission'}</th><th scope="col">Sales</th><th scope="col">{kind === 'average' ? 'Average' : 'Share'}</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{kind === 'average' ? formatNumber(row.bookings) : formatMoney(row.commission_cents)}</td><td>{formatMoney(row.sales_cents)}</td><td>{row[key] === null ? '—' : print(row[key])}</td></tr>)}</tbody>
      </table>
    </details>
  </div>;
}

/** One measure, read for this period and for the one before it. */
export interface ComparePoint {
  name: string;
  current: number;
  previous: number;
}

/**
 * This period beside the one before it. Commission and sales are both money but
 * of very different size, so each gets its own small chart rather than one axis
 * that would flatten the smaller of the two (dataviz: never two scales in one plot).
 *
 * @param {object} props - The measures, and the words for the two periods.
 * @returns {JSX.Element} One small chart per measure, with a shared key.
 */
export function MoneyCompare({ rows, currentLabel, previousLabel }: { rows: ComparePoint[]; currentLabel: string; previousLabel: string }) {
  return (
    <div>
      <div className={styles.comparePair}>
        {rows.map((row) => (
          <figure key={row.name} className={styles.compareOne}>
            <figcaption>{row.name}</figcaption>
            <div className={styles.compareChart}>
              <ResponsiveContainer width="100%" height={162}>
                <BarChart
                  data={[{ name: currentLabel, value: row.current }, { name: previousLabel, value: row.previous }]}
                  margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
                  barCategoryGap="30%"
                >
                  <CartesianGrid {...grid} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} interval={0} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={62}
                    tick={axisTick}
                    tickFormatter={axisMoney}
                  />
                  <Tooltip cursor={hoverBand} contentStyle={tooltipCard} labelStyle={tooltipLabel} itemStyle={tooltipItem} formatter={(value) => [formatMoney(Number(value)), row.name]} />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false}>
                    <Cell fill="var(--color-chart-1)" />
                    <Cell fill="var(--color-chart-5)" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </figure>
        ))}
      </div>
      {/* The key, once for both charts: the column colour alone never says which period. */}
      <ul className={styles.compareKey}>
        <li><i aria-hidden="true" style={{ background: 'var(--color-chart-1)' }} />{currentLabel}</li>
        <li><i aria-hidden="true" style={{ background: 'var(--color-chart-5)' }} />{previousLabel}</li>
      </ul>
    </div>
  );
}
