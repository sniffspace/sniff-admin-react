import { Save } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/ui';
import { ChangesTable } from './ChangesTable';
import type { ReviewChange } from './reviewChanges';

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
 * The step between Save and the save itself: every change in one table before it is written.
 * Field, Before and After head the columns, each changed field names its row, and the old value
 * sits beside the new one (owner, 23 Dec 2026).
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
      <ChangesTable caption="Changes to save" changes={changes} busy={busy} onRevert={onRevert} />
    </Modal>
  );
}
