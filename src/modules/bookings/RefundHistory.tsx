import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui';
import { ContentSkeleton, ErrorState } from '@/components/common/States';
import { Timestamp } from '@/components/common/Timestamp';
import { formatMoney } from '@/lib/format';
import { bookingKeys, bookingsApi } from './api';
import type { RefundHistoryEntry, RefundMove } from './api';
import styles from './Bookings.module.css';

const ACCOUNTS: Record<RefundMove['account'], string> = { guest: 'Guest wallet', host: 'Host earnings', gift_card: 'Gift card' };

/**
 * One money action in the refund history: what it was, what moved, why, when and who did it.
 *
 * @param props - The entry as the server described it.
 * @returns The list item.
 */
function RefundHistoryItem({ entry }: { entry: RefundHistoryEntry }) {
  return (
    <li className={styles.refundEntry}>
      <div className={styles.refundEntryHead}>
        <strong>{entry.label}{entry.side ? `, for the ${entry.side}` : ''}</strong>
        <span className={styles.whoSub}><Timestamp value={entry.at} wall /></span>
      </div>
      {entry.moves.length ? (
        <dl className={styles.refundMoves}>
          {entry.moves.map((m) => (
            <div key={m.account + m.direction}>
              <dt>{ACCOUNTS[m.account]}</dt>
              <dd className={m.direction === 'credit' ? styles.credit : styles.debit}>{m.direction === 'credit' ? '+' : '−'}{formatMoney(m.amount_cents)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {entry.sent ? (
        <p className={styles.refundLine}>
          {/* The method keeps its own capitals (PayPal), so it is shown as a name rather than inside the sentence. */}
          {formatMoney(entry.sent.amount_cents)} sent ({entry.sent.method_label})
          {entry.sent.reference ? <> · Reference {entry.sent.reference}</> : null}
        </p>
      ) : null}
      {entry.closed_cents != null ? <p className={styles.refundLine}>{formatMoney(entry.closed_cents)} was to be sent.</p> : null}
      {entry.reason ? <p className={styles.refundLine}>Reason: {entry.reason}</p> : null}
      <p className={styles.whoSub}>By {entry.by || 'an admin'}</p>
    </li>
  );
}

/**
 * The booking's refund history: every money action an admin took on it, newest first. It loads on its own, so the
 * rest of the booking page never waits for it, and a failure here leaves the page usable.
 *
 * @param props - The booking row id.
 * @returns The Refund history card.
 */
export function RefundHistory({ bookingId }: { bookingId: number }) {
  const history = useQuery({
    /* The card shows its own failure with Try again, so the global "Could not load data" toast is not needed. */
    meta: { silent: true },
    queryKey: bookingKeys.refundHistory(bookingId),
    queryFn: ({ signal }) => bookingsApi.refundHistory(bookingId, signal),
  });
  const rows = history.data?.rows ?? [];
  return (
    <Card title="Refund history">
      {history.error ? (
        <ErrorState compact error={history.error} onRetry={() => void history.refetch()} />
      ) : !history.data ? (
        <ContentSkeleton shape="records" label="Loading the refund history…" />
      ) : rows.length ? (
        <ol className={styles.refundHistory}>
          {rows.map((entry) => <RefundHistoryItem key={entry.id} entry={entry} />)}
        </ol>
      ) : (
        <p className="text-muted">No refunds have been recorded for this booking.</p>
      )}
      {history.data?.truncated ? <p className={styles.whoSub}>Only the newest 50 actions are shown.</p> : null}
    </Card>
  );
}
