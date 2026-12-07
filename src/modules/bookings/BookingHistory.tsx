import { SpaceTime } from '@/components/common/SpaceTime';
import { ScrollArea } from '@/components/common/ScrollArea';
import { Timestamp } from '@/components/common/Timestamp';
import { formatLedgerDescription } from '@/lib/format';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button, Card } from '@/components/ui';
import { ErrorState, ContentSkeleton } from '@/components/common/States';
import { RowLegend } from '@/components/common/RowLegend';
import { useIdentityAccess } from '@/modules/identity';
import { formatDay } from '@/lib/format';
import { BOOKING_LOG_STATUS, bookingLogTone, bookingsApi, visitTime } from './api';
import type { BookingHistoryPage, BookingRecord, HistorySource } from './api';
import styles from './Bookings.module.css';

const TITLES = { status: 'Booking Log', reschedule: 'Rescheduled Log', activity: 'Booking Activity' };
const EMPTY = { status: 'No booking status has been recorded.', reschedule: 'This booking has no recorded reschedules.', activity: 'No additional activity has been recorded.' };
const SOURCES = ['status', 'reschedule'] as const;

function HistoryTable({ source, rows, wallClock = false }: { wallClock?: boolean; source: HistorySource; rows: BookingHistoryPage['rows'] }) {
  if (!rows.length) return <p className="text-muted">{EMPTY[source]}</p>;
  return <ScrollArea label={TITLES[source]}><table aria-label={TITLES[source]} className={styles.dogTable}>
    <thead><tr><th scope="col">Sr No</th>{source === 'reschedule' ? <th scope="col">Rescheduled Booking Date &amp; Time</th> :
      <><th scope="col">{source === 'status' ? 'Booking Status' : 'Activity'}</th><th scope="col">Date &amp; Time</th></>}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={row.key} data-row-tone={source === 'status' ? bookingLogTone(row.label) : undefined}><td>{index + 1}</td>
      {source === 'reschedule' ? <td>{row.visit ? <>{formatDay(row.visit.date)}<br />Space time · {visitTime(row.visit.from)} – {visitTime(row.visit.to)}</> : 'Date not recorded'}</td> : <>
        <td><strong>{formatLedgerDescription(row.label)}</strong>{source === 'activity' ? <><small className={styles.contact}>{row.category}</small>{row.detail ? <p>{formatLedgerDescription(row.detail)}</p> : null}</> : null}</td>
        <td>{row.at ? <Timestamp value={row.at} wall={wallClock} /> : 'Date not recorded'}{source === 'status' && <SpaceTime text={row.space_time} />}</td></>}
    </tr>)}</tbody>
  </table></ScrollArea>;
}

function HistorySection({ bookingId, source, first, revealed }: { bookingId: number; source: HistorySource; first: BookingHistoryPage; revealed: boolean }) {
  const older = useInfiniteQuery({
    queryKey: ['bookings', 'older-history', bookingId, source, revealed, first.next_cursor],
    initialPageParam: first.next_cursor,
    queryFn: ({ pageParam, signal }) => bookingsApi.history(bookingId, source, pageParam, revealed, signal),
    getNextPageParam: page => page.next_cursor ?? undefined,
    enabled: false,
  });
  const rows = [...first.rows, ...(older.data?.pages.flatMap(page => page.rows) ?? [])];
  const more = older.data ? older.hasNextPage : Boolean(first.next_cursor);
  return <Card title={TITLES[source]} actions={source === 'status' ? <RowLegend items={BOOKING_LOG_STATUS} /> : undefined}>
    <HistoryTable source={source} rows={rows} />
    {older.error ? <ErrorState compact error={older.error} onRetry={() => void older.fetchNextPage({ cancelRefetch: false })} /> : null}
    {more && !older.error ? <Button variant="secondary" loading={older.isFetching} aria-label={'Load more ' + TITLES[source]} onClick={() => void older.fetchNextPage({ cancelRefetch: false })}>Load more</Button> : null}
  </Card>;
}

/** Displays each booking log in its original section with independent server pagination. */
export function BookingHistory({ bookingId }: { bookingId: number }) {
  const { revealed } = useIdentityAccess();
  const history = useQuery({
    queryKey: ['bookings', 'history', bookingId, revealed],
    queryFn: ({ signal }) => bookingsApi.historySections(bookingId, revealed, signal),
  });
  if (history.error) return <ErrorState error={history.error} onRetry={() => void history.refetch()} />;
  if (!history.data) return <ContentSkeleton shape="records" label="Loading booking history…" />;
  return <>{SOURCES.map(source => <HistorySection key={source} source={source} bookingId={bookingId} revealed={revealed} first={history.data[source]} />)}</>;
}

/** Displays historical API records using the same two tables as the paged history. */
export function LegacyBookingHistory({ record }: { record: Pick<BookingRecord, 'timeline' | 'reschedules'> }) {
  const labels: Record<string, string> = { Started: 'Processing', Booked: 'Payment Done', Cancelled: 'Booking Cancel', Completed: 'Booking Completed', 'Payment cancelled': 'Payment Cancel' };
  const empty = { category: '', detail: '', amount_cents: null };
  const status = record.timeline.map(e => ({ ...empty, key: String(e.id), label: labels[e.label] || e.label, at: e.at, space_time: e.space_time }));
  const reschedules = record.reschedules.map(e => ({ ...empty, key: String(e.id), label: 'Rescheduled', at: e.at, visit: { date: e.date || '', from: e.from, to: e.to } }));
  return <><Card title="Booking Log" actions={<RowLegend items={BOOKING_LOG_STATUS} />}><HistoryTable source="status" wallClock rows={status.reverse()} /></Card>
    <Card title="Rescheduled Log"><HistoryTable source="reschedule" rows={reschedules.reverse()} /></Card></>;
}
