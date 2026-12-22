import { useId } from 'react';
import { Save, Undo2 } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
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
          <li key={`${i}:${piece.text}`}>{piece.changed ? <Mark>{piece.text}</Mark> : piece.text}</li>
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

/**
 * One changed field: its name, a way to put it back, and the old value beside the new one.
 *
 * @param props - The change, whether a save is running, and what Revert does.
 * @returns The change as a named group.
 */
function Change<T extends ReviewChange>({ change, busy, onRevert }: { change: T; busy: boolean; onRevert: (change: T) => void }) {
  const labelId = useId();
  return (
    <li>
      <div className={styles.change} role="group" aria-labelledby={labelId}>
        <div className={styles.head}>
          <h3 id={labelId} className={styles.label}>
            {change.label}
          </h3>
          {change.revertable === false ? null : (
            <Button size="sm" variant="ghost" icon={<Undo2 size={14} aria-hidden="true" />} aria-label={`Revert ${change.label}`} disabled={busy} onClick={() => onRevert(change)}>
              Revert
            </Button>
          )}
        </div>
        <div className={styles.sides}>
          <div className={styles.side}>
            <span className={styles.sideLabel}>Before</span>
            <Value pieces={change.before} list={change.list} side="before" />
          </div>
          <div className={styles.side}>
            <span className={styles.sideLabel}>After</span>
            <Value pieces={change.after} list={change.list} side="after" />
          </div>
        </div>
      </div>
    </li>
  );
}

export interface ReviewChangesDialogProps<T extends ReviewChange> {
  open: boolean;
  /** Only what differs from the stored record. */
  changes: T[];
  /** The save is running: nothing can be pressed again. */
  busy: boolean;
  /** Saves; the popup's only way to write. */
  onConfirm: () => void;
  /** Back to the form with everything as typed. */
  onClose: () => void;
  /** Puts one change back to its stored value. */
  onRevert: (change: T) => void;
}

/**
 * The step between Save and the save itself: every change, old beside new, before it is written.
 *
 * @param props - The changes and what the three actions do.
 * @returns The popup while open, or nothing.
 */
export function ReviewChangesDialog<T extends ReviewChange>({ open, changes, busy, onConfirm, onClose, onRevert }: ReviewChangesDialogProps<T>) {
  const one = changes.length === 1;
  return (
    <Modal
      open={open}
      size="lg"
      busy={busy}
      title="Review changes"
      description={`${changes.length} change${one ? '' : 's'} to save. Check ${one ? 'it' : 'them'}, then save.`}
      onClose={onClose}
      footer={
        <>
          <Button type="button" onClick={onClose} disabled={busy}>
            Keep editing
          </Button>
          <Button type="button" variant="primary" icon={<Save size={16} aria-hidden="true" />} loading={busy} onClick={onConfirm}>
            Save changes
          </Button>
        </>
      }
    >
      <ul className={styles.list}>
        {changes.map((change) => (
          <Change key={change.key} change={change} busy={busy} onRevert={onRevert} />
        ))}
      </ul>
    </Modal>
  );
}
