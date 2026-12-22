import type { ReactNode } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { SpaceTime } from '@/components/common/SpaceTime';
import { ScrollArea } from '@/components/common/ScrollArea';
import { Timestamp } from '@/components/common/Timestamp';
import { Button, Card } from '@/components/ui';
import { ErrorState, ContentSkeleton } from '@/components/common/States';
import { RowLegend } from '@/components/common/RowLegend';
import { useIdentityAccess } from '@/modules/identity';
import { formatDay, formatLedgerDescription, SITE_ZONE } from '@/lib/format';
import { instantOf, instantOfWall } from '@/lib/zones';
import { BOOKING_LOG_STATUS, bookingKeys, bookingLogTone, bookingsApi, visitTime } from './api';
import type { BookingHistoryPage, BookingRecord, RefundHistoryEntry } from './api';
import { RefundDetail } from './RefundHistory';
import styles from './Bookings.module.css';

/* Owner, 22 Dec 2026: every log of a booking is read in the one Booking Log - its status lines, its reschedules
   and every refund or credit an admin recorded - newest first. The page has no other log card. */

/** One line of the Booking Log, whichever record it came from. */
interface LogLine {
  key: string;
  /** What happened, in the log's own words. */
  label: string;
  /** The facts under it: the new visit of a reschedule, or what a refund or credit moved. */
  detail?: ReactNode;
  at: string | null;
  /** The time is a stored Sydney clock reading, shown as stored. */
  wall: boolean;
  spaceTime?: string | null;
  /** The status colour; only a booking status line carries one. */
  tone?: ReturnType<typeof bookingLogTone>;
}

/** The refunds and credits recorded on the booking, and how their request is going. */
export interface MoneyActions {
  entries: RefundHistoryEntry[];
  truncated: boolean;
  loading: boolean;
  error: unknown;
  retry: () => void;
}

const NO_MONEY: MoneyActions = { entries: [], truncated: false, loading: false, error: null, retry: () => undefined };
type HistoryRow = BookingHistoryPage['rows'][number];
type PagedSource = 'status' | 'reschedule';

/**
 * Reads a line's time as a moment, so lines from different records can be put in one order.
 *
 * @param line - The log line.
 * @returns Milliseconds since the epoch; the lowest number when no time was recorded, so the line sorts last.
 */
function timeOf(line: LogLine): number {
  const instant = line.wall ? instantOfWall(line.at, SITE_ZONE) : instantOf(line.at);
  return instant ? instant.getTime() : Number.NEGATIVE_INFINITY;
}

/**
 * Puts lines newest first; lines of the same moment keep the order they came in.
 *
 * @param lines - The lines of every record.
 * @returns The same lines in the order they are shown.
 */
function newestFirst(lines: LogLine[]): LogLine[] {
  return lines
    .map((line, index) => ({ line, index, time: timeOf(line) }))
    .sort((a, b) => (a.time === b.time ? a.index - b.index : b.time - a.time))
    .map((entry) => entry.line);
}

/**
 * A booking status line.
 *
 * @param row - The key, the status words and the time.
 * @param wall - Whether the time is a stored Sydney clock reading.
 * @returns The log line, coloured by its status.
 */
function statusLine(row: Pick<HistoryRow, 'key' | 'label' | 'at' | 'space_time'>, wall: boolean): LogLine {
  return { key: row.key, label: row.label, at: row.at, wall, spaceTime: row.space_time, tone: bookingLogTone(row.label) };
}

/**
 * A reschedule line: when it was recorded, and the visit it moved the booking to.
 *
 * @param row - The key, when it was recorded and the new visit.
 * @param wall - Whether the time is a stored Sydney clock reading.
 * @returns The log line.
 */
function rescheduleLine(row: Pick<HistoryRow, 'key' | 'at' | 'visit'>, wall: boolean): LogLine {
  const visit = row.visit;
  return {
    key: row.key,
    label: 'Rescheduled',
    at: row.at,
    wall,
    detail: visit?.date ? `New visit: ${formatDay(visit.date)} · ${visitTime(visit.from)} – ${visitTime(visit.to)} (space time)` : 'The new visit was not recorded.',
  };
}

/**
 * The words that name a money action in the log.
 *
 * @param entry - The entry as the server described it.
 * @returns Its label, with the side it was done for when the server named one.
 */
function refundLabel(entry: RefundHistoryEntry): string {
  return entry.label + (entry.side ? `, for the ${entry.side}` : '');
}

/**
 * A refund or credit an admin recorded on the booking.
 *
 * @param entry - The money action as the server described it.
 * @returns The log line.
 */
function moneyLine(entry: RefundHistoryEntry): LogLine {
  return { key: 'money-' + entry.id, label: refundLabel(entry), at: entry.at, wall: true, detail: <RefundDetail entry={entry} /> };
}

/**
 * The Booking Log card: one table of every line, and what is missing when a part could not be loaded.
 *
 * @param props - The lines in any order, the money actions' state, whether the lines are still being read, and
 * controls shown under the table.
 * @returns The card.
 */
function LogCard({ lines, money, loading = false, children }: { lines: LogLine[]; money: MoneyActions; loading?: boolean; children?: ReactNode }) {
  const ordered = newestFirst(lines);
  return (
    <Card title="Booking Log" actions={<RowLegend items={BOOKING_LOG_STATUS} />}>
      {loading ? (
        /* The card and its heading stay in place while the lines are read, so the page does not jump. */
        <ContentSkeleton shape="records" label="Loading the booking log…" />
      ) : ordered.length ? (
        <ScrollArea label="Booking Log">
          <table aria-label="Booking Log" className={styles.dogTable}>
            <thead>
              <tr>
                <th scope="col">Sr No</th>
                <th scope="col">Event</th>
                <th scope="col">Details</th>
                <th scope="col">Date &amp; Time</th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((line, index) => (
                <tr key={line.key} data-row-tone={line.tone}>
                  <td>{index + 1}</td>
                  <td><strong>{formatLedgerDescription(line.label)}</strong></td>
                  <td>{line.detail ?? '—'}</td>
                  <td>
                    {line.at ? <Timestamp value={line.at} wall={line.wall} /> : 'Date not recorded'}
                    {line.spaceTime ? <SpaceTime text={line.spaceTime} /> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
      ) : (
        <p className="text-muted">Nothing has been recorded for this booking yet.</p>
      )}
      {money.error && !loading ? (
        <div className={styles.logNote}>
          <p>The refund and credit entries of this booking could not be loaded.</p>
          <ErrorState compact error={money.error} onRetry={money.retry} />
        </div>
      ) : null}
      {money.truncated ? <p className={styles.whoSub}>Only the newest 50 refund and credit entries are shown.</p> : null}
      {children}
    </Card>
  );
}

/**
 * The older pages of one log record, read only when the admin asks for more.
 *
 * @param bookingId - The booking row id.
 * @param source - Which record: the status lines or the reschedules.
 * @param revealed - Whether the session has entered its access code.
 * @param cursor - Where the first page stopped; null when it held everything.
 * @returns The paged query.
 */
function useOlder(bookingId: number, source: PagedSource, revealed: boolean, cursor: string | null) {
  return useInfiniteQuery({
    queryKey: ['bookings', 'older-history', bookingId, source, revealed, cursor],
    initialPageParam: cursor,
    queryFn: ({ pageParam, signal }) => bookingsApi.history(bookingId, source, pageParam, revealed, signal),
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    enabled: false,
  });
}

/**
 * The Booking Log read page by page from the server.
 *
 * @param props - The booking row id and its money actions.
 * @returns The card, its skeleton, or the reason it could not load.
 */
function PagedLog({ bookingId, money }: { bookingId: number; money: MoneyActions }) {
  const { revealed } = useIdentityAccess();
  const first = useQuery({
    queryKey: ['bookings', 'history', bookingId, revealed],
    queryFn: ({ signal }) => bookingsApi.historySections(bookingId, revealed, signal),
  });
  const olderStatus = useOlder(bookingId, 'status', revealed, first.data?.status.next_cursor ?? null);
  const olderReschedule = useOlder(bookingId, 'reschedule', revealed, first.data?.reschedule.next_cursor ?? null);
  if (first.error) return <ErrorState error={first.error} onRetry={() => void first.refetch()} />;
  if (!first.data || money.loading) return <LogCard loading lines={[]} money={money} />;

  const sources = [
    { page: first.data.status, older: olderStatus, line: (row: HistoryRow) => statusLine(row, false) },
    { page: first.data.reschedule, older: olderReschedule, line: (row: HistoryRow) => rescheduleLine(row, false) },
  ].map(({ page, older, line }) => {
    const lines = [...page.rows, ...(older.data?.pages.flatMap((p) => p.rows) ?? [])].map(line);
    return { older, lines, more: older.data ? older.hasNextPage : Boolean(page.next_cursor) };
  });
  const waiting = sources.filter((s) => s.more);
  /* A record with older lines still on the server could hold lines newer than another record's oldest ones, so
     nothing older than its last loaded line is shown until those are loaded: the order on screen is always true. */
  const horizon = Math.max(Number.NEGATIVE_INFINITY, ...waiting.map((s) => { const last = s.lines[s.lines.length - 1]; return last ? timeOf(last) : Number.NEGATIVE_INFINITY; }));
  const lines = [...sources.flatMap((s) => s.lines), ...money.entries.map(moneyLine)].filter((line) => timeOf(line) >= horizon);
  const loadMore = () => { for (const s of waiting) void s.older.fetchNextPage({ cancelRefetch: false }); };
  const failed = sources.find((s) => s.older.error)?.older.error;
  return (
    <LogCard lines={lines} money={money}>
      {failed ? <ErrorState compact error={failed} onRetry={loadMore} /> : null}
      {waiting.length && !failed ? (
        <Button variant="secondary" loading={sources.some((s) => s.older.isFetching)} aria-label="Load more of the Booking Log" onClick={loadMore}>
          Load more
        </Button>
      ) : null}
    </LogCard>
  );
}

/**
 * The Booking Log of a record that arrived whole, in the same one table as the paged log.
 *
 * @param props - The record's status lines and reschedules, and its money actions when the page read them.
 * @returns The card, or its skeleton while the money actions load.
 */
export function LegacyBookingHistory({ record, money = NO_MONEY }: { record: Pick<BookingRecord, 'timeline' | 'reschedules'>; money?: MoneyActions }) {
  const labels: Record<string, string> = { Started: 'Processing', Booked: 'Payment Done', Cancelled: 'Booking Cancel', Completed: 'Booking Completed', 'Payment cancelled': 'Payment Cancel' };
  if (money.loading) return <LogCard loading lines={[]} money={money} />;
  /* The record lists its lines oldest first; the newest come first here, as before. */
  const status = record.timeline.map((e) => statusLine({ key: 'status-' + e.id, label: labels[e.label] || e.label, at: e.at, space_time: e.space_time }, true)).reverse();
  const reschedules = record.reschedules.map((e) => rescheduleLine({ key: 'reschedule-' + e.id, at: e.at, visit: { date: e.date || '', from: e.from, to: e.to } }, true)).reverse();
  return <LogCard lines={[...status, ...reschedules, ...money.entries.map(moneyLine)]} money={money} />;
}

/**
 * The booking's one log: status lines, reschedules and every refund or credit recorded on it. The money actions
 * load on their own, so a failure there leaves the rest of the log readable.
 *
 * @param props - The booking row id and the record the page loaded.
 * @returns The Booking Log card.
 */
export function BookingLog({ bookingId, record }: { bookingId: number; record: Pick<BookingRecord, 'timeline' | 'reschedules' | 'history_mode'> }) {
  const history = useQuery({
    /* The card shows its own failure with Try again, so the global "Could not load data" toast is not needed. */
    meta: { silent: true },
    queryKey: bookingKeys.refundHistory(bookingId),
    queryFn: ({ signal }) => bookingsApi.refundHistory(bookingId, signal),
  });
  const money: MoneyActions = {
    entries: history.data?.rows ?? [],
    truncated: Boolean(history.data?.truncated),
    loading: !history.data && !history.error,
    error: history.error,
    retry: () => void history.refetch(),
  };
  return record.history_mode === 'paged' ? <PagedLog bookingId={bookingId} money={money} /> : <LegacyBookingHistory record={record} money={money} />;
}
