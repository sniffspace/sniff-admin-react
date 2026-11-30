import { formatDay } from '@/lib/format';
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui';
import { spaceKeys, spacesApi } from './api';
import type { CalendarEntry } from './api';
import v from './CalendarViews.module.css';

export const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];
export type Opening = { from: string; to: string };
export type WeekPlan = Record<WeekDay, Opening[]>;

const minutesOf = (label: string) => {
  const m = String(label ?? '')
    .trim()
    .toUpperCase()
    .match(/^0?(\d{1,2}):(\d{2})\s?(AM|PM)$/);
  if (!m) return null;
  return ((Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
};
const hoursText = (mins: number) => (mins % 60 ? `${(mins / 60).toFixed(1)} h` : `${mins / 60} h`);

/** The week as bars on a 24-hour track: open hours in green, so gaps and long days are seen at a glance. */
export function WeekTimeline({ week }: { week: WeekPlan }) {
  return (
    <div className={v.timeline}>
      <div className={v.scale} aria-hidden="true">
        {['12 am', '6 am', '12 pm', '6 pm', '12 am'].map((t, i) => (
          <span key={i} style={{ left: `${i * 25}%` }}>
            {t}
          </span>
        ))}
      </div>
      <ul className={v.rows}>
        {WEEK_DAYS.map((d) => {
          const spans = week[d]
            .map((w) => ({ a: minutesOf(w.from), b: minutesOf(w.to), w }))
            .filter((x): x is { a: number; b: number; w: Opening } => x.a !== null && x.b !== null);
          const total = spans.reduce((n, x) => n + (x.b > x.a ? x.b - x.a : 1440 - x.a + x.b), 0);
          return (
            <li key={d} className={v.row}>
              <span className={v.day}>{d.slice(0, 3)}</span>
              <span className={v.track} role="img" aria-label={spans.length ? `${d}: open ${week[d].map((w) => `${w.from} to ${w.to}`).join(', ')}` : `${d}: closed`}>
                {spans.map((x, i) =>
                  x.b > x.a ? (
                    <span key={i} className={v.open} style={{ left: `${(x.a / 1440) * 100}%`, width: `${((x.b - x.a) / 1440) * 100}%` }} />
                  ) : (
                    /* an opening past midnight continues at the start of the track */
                    <span key={i}>
                      <span className={v.open} style={{ left: `${(x.a / 1440) * 100}%`, right: 0 }} />
                      <span className={v.open} style={{ left: 0, width: `${(x.b / 1440) * 100}%` }} />
                    </span>
                  ),
                )}
              </span>
              <span className={v.hours}>{spans.length ? `${week[d].map((w) => `${w.from}–${w.to}`).join(', ')}` : <span className={v.closed}>Closed</span>}</span>
              <span className={v.total}>{spans.length ? hoursText(total) : ''}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* Does a stored block cover this day? (single day, a range, or every week from its day) */
const covers = (e: CalendarEntry, day: string, weekdayOf: (d: string) => number) => {
  const first = String(e.start_date || e.specialdate || '').slice(0, 10);
  if (String(e.allday) === '2') return day >= first && weekdayOf(day) === weekdayOf(first);
  const last = Number(e.issingleday) === 0 && e.end_date ? String(e.end_date).slice(0, 10) : String(e.specialdate || first).slice(0, 10);
  return day >= first && day <= last;
};

/**
 * One month at a glance, as guests meet it: closed weekdays, blocked days and hours,
 * days before the first available date, and how many bookings each day holds.
 */
export function MonthView({ spaceId, week, blocks, today, firstAvailable }: { spaceId: number; week: WeekPlan; blocks: CalendarEntry[]; today: string; firstAvailable: string | null }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const counts = useQuery({ queryKey: spaceKeys.calendarMonth(spaceId, month), queryFn: ({ signal }) => spacesApi.calendarMonth(spaceId, month, signal), placeholderData: keepPreviousData });
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const weekdayOf = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
  const byDay = new Map((counts.data?.days ?? []).map((x) => [x.date, x]));
  const shift = (by: number) => {
    const d = new Date(Date.UTC(y, m - 1 + by, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  const title = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div className={v.month}>
      <div className={v.monthHead}>
        <Button size="sm" variant="ghost" icon={<ChevronLeft size={16} aria-hidden="true" />} aria-label="Previous month" onClick={() => shift(-1)} />
        <h3 aria-live="polite">{title}</h3>
        <Button size="sm" variant="ghost" icon={<ChevronRight size={16} aria-hidden="true" />} aria-label="Next month" onClick={() => shift(1)} />
        {month !== today.slice(0, 7) ? (
          <Button size="sm" variant="secondary" onClick={() => setMonth(today.slice(0, 7))}>
            This month
          </Button>
        ) : null}
      </div>
      <div className={v.grid} role="grid" aria-label={title}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <span key={d} className={v.weekday} role="columnheader">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, '0')}`;
          const wd = WEEK_DAYS[(weekdayOf(day) + 6) % 7]!;
          const open = week[wd].length > 0;
          const hits = blocks.filter((b) => covers(b, day, weekdayOf));
          const closedAllDay = hits.some((b) => Number(b.mark_as_close) === 1 || (!b.start_time && !b.end_time));
          const someHours = !closedAllDay && hits.length > 0;
          const notYet = Boolean(firstAvailable && day < firstAvailable);
          const c = byDay.get(day);
          const past = day < today;
          const state = !open ? 'Closed' : closedAllDay ? 'Blocked' : notYet ? 'Not open yet' : someHours ? 'Some hours blocked' : 'Open';
          const booked = c ? c.upcoming + c.completed : 0;
          const label = `${formatDay(day)}: ${state}${booked ? `, ${booked} booking${booked === 1 ? '' : 's'}` : ''}${c?.cancelled ? `, ${c.cancelled} cancelled` : ''}`;
          return (
            <span
              key={day}
              role="gridcell"
              aria-label={label}
              title={label}
              className={[v.cell, !open || notYet ? v.cellClosed : '', closedAllDay ? v.cellBlocked : '', someHours ? v.cellPartial : '', past ? v.cellPast : '', day === today ? v.cellToday : ''].filter(Boolean).join(' ')}
            >
              <span className={v.num}>{i + 1}</span>
              {closedAllDay ? <span className={v.tag}>Blocked</span> : someHours ? <span className={v.tag}>Hours blocked</span> : !open ? <span className={v.tag}>Closed</span> : null}
              {booked ? <span className={v.booked}>{booked}</span> : null}
            </span>
          );
        })}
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
