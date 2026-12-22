import type { ChartRow, MonthPoint, MonthlyIncome } from './api';
import { Area, AreaChart, Cell, Pie, PieChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney, formatNumber } from '@/lib/format';
import styles from './Dashboard.module.css';
import { axisMoney, axisTick, crosshair, grid, hoverBand, tooltipCard, tooltipItem, tooltipLabel } from './chartTheme';
import overviewStyles from './Overview.module.css';

const compactDollars = new Intl.NumberFormat('en-AU', { notation: 'compact', style: 'currency', currency: 'AUD', maximumFractionDigits: 1 });

/**
 * Charts the server's monthly figures with dollars on the left and bookings on the right.
 *
 * @param props - The year and one point for each server-provided month.
 * @returns A grouped bar chart with an accessible summary of every value.
 */
export function OverviewIncomeChart({ rows, scope }: { rows: MonthlyIncome[]; scope: string }) {
  const description = rows.map(row => [
    row.label, 'gross income ' + formatMoney(row.sales_cents), 'SS fee ' + formatMoney(row.commission_cents),
    'guest processing fee ' + formatMoney(row.processing_cents), formatNumber(row.bookings) + ' bookings',
  ].join(', ')).join('. ');
  return <div className={overviewStyles.plot} role="img" aria-label={`Income, ${scope}. ${description}`}>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ left: 0, top: 8, right: 0, bottom: 0 }} barCategoryGap="14%" barGap={1}>
        <CartesianGrid {...grid} />
        <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval="equidistantPreserveStart" minTickGap={4} />
        <YAxis yAxisId="dollars" tick={axisTick} tickLine={false} axisLine={false} width={52}
          tickFormatter={cents => compactDollars.format(Number(cents) / 100)} />
        <YAxis yAxisId="bookings" orientation="right" allowDecimals={false} tickLine={false} width={40}
          tick={axisTick} axisLine={false} tickFormatter={formatNumber} />
        <Tooltip cursor={hoverBand} contentStyle={tooltipCard} labelStyle={tooltipLabel} itemStyle={tooltipItem}
          formatter={(value, name) => name === 'Bookings' ? formatNumber(Number(value)) : formatMoney(Number(value))} />
        <Bar yAxisId="dollars" dataKey="sales_cents" name="Gross income" fill="var(--color-chart-1)" radius={[2, 2, 0, 0]} maxBarSize={18} isAnimationActive={false} />
        <Bar yAxisId="dollars" dataKey="commission_cents" name="SS fee" fill="var(--color-chart-2)" radius={[2, 2, 0, 0]} maxBarSize={18} isAnimationActive={false} />
        <Bar yAxisId="dollars" dataKey="processing_cents" name="Guest processing fee" fill="var(--color-chart-3)" radius={[2, 2, 0, 0]} maxBarSize={18} isAnimationActive={false} />
        <Bar yAxisId="bookings" dataKey="bookings" name="Bookings" fill="var(--color-chart-4)" radius={[2, 2, 0, 0]} maxBarSize={18} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  </div>;
}

/** Commission and sales per month (dollars on the axis, exact money in the tooltip). */
export default function IncomeChart({ data, year }: { data: MonthPoint[]; year: number | string }) {
  return (
    <div className={styles.chart} role="img" aria-label={`Bar chart of commission and sales per month in ${year}`}>
      <ResponsiveContainer width="100%" height={235}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barGap={2} barCategoryGap="24%">
          <CartesianGrid {...grid} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} />
          <YAxis tickLine={false} axisLine={false} width={64} tick={axisTick} tickFormatter={axisMoney} />
          <Tooltip
            cursor={hoverBand} contentStyle={tooltipCard} labelStyle={tooltipLabel} itemStyle={tooltipItem}
            formatter={(value) => formatMoney(Number(value))}
            labelFormatter={(label, payload) => {
              const b = (payload?.[0]?.payload as { bookings?: number } | undefined)?.bookings ?? 0;
              return `${label} ${year} · ${formatNumber(b)} bookings`;
            }}
          />
          {/* Legend words in the text colour; the swatch carries the series (dataviz: text never wears the series colour). */}
          <Legend iconType="circle" iconSize={8} formatter={(value) => <span style={{ color: 'var(--color-text-secondary)' }}>{value}</span>} />
          <Bar name="Commission" dataKey="commission_cents" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
          <Bar name="Sales" dataKey="sales_cents" fill="var(--color-chart-2)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* The same three colours the status bars lower on the page use, so one status is one colour everywhere. */
const statusColours: Record<string, string> = { upcoming: 'var(--color-chart-2)', completed: 'var(--color-chart-1)', cancelled: 'var(--color-chart-6)' };

export function StatusChart({ rows }: { rows: (ChartRow & { key: string })[] }) {
  return <ResponsiveContainer width="100%" height="100%"><PieChart>
    <Pie data={rows} dataKey="count" nameKey="label" innerRadius="73%" outerRadius="97%" startAngle={90} endAngle={-270}
      stroke="var(--color-bg-surface)" strokeWidth={2} isAnimationActive={false}>
      {rows.map(row => <Cell key={row.key} fill={statusColours[row.key]} />)}
    </Pie>
  </PieChart></ResponsiveContainer>;
}

export function VisitTrend({ rows }: { rows: ChartRow[] }) {
  return <div className={styles.trendFrame} aria-hidden="true">
    <ResponsiveContainer width="100%" height={192}><AreaChart accessibilityLayer={false} data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
      <CartesianGrid {...grid} />
      <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} />
      <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={38} tick={axisTick} />
      <Tooltip cursor={crosshair} contentStyle={tooltipCard} labelStyle={tooltipLabel} itemStyle={tooltipItem} formatter={value => [formatNumber(Number(value)), 'Completed visits']} />
      {/* Completed visits wear the "completed" colour used by every other chart on the page. */}
      <Area type="linear" dataKey="count" stroke="var(--color-chart-1)" fill="var(--color-chart-1)" fillOpacity={0.1} strokeWidth={2}
        dot={false} activeDot={{ r: 4, stroke: 'var(--color-bg-surface)', strokeWidth: 2 }} isAnimationActive={false} />
    </AreaChart></ResponsiveContainer>
  </div>;
}
