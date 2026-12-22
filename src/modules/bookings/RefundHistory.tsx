import { formatMoney } from '@/lib/format';
import type { RefundHistoryEntry, RefundMove } from './api';
import styles from './Bookings.module.css';

const ACCOUNTS: Record<RefundMove['account'], string> = { guest: 'Guest wallet', host: 'Host earnings', gift_card: 'Gift card' };

/**
 * The facts of one money action an admin took on a booking: what moved, what was sent or closed, why, and who
 * did it. It is the Details cell of that action's line in the Booking Log.
 *
 * @param props - The entry as the server described it.
 * @returns The details.
 */
export function RefundDetail({ entry }: { entry: RefundHistoryEntry }) {
  return (
    <div className={styles.logDetail}>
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
    </div>
  );
}
