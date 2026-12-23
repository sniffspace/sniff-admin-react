import { Undo2 } from 'lucide-react';
import { Button } from '@/components/ui';
import type { Piece, ReviewChange } from './reviewChanges';
import styles from './ReviewChanges.module.css';

/**
 * One side of a change: its words, with the part that differs marked as taken out or put in.
 *
 * @param props - The pieces, whether they are list entries, and which side this is.
 * @returns The value, or "Empty" when that side has nothing.
 */
function Value({ pieces, list, side }: { pieces: Piece[]; list?: boolean; side: 'before' | 'after' }) {
  const Mark = side === 'before' ? 'del' : 'ins';
  if (!pieces.length) return <p className={styles.empty}>Empty</p>;
  if (list) {
    return (
      <ul className={styles.entries}>
        {pieces.map((piece, i) => (
          <li key={`${i}:${piece.text}`} className={piece.changed ? styles.changed : undefined}>
            {piece.changed ? <Mark>{piece.text}</Mark> : piece.text}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p className={styles.value}>
      {pieces.map((piece, i) => (piece.changed ? <Mark key={i}>{piece.text}</Mark> : <span key={i}>{piece.text}</span>))}
    </p>
  );
}

interface ChangesTableProps<T extends ReviewChange> {
  /** What the table is, for a screen reader. */
  caption: string;
  changes: T[];
  /** Puts one change back; without it the table only shows. */
  onRevert?: (change: T) => void;
  /** A save is running: nothing can be pressed. */
  busy?: boolean;
}

/**
 * Changes in one table: Field, Before and After across the top, each changed field down the side,
 * the words that differ marked. The review before a save and the space's history both use it.
 *
 * @param props - The changes, the table's name and, in the review, how to put one back.
 * @returns The table.
 */
export function ChangesTable<T extends ReviewChange>({ caption, changes, onRevert, busy }: ChangesTableProps<T>) {
  /* A column is kept only for an action at least one row can take. */
  const canRevert = Boolean(onRevert) && changes.some((change) => change.revertable !== false);
  return (
    <div className={styles.frame}>
      <table className={styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className={styles.field}>
              Field
            </th>
            {/* The dot beside each of these is the colour its changed words carry in the rows below. */}
            <th scope="col" className={styles.before}>
              Before
            </th>
            <th scope="col" className={styles.after}>
              After
            </th>
            {canRevert ? (
              <th scope="col" className={styles.action}>
                <span className="visually-hidden">Revert</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {changes.map((change) => (
            <tr key={change.key}>
              <th scope="row" className={styles.field}>
                {change.label}
              </th>
              <td>
                <Value pieces={change.before} list={change.list} side="before" />
              </td>
              <td>
                <Value pieces={change.after} list={change.list} side="after" />
              </td>
              {canRevert ? (
                <td className={styles.action}>
                  {change.revertable === false ? null : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className={styles.revert}
                      icon={<Undo2 size={14} aria-hidden="true" />}
                      aria-label={`Revert ${change.label}`}
                      disabled={busy}
                      onClick={() => onRevert?.(change)}
                    >
                      Revert
                    </Button>
                  )}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
