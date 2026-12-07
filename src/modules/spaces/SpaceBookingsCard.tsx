import { ScrollArea } from '@/components/common/ScrollArea';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Badge, Card } from '@/components/ui';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { Pagination } from '@/components/common/Pagination';
import { SearchInput } from '@/components/common/SearchInput';
import { ErrorState } from '@/components/common/States';
import { formatDay, formatNumber } from '@/lib/format';
import { spaceKeys, spacesApi } from './api';
import type { BookingsWhen } from './api';
import cal from './SpaceCalendar.module.css';

const STATUSES = [
  { value: '1', label: 'Upcoming' },
  { value: '4', label: 'Completed' },
  { value: '3', label: 'Cancelled' },
] as const;
const TONE: Record<string, 'success' | 'neutral' | 'danger' | 'info'> = { '1': 'info', '4': 'success', '3': 'danger' };
const tidy = (label: string) => String(label ?? '').trim().toUpperCase().replace(/^0(?=\d)/, '').replace(/(\d)(AM|PM)$/, '$1 $2');

/** A space's bookings beside its calendar: upcoming or history, filtered and paged by the server. */
export function SpaceBookingsCard({ spaceId }: { spaceId: number }) {
  const [when, setWhen] = useState<BookingsWhen>('upcoming');
  const [status, setStatus] = useState<string[]>([]);
  const [range, setRange] = useState<{ from?: string; to?: string } | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  useEffect(() => setPage(1), [when, status, range, search, perPage]);

  const params: Record<string, string | number | string[]> = {
    when,
    page,
    per_page: perPage,
    ...(status.length ? { status } : {}),
    ...(range?.from ? { from: range.from } : {}),
    ...(range?.to ? { to: range.to } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
  };
  const list = useQuery({
    queryKey: spaceKeys.calendarBookings(spaceId, JSON.stringify(params)),
    queryFn: ({ signal }) => spacesApi.calendarBookings(spaceId, params, signal),
    placeholderData: keepPreviousData,
  });
  const d = list.data;
  const filtered = status.length > 0 || Boolean(range?.from) || Boolean(search.trim());

  return (
    <Card title="Bookings" description="Visits are shown in the space’s local time. Opening hours and blocks must allow for upcoming bookings.">
      <div className={cal.toolbar}>
        <div className={cal.segmented} role="radiogroup" aria-label="Which bookings">
          {(
            [
              ['upcoming', 'Upcoming', d?.sides.upcoming],
              ['past', 'History', d?.sides.past],
              ['all', 'All', d?.sides.all],
            ] as const
          ).map(([value, label, count]) => (
            <button key={value} type="button" role="radio" aria-checked={when === value} onClick={() => setWhen(value)}>
              {label}
              {count !== undefined ? <span>{formatNumber(count)}</span> : null}
            </button>
          ))}
        </div>
        <SearchInput value={search} onChange={setSearch} placeholder="Booking number or guest" label="Search bookings" />
      </div>
      <div className={cal.toolbar}>
        <fieldset className={cal.chips}>
          <legend className="visually-hidden">Status</legend>
          {STATUSES.map((s) => {
            const on = status.includes(s.value);
            return (
              <label key={s.value} className={`${cal.chip} ${on ? cal.chipOn : ''}`}>
                <input type="checkbox" className="visually-hidden" checked={on} onChange={() => setStatus((x) => (on ? x.filter((y) => y !== s.value) : [...x, s.value]))} />
                {s.label}
              </label>
            );
          })}
        </fieldset>
        <DateRangePicker label="Booking dates" emptyText="Any date" value={range} onChange={setRange} ahead={when === 'upcoming'} />
      </div>

      {list.error ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {d?.notice ? <p className={cal.notice}>{d.notice}</p> : null}
      {d && (
        <ScrollArea key={page} label="Space bookings" footer={d.pagination && (
          <Pagination pagination={d.pagination} onPage={setPage} onPerPage={(size) => { setPerPage(size); setPage(1); }} />
        )}>
          {d.rows.length === 0 ? (
            <p className={cal.muted}>{filtered ? 'No bookings match these filters.' : when === 'upcoming' ? 'No upcoming bookings.' : when === 'past' ? 'No past bookings.' : 'No bookings yet.'}</p>
          ) : (
            <ul className={cal.blocks} aria-busy={list.isFetching}>
              {d.rows.map((b) => (
                <li key={b.id}>
                  <span>
                    <strong>{formatDay(b.booking_date)}</strong> · {tidy(b.checkin_time)} – {tidy(b.checkout_time)} · #{b.booking_id}
                    {b.guest ? (
                      <>
                        {' · '}
                        <Link to={`/customers/${b.guest.id}`}>{b.guest.name}</Link>
                      </>
                    ) : null}
                  </span>
                  <Badge tone={TONE[b.status] ?? 'neutral'}>{b.status_label}</Badge>
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>
      )}
    </Card>
  );
}
