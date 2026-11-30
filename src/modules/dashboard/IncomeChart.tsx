import type { ChartRow } from './api';
import { Area, AreaChart, Cell, Pie, PieChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney, formatNumber } from '@/lib/format';
import styles from './Dashboard.module.css';

export interface IncomePoint {
  name: string;
  Commission: number;
  Sales: number;
  bookings: number;
}

/** Commission and sales per month (dollars on the axis, exact money in the tooltip). */
export default function IncomeChart({ data, year }: { data: IncomePoint[]; year: number }) {
  return (
    <div className={styles.chart} role="img" aria-label={`Bar chart of commission and sales per month in ${year}`}>
      <ResponsiveContainer width="100%" height={235}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border-subtle)" />
          <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} />
          <YAxis tickLine={false} axisLine={false} width={64} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} tickFormatter={(v: number) => `$${formatNumber(v)}`} />
          <Tooltip
            cursor={{ fill: 'var(--color-bg-hover)' }}
            formatter={(value) => formatMoney(Math.round(Number(value) * 100))}
            labelFormatter={(label, payload) => {
              const b = (payload?.[0]?.payload as { bookings?: number } | undefined)?.bookings ?? 0;
              return `${label} ${year} · ${formatNumber(b)} bookings`;
            }}
          />
          {/* Legend words in the text colour; the swatch carries the series (dataviz: text never wears the series colour). */}
          <Legend formatter={(value) => <span style={{ color: 'var(--color-text-secondary)' }}>{value}</span>} />
          <Bar dataKey="Commission" fill="var(--color-chart-commission)" radius={[4, 4, 0, 0]} />
          <Bar dataKey="Sales" fill="var(--color-chart-sales)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const statusColours: Record<string, string> = { upcoming: 'var(--color-info-600)', completed: 'var(--color-brand-500)', cancelled: 'var(--color-danger-700)' };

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
    <ResponsiveContainer width="100%" height={192}><AreaChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border-subtle)" />
      <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }} />
      <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={38} tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }} />
      <Tooltip formatter={value => [formatNumber(Number(value)), 'Completed visits']} />
      <Area type="linear" dataKey="count" stroke="var(--color-chart-sales)" fill="var(--color-chart-sales)" fillOpacity={0.13} strokeWidth={2.5} dot={false} isAnimationActive={false} />
    </AreaChart></ResponsiveContainer>
  </div>;
}
