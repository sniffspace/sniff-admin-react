import type { ChartRow, MonthPoint } from './api';
import { Area, AreaChart, Cell, Pie, PieChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney, formatNumber } from '@/lib/format';
import styles from './Dashboard.module.css';
import { axisMoney, axisTick, crosshair, grid, hoverBand, tooltipCard, tooltipItem, tooltipLabel } from './chartTheme';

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
