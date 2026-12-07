import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { spaceKeys, spacesApi } from './api';
import type { CalendarWeek } from './api';
import v from './CalendarViews.module.css';

/** Renders the space's weekly timeline using the opening hours calculated by Node. */
export function WeekTimeline({ week }: { week: CalendarWeek }) {
  return <div className={v.timeline}>
    <div className={v.scale} aria-hidden="true">{['12 am', '6 am', '12 pm', '6 pm', '12 am'].map((label, i) => <span key={i} style={{ left: `${i * 25}%` }}>{label}</span>)}</div>
    <ul className={v.rows}>{week.rows.map(row => <li key={row.day} className={v.row}>
      <span className={v.day}>{row.short}</span>
      <span className={v.track} role="img" aria-label={row.label}>{row.segments.map((segment, i) => <span key={i} className={v.open} style={{ left: `${segment.left}%`, width: `${segment.width}%` }} />)}</span>
      <span className={v.hours}>{row.windows}</span><span className={v.total}>{row.duration}</span>
    </li>)}</ul>
  </div>;
}

/** Displays the selected month and its server-provided booking and closure states. */
export function MonthView({ spaceId, currentMonth }: { spaceId: number; currentMonth: string }) {
  const [month, setMonth] = useState(currentMonth);
  const query = useQuery({ queryKey: spaceKeys.calendarMonth(spaceId, month), queryFn: ({ signal }) => spacesApi.calendarMonth(spaceId, month, signal) });
  const grid = query.data?.grid;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!grid) return <PawLoader layout="section" label="Loading the month…" />;
  return (
    <div className={v.month}>
      <div className={v.monthHead}>
        <Button size="sm" variant="ghost" icon={<ChevronLeft size={16} aria-hidden="true" />} aria-label="Previous month" onClick={() => setMonth(grid.previous_month)} />
        <h3 aria-live="polite">{grid.title}</h3>
        <Button size="sm" variant="ghost" icon={<ChevronRight size={16} aria-hidden="true" />} aria-label="Next month" onClick={() => setMonth(grid.next_month)} />
        {month !== grid.this_month && <Button size="sm" variant="secondary" onClick={() => setMonth(grid.this_month)}>This month</Button>}
      </div>
      <div className={v.grid} role="grid" aria-label={grid.title}>
        <div role="row" className={v.gridRow}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d} className={v.weekday} role="columnheader">{d}</span>)}</div>
        {grid.weeks.map((week, i) => <div key={i} role="row" className={v.gridRow}>{week.map((d, j) => d ? (
          <span key={d.date} role="gridcell" aria-label={d.label} title={d.label}
            className={[v.cell, d.closed && v.cellClosed, d.blocked && v.cellBlocked, d.partial && v.cellPartial, d.past && v.cellPast, d.today && v.cellToday].filter(Boolean).join(' ')}>
            <span className={v.num}>{d.day}</span>{d.tag && <span className={v.tag}>{d.tag}</span>}{d.booked > 0 && <span className={v.booked}>{d.booked}</span>}
          </span>
        ) : <span key={j} role="gridcell" />)}</div>)}
      </div>
      <ul className={v.legend} aria-label="What the colours mean">
        <li>
          <span className={`${v.swatch} ${v.cell}`} /> Open
        </li>
        <li>
          <span className={`${v.swatch} ${v.cellPartial}`} /> Some hours blocked
        </li>
        <li>
          <span className={`${v.swatch} ${v.cellBlocked}`} /> Blocked all day
        </li>
        <li>
          <span className={`${v.swatch} ${v.cellClosed}`} /> Closed / not open yet
        </li>
        <li>
          <span className={v.booked}>3</span> Bookings that day
        </li>
      </ul>
    </div>
  );
}
