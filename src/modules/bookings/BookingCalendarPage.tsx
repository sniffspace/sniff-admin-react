import { ContentSkeleton } from '@/components/common/States';
import { RowLegend } from '@/components/common/RowLegend';
import { ScrollArea } from '@/components/common/ScrollArea';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { Pagination } from '@/components/common/Pagination';
import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, List, RotateCcw } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead, selectClassName } from '@/components/ui';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { formatDay, formatNumber, knownStatus, pluralise } from '@/lib/format';
import { BOOKING_STATUS, STATUS_TONE, bookingKeys, bookingsApi, visitTime } from './api';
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

function Who({ p, fallback }: { p: BookingPerson | null; fallback: string }) {
  if (!p) return <span>{fallback}: —</span>;
  return (
    <span>
      {fallback}: <Link to={`/customers/${p.id}`}>{p.name}</Link>
    </span>
  );
}

function DayRow({ b, showDate }: { b: BookingRow; showDate?: boolean }) {
  return (
    <li className={styles.dayRow} data-status={b.status} data-row-tone={knownStatus(BOOKING_STATUS[b.status], b.status).tone}>
      <span className={styles.time}>
        <span className={styles.timeZone}>{showDate ? formatDay(b.date) : 'Space time'}</span>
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
  const access = useIdentityAccess();
  const requestedMonth = MONTH.test(params.get('month') ?? '') ? (params.get('month') as string) : 'current';
  const from = params.get('date_from') || '';
  const to = params.get('date_to') || '';
  const rangePage = Number(params.get('page')) || 1;
  const rangeSize = Number(params.get('per_page')) || 25;
  const rawDay = params.get('day') ?? '';
  const chosenDay = DAY.test(rawDay) && new Date(`${rawDay}T12:00:00Z`).toISOString().startsWith(rawDay) ? rawDay : '';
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
    queryKey: bookingKeys.calendarMonth(`${requestedMonth}|${status}|${state}|${from}|${to}`),
    queryFn: ({ signal }) => bookingsApi.calendarMonth({ month: requestedMonth, ...scope, date_from: from, date_to: to }, signal),
    placeholderData: keepPreviousData,
  });
  const calendar = monthQuery.data;
  const month = requestedMonth === 'current' ? calendar?.month : requestedMonth;
  const nav = calendar?.navigation;
  const today = calendar?.today;
  const ready = Boolean(nav && calendar?.month === month && !monthQuery.isPlaceholderData);
  const selected = chosenDay.startsWith(month || ' ') && (!from || chosenDay >= from) && (!to || chosenDay <= to) ? chosenDay : '';
  const day = selected || nav?.default_day || '';
  const rangeView = Boolean((from || to) && !selected);
  const dayQuery = useQuery({
    queryKey: [...bookingKeys.calendarDay(`${day}|${status}|${state}`), access.revealed],
    enabled: Boolean(day && !rangeView && !access.loading && (selected || ready)),
    queryFn: ({ signal }) => bookingsApi.calendarDay({ date: day, ...scope }, signal),
  });
  const rangeQuery = useQuery({
    queryKey: [...bookingKeys.list(`calendar-range|${from}|${to}|${status}|${state}|${rangePage}|${rangeSize}`), access.revealed],
    enabled: rangeView && !access.loading,
    queryFn: ({ signal }) => bookingsApi.list({ ...scope, date_from: from, date_to: to, sort: 'date', order: 'asc', page: rangePage, per_page: rangeSize }, signal),
  });
  const agenda = rangeView ? rangeQuery : dayQuery;
  const data = !access.loading && (access.revealed || !agenda.data?.identity_revealed) ? agenda.data : undefined;
  const tabs = agenda.data?.status_tabs ?? calendar?.status_tabs;
  const hasFilters = Boolean(from || to || status || state);
  const resetFilters = () => set({ date_from: '', date_to: '', status: '', state: '', day: '', page: '' });
  const title = nav?.title ?? 'Booking month';
  const agendaTitle = rangeView ? [from && formatDay(from), to && formatDay(to)].filter(Boolean).join(' – ') : formatDay(day);
  const listParams = new URLSearchParams();
  if (rangeView ? from : day) listParams.set('date_from', rangeView ? from : day);
  if (rangeView ? to : day) listParams.set('date_to', rangeView ? to : day);
  if (status) listParams.set('status', status);
  if (state) listParams.set('state', state);
  const listHref = '/bookings?' + listParams;
  const goToday = () => {
    if (today && nav) set({ month: nav.today_month, day: today, page: '', ...(from && today < from || to && today > to ? { date_from: '', date_to: '' } : {}) });
  };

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
      <IdentityAccessBar />

      {monthQuery.error ? (
        <p className={styles.notice} role="alert">
          The month could not be loaded.{' '}
          <Button size="sm" variant="secondary" onClick={() => void monthQuery.refetch()}>
            Try again
          </Button>
        </p>
      ) : null}

      <div className={styles.layout} data-scroll-scope="agenda">
        <Card flush className={styles.monthCard}>
          <header className={styles.monthHead}>
            <div className={styles.monthLine}>
              <label className={styles.jumpMonth}>
                <CalendarDays size={19} aria-hidden="true" />
                <span aria-live="polite">{title}</span><ChevronDown size={15} aria-hidden="true" />
                <input type="month" aria-label="Go to month" min={from.slice(0, 7) || '1900-01'} max={to.slice(0, 7) || '2099-12'} value={month || ''}
                  onChange={e => { if (MONTH.test(e.target.value) && e.target.validity.valid) set({ month: e.target.value, day: '', page: '' }); }} />
              </label>
              <div className={styles.monthNav}>
                <Button size="sm" variant="ghost" icon={<ChevronLeft size={17} aria-hidden="true" />} aria-label="Previous month" disabled={!nav?.previous_month || !ready} onClick={() => nav?.previous_month && set({ month: nav.previous_month, day: '', page: '' })} />
                <Button size="sm" variant="ghost" disabled={!today} onClick={goToday}>Today</Button>
                <Button size="sm" variant="ghost" icon={<ChevronRight size={17} aria-hidden="true" />} aria-label="Next month" disabled={!nav?.next_month || !ready} onClick={() => nav?.next_month && set({ month: nav.next_month, day: '', page: '' })} />
              </div>
            </div>
            <div className={styles.dateFilters}>
              <DateRangePicker label="Visit dates" emptyText="All visit dates" announceRange ahead value={from || to ? { from, to } : undefined}
                onChange={range => set({ date_from: range?.from || '', date_to: range?.to || '', day: '', page: '', ...(range?.from ? { month: range.from.slice(0, 7) } : {}) })} />
              <label className={styles.stateField}><span>State</span><select className={selectClassName} value={state} onChange={e => set({ state: e.target.value, page: '' })}>
                <option value="">Every state</option>{STATES.map(s => <option key={s}>{s}</option>)}
              </select></label>
            </div>
            <div className={styles.filters}>
              <div className={styles.filterHeading}>
                <span className={styles.filterTitle}><span id="calendar-booking-status">Booking status</span> · {rangeView ? 'Selected date range' : 'Selected day'}</span>
                <button type="button" className={styles.resetFilters} disabled={!hasFilters} onClick={resetFilters}>
                  <RotateCcw size={14} aria-hidden="true" /> Reset filters
                </button>
              </div>
              <div className={styles.statusTabs} role="radiogroup" aria-labelledby="calendar-booking-status">
                {tabs?.map(tab => <button key={tab.key || 'all'} type="button" role="radio"
                  aria-checked={status === tab.key} tabIndex={status === tab.key ? 0 : -1} data-status={tab.key} data-row-tone={tab.key ? BOOKING_STATUS[tab.key].tone : 'neutral'}
                  onClick={() => { if (status !== tab.key) set({ status: tab.key, page: '' }); }}
                  onKeyDown={event => {
                    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const buttons = Array.from(event.currentTarget.parentElement!.querySelectorAll('button'));
                    const offset = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
                    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (buttons.indexOf(event.currentTarget) + offset + buttons.length) % buttons.length;
                    buttons[index]?.focus();
                    buttons[index]?.click();
                  }}>{tab.key && <i aria-hidden="true" />}<b>{tab.label}</b>{' '}<span>{agenda.data?.status_tabs ? formatNumber(tab.count) : '…'}</span></button>)}
              </div>
            </div>
          </header>
          {calendar && ready ? <div className={styles.grid} role="grid" aria-label={title} aria-busy={monthQuery.isFetching}>
            <div role="row" className={styles.gridRow}>{WEEKDAYS.map((d) => (
              <span key={d} className={styles.weekday} role="columnheader">
                {d}
              </span>
            ))}</div>
            {monthQuery.data.weeks.map((week, w) => <div role="row" className={styles.gridRow} key={w}>{week.map((cell, index) => {
              if (!cell) return <span role="presentation" aria-hidden="true" key={'lead' + index} />;
              const key = cell.date;
              const label = cell.label;
              return (
                <div key={key} className={styles.daySlot} role="presentation">
                <button
                  type="button"
                  role="gridcell"
                  aria-label={label}
                  disabled={cell.outside_range}
                  tabIndex={key === day ? 0 : -1}
                  aria-selected={!rangeView && key === day}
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
                  className={[styles.cell, today && key < today ? styles.cellPast : '', key === today ? styles.cellToday : '', !rangeView && key === day ? styles.cellChosen : ''].filter(Boolean).join(' ')}
                  onClick={() => set({ day: key })}
                >
                  <span className={styles.num}>{String(cell.number).padStart(2, '0')}</span>
                </button>
                {cell.counts.length > 0 && <span className={styles.chips} aria-hidden="true">
                    {cell.counts.map(item => <span key={item.key} className={`${styles.chip} ${styles[item.key]}`}>{formatNumber(item.count)}</span>)}
                </span>}
                </div>
              );
            })}</div>)}
          </div> : !monthQuery.error ? <ContentSkeleton shape="calendar" label="Loading calendar…" /> : null}
          <button type="button" className={styles.jumpAgenda} onClick={() => document.getElementById('day-agenda')?.focus()}>
            {rangeView ? `View bookings for ${agendaTitle}` : `View bookings for ${formatDay(day)}`} <ChevronRight size={16} aria-hidden="true" />
          </button>
        </Card>

        <Card
          id="day-agenda" tabIndex={-1} className={styles.dayCard}
          title={agendaTitle}
          description={data ? pluralise(data.total, 'booking') : undefined}
          actions={
            <LinkButton to={listHref} size="sm" variant="secondary">
              {rangeView ? 'View range in list' : 'View day in list'}
            </LinkButton>
          }
          aria-busy={agenda.isFetching}
        >
          {data && data.rows.length > 0 && <div className={styles.daySummary}>
            <RowLegend items={rangeView ? Object.values(BOOKING_STATUS) : [BOOKING_STATUS.upcoming, BOOKING_STATUS.completed, BOOKING_STATUS.cancelled]} />
          </div>}
          {data?.notice ? (
            <p className={styles.notice} role="status">
              {data.notice}
            </p>
          ) : null}
          {agenda.error ? (
            <p className={styles.notice} role="alert">
              Bookings could not be loaded.{' '}
              <Button size="sm" variant="secondary" onClick={() => void agenda.refetch()}>
                Try again
              </Button>
            </p>
          ) : !data ? (
            <ContentSkeleton shape="records" label="Loading bookings…" />
          ) : (
            <ScrollArea
              key={rangeView ? `${from}|${to}|${rangePage}` : day}
              label={rangeView ? 'Bookings in selected date range' : 'Selected day bookings'}
              footer={rangeView && rangeQuery.data?.pagination && (
                <Pagination pagination={rangeQuery.data.pagination} onPage={n => set({ page: String(n) })}
                  onPerPage={n => set({ per_page: String(n), page: '' })} />
              )}
            >
              {data.rows.length === 0 ? (
                <p className={styles.empty}>{rangeView ? 'No bookings in this date range' : 'No bookings on this day'}{status ? ` with the status “${STATUS_TABS.find((t) => t.value === status)?.label}”` : ''}.</p>
              ) : (
                <ul className={styles.dayList} aria-label={rangeView ? 'Bookings in date range' : `Bookings on ${formatDay(day)}`}>
                  {data.rows.map((b) => <DayRow key={b.id} b={b} showDate={rangeView} />)}
                </ul>
              )}
            </ScrollArea>
          )}
          {!rangeView && (from || to) && <Button variant="ghost" size="sm" onClick={() => set({ day: '', page: '' })}>All bookings in range</Button>}
          {!rangeView && dayQuery.data?.truncated ? (
            <p className={styles.more}>
              Only the first {formatNumber(dayQuery.data.shown)} are shown here. <Link to={listHref}>Open the list for this day</Link> to see every one.
            </p>
          ) : null}
        </Card>
      </div>
    </>
  );
}
