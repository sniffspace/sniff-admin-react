import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead, selectClassName } from '@/components/ui';
import { formatDay, formatNumber, pluralise } from '@/lib/format';
import { STATUS_TONE, bookingKeys, bookingsApi, visitTime } from './api';
import type { BookingPerson, BookingRow, BookingStatus } from './api';
import styles from './BookingCalendar.module.css';

type CalendarStatus = Exclude<BookingStatus, 'other'>;
const STATUS_TABS: { value: CalendarStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];
const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'] as const;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CANCELLED_BY: Record<string, string> = { guest: 'by the guest', host: 'by the host', admin: 'by an admin', unknown: '' };

const MONTH = /^(19|20)\d\d-(0[1-9]|1[0-2])$/;
const DAY = /^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/* Day keys on the UTC calendar, so no device zone can shift a day. */
const monthOf = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return monthOf(d.getUTCFullYear(), d.getUTCMonth() + 1);
};
const monthTitle = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};
/** The device's own month, only until the server says what today is. */
const deviceMonth = () => {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).slice(0, 7);
};

function Who({ p, fallback }: { p: BookingPerson | null; fallback: string }) {
  if (!p) return <span>{fallback}: —</span>;
  return (
    <span>
      {fallback}: <Link to={`/customers/${p.id}`}>{p.name}</Link>
    </span>
  );
}

function DayRow({ b }: { b: BookingRow }) {
  return (
    <li className={styles.dayRow} data-status={b.status}>
      <span className={styles.time}>
        <span className={styles.timeZone}>Space time</span>
        {visitTime(b.from)}
        <span className={styles.timeZone}>
          to {visitTime(b.to)}
          {b.zone ? ` ${b.zone}` : ''}
        </span>
      </span>
      <span className={styles.rowBody}>
        <span className={styles.rowHead}>
          <Link to={`/bookings/${b.id}`} className={styles.code}>
            #{b.code || b.id}
          </Link>
          <Badge tone={STATUS_TONE[b.status]} dot>
            {b.status_label}
          </Badge>
          {b.cancelled_by && CANCELLED_BY[b.cancelled_by] ? <span className={styles.sub}>{CANCELLED_BY[b.cancelled_by]}</span> : null}
        </span>
        <span className={styles.sub}>
          {b.space.id ? <Link to={`/spaces/${b.space.id}`}>{b.space.name || `Space ${b.space.id}`}</Link> : b.space.name || '—'} · {pluralise(b.dogs, 'dog')}
        </span>
        <span className={styles.sub}>
          <Who p={b.guest} fallback="Guest" /> · <Who p={b.host} fallback="Host" />
        </span>
      </span>
    </li>
  );
}

/**
 * Every booking of a month on one grid (how many upcoming, completed and cancelled
 * visits each day holds), and the bookings of the chosen day beside it - myAdmin's
 * Booking Calendar. The month, day, status and state live in the address, so a
 * view can be shared and the browser's back button works.
 */
export default function BookingCalendarPage() {
  const [params, setParams] = useSearchParams();
  const month = MONTH.test(params.get('month') ?? '') ? (params.get('month') as string) : deviceMonth();
  const rawDay = params.get('day') ?? '';
  const chosenDay = DAY.test(rawDay) && rawDay.startsWith(month) && new Date(`${rawDay}T12:00:00Z`).toISOString().startsWith(rawDay) ? rawDay : '';
  const wanted = params.get('status') ?? '';
  const status: CalendarStatus | '' = STATUS_TABS.some((x) => x.value === wanted) ? (wanted as CalendarStatus | '') : '';
  const state = STATES.find((s) => s === params.get('state')) ?? '';

  useEffect(() => {
    document.title = 'Booking calendar · SniffSpace Admin';
  }, []);

  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const scope = useMemo(() => ({ ...(status ? { status } : {}), ...(state ? { state } : {}) }), [status, state]);
  const monthQuery = useQuery({
    queryKey: bookingKeys.calendarMonth(`${month}|${status}|${state}`),
    queryFn: ({ signal }) => bookingsApi.calendarMonth({ month, ...scope }, signal),
  });
  const today = monthQuery.data?.today ?? '';
  /* The day to show: the one in the address, else today when it is in this month, else the 1st. */
  const day = chosenDay || (today.startsWith(month) ? today : `${month}-01`);
  const dayQuery = useQuery({
    queryKey: bookingKeys.calendarDay(`${day}|${status}|${state}`),
    enabled: Boolean(chosenDay || today),
    queryFn: ({ signal }) => bookingsApi.calendarDay({ date: day, ...scope }, signal),
  });

  const title = monthTitle(month);
  const listHref = `/bookings?date_from=${day}&date_to=${day}${status ? `&status=${status}` : ''}${state ? `&state=${state}` : ''}`;

  return (
    <>
      <PageHead
        title="Booking calendar"
        crumbs={[{ label: 'Bookings', to: '/bookings' }, { label: 'Calendar' }]}
        actions={
          <LinkButton to="/bookings" variant="secondary" icon={<List size={16} aria-hidden="true" />}>
            Bookings list
          </LinkButton>
        }
      />

      {monthQuery.error ? (
        <p className={styles.notice} role="alert">
          The month could not be loaded.{' '}
          <Button size="sm" variant="secondary" onClick={() => void monthQuery.refetch()}>
            Try again
          </Button>
        </p>
      ) : null}

      <div className={styles.layout}>
        <Card flush className={styles.monthCard}>
          <header className={styles.monthHead}>
            <div className={styles.monthLine}>
              <label className={styles.jumpMonth}>
                <CalendarDays size={19} aria-hidden="true" />
                <span aria-live="polite">{title}</span>
                <input type="month" aria-label="Go to month" min="1900-01" max="2099-12" value={month}
                  onChange={e => { if (MONTH.test(e.target.value)) set({ month: e.target.value, day: '' }); }} />
              </label>
              <div className={styles.monthNav}>
                <Button size="sm" variant="ghost" icon={<ChevronLeft size={17} aria-hidden="true" />} aria-label="Previous month" onClick={() => set({ month: shiftMonth(month, -1), day: '' })} />
                {today && today !== day && <Button size="sm" variant="ghost" onClick={() => set({ month: today.slice(0, 7), day: today })}>Today</Button>}
                <Button size="sm" variant="ghost" icon={<ChevronRight size={17} aria-hidden="true" />} aria-label="Next month" onClick={() => set({ month: shiftMonth(month, 1), day: '' })} />
              </div>
            </div>
            <div className={styles.filters}>
              <div className={styles.statusTabs} role="radiogroup" aria-label="Booking status">
                {monthQuery.data?.status_tabs?.map(t => <button key={t.key || 'all'} type="button" role="radio" aria-checked={status === t.key}
                  data-status={t.key} onClick={() => set({ status: t.key })}>{t.key && <i aria-hidden="true" />}{t.label}<span>{formatNumber(t.count)}</span></button>)}
              </div>
              <select className={selectClassName} aria-label="State" value={state} onChange={e => set({ state: e.target.value })}>
                <option value="">Every state</option>{STATES.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
          </header>
          {monthQuery.data ? <div className={styles.grid} role="grid" aria-label={title} aria-busy={monthQuery.isFetching}>
            {WEEKDAYS.map((d) => (
              <span key={d} className={styles.weekday} role="columnheader">
                {d}
              </span>
            ))}
            {monthQuery.data?.cells?.map((cell, index) => {
              if (!cell) return <span key={'lead' + index} />;
              const key = cell.date;
              const parts = cell.counts.map(item => item.key === 'upcoming' ? pluralise(item.count, 'upcoming booking') : item.count + ' ' + item.label.toLowerCase());
              const label = formatDay(key) + ': ' + (parts.join(', ') || 'no bookings');
              return (
                <button
                  key={key}
                  type="button"
                  role="gridcell"
                  aria-label={label}
                  aria-selected={key === day}
                  aria-current={key === today ? 'date' : undefined}
                  onKeyDown={e => {
                    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
                    const offset = offsets[e.key];
                    if (!offset) return;
                    e.preventDefault();
                    const buttons = Array.from(e.currentTarget.closest('[role="grid"]')?.querySelectorAll<HTMLButtonElement>('button') ?? []);
                    buttons[buttons.indexOf(e.currentTarget) + offset]?.focus();
                  }}
                  title={label}
                  className={[styles.cell, today && key < today ? styles.cellPast : '', key === today ? styles.cellToday : '', key === day ? styles.cellChosen : ''].filter(Boolean).join(' ')}
                  onClick={() => set({ day: key })}
                >
                  <span className={styles.num}>{cell.number}</span>
                  {cell.counts.length > 0 && <span className={styles.chips} aria-hidden="true">
                    {cell.counts.map(item => <span key={item.key} className={`${styles.chip} ${styles[item.key]}`}>{formatNumber(item.count)}</span>)}
                  </span>}
                </button>
              );
            })}
          </div> : !monthQuery.error ? <p role="status" className={styles.empty}>Loading calendar…</p> : null}
          <button type="button" className={styles.jumpAgenda} onClick={() => document.getElementById('day-agenda')?.focus()}>
            View bookings for {formatDay(day)} <ChevronRight size={16} aria-hidden="true" />
          </button>
        </Card>

        <Card
          id="day-agenda" tabIndex={-1} className={styles.dayCard}
          title={formatDay(day)}
          description={dayQuery.data ? pluralise(dayQuery.data.total, 'booking') : undefined}
          actions={
            <LinkButton to={listHref} size="sm" variant="secondary">
              In the list
            </LinkButton>
          }
          aria-busy={dayQuery.isFetching}
        >
          {dayQuery.data && !dayQuery.error && <div className={styles.daySummary} aria-live="polite">
            <ul className={styles.legend} aria-label="Selected day booking counts">
              {dayQuery.data.status_counts?.map(item => <li key={item.key}><span className={`${styles.chip} ${styles[item.key]}`}>{formatNumber(item.count)}</span>{item.label}</li>)}
            </ul>
          </div>}
          {dayQuery.data?.notice ? (
            <p className={styles.notice} role="status">
              {dayQuery.data.notice}
            </p>
          ) : null}
          {dayQuery.error ? (
            <p className={styles.notice} role="alert">
              The day could not be loaded.{' '}
              <Button size="sm" variant="secondary" onClick={() => void dayQuery.refetch()}>
                Try again
              </Button>
            </p>
          ) : !dayQuery.data ? (
            <p className={styles.empty} role="status">Loading bookings…</p>
          ) : dayQuery.data.rows.length === 0 ? (
            <p className={styles.empty}>No bookings on this day{status ? ` with the status “${STATUS_TABS.find((t) => t.value === status)?.label}”` : ''}.</p>
          ) : (
            <ul className={styles.dayList} aria-label={`Bookings on ${formatDay(day)}`}>
              {(dayQuery.data?.rows ?? []).map((b) => (
                <DayRow key={b.id} b={b} />
              ))}
            </ul>
          )}
          {dayQuery.data?.truncated ? (
            <p className={styles.more}>
              Only the first {formatNumber(dayQuery.data.shown)} are shown here. <Link to={listHref}>Open the list for this day</Link> to see every one.
            </p>
          ) : null}
        </Card>
      </div>
    </>
  );
}
