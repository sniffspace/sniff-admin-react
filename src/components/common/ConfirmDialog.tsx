import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui';
import styles from './ConfirmDialog.module.css';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** Names the record and the consequence: "Space 'Kimz Dog Park' will disappear from search." */
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  /** Asks the person to type this word (e.g. DELETE) before a destructive action goes through. */
  typeToConfirm?: string;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Keeps focus inside the confirmation until it closes, then restores the trigger.
 *
 * @param props - Confirmation details, optional typed safeguard and action handlers.
 * @returns An accessible alert dialog while open.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  typeToConfirm,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // A changed record must disable confirmation immediately, before any focus effect runs.
  const prompt = typeToConfirm && typeof message === 'string' ? message : null;
  const [entry, setEntry] = useState<{ prompt: string | null; word: string } | null>(null);
  const typed = entry?.prompt === prompt ? entry.word : '';

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setEntry(null);
    (busy ? panelRef.current : cancelRef.current)?.focus();
  }, [open, busy, title, typeToConfirm, prompt]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;

    /**
     * Keeps Tab within the current set of enabled controls, including the typed confirmation.
     *
     * @param event - Keyboard input from inside this dialog.
     * @returns Nothing.
     */
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onCancel();
        return;
      }
      if (event.key !== 'Tab') return;
      event.stopPropagation();
      const controls = [...panel.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')]
        .filter(control => control.tabIndex >= 0 && !control.matches(':disabled, input[type="hidden"]') &&
          !control.closest('[hidden], [inert]') && control.checkVisibility?.({ visibilityProperty: true }) !== false);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || !last) {
        event.preventDefault();
        panel.focus();
      } else if (document.activeElement === panel || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    panel.addEventListener('keydown', onKey);
    return () => panel.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;
  const canConfirm = !typeToConfirm || typed.trim().toUpperCase() === typeToConfirm.toUpperCase();

  return createPortal(
    <div className={styles.scrim}>
      <button type="button" className={styles.backdrop} tabIndex={-1} aria-label="Close dialog" disabled={busy} onClick={onCancel} />
      <div ref={panelRef} className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby={titleId}
        aria-describedby={messageId} aria-busy={busy || undefined} tabIndex={-1}>
        <div className={`${styles.icon} ${tone === 'danger' ? styles.iconDanger : ''}`} aria-hidden="true">
          <TriangleAlert size={22} />
        </div>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        <div id={messageId} className={styles.message}>
          {message}
        </div>
        {typeToConfirm ? (
          <label className={styles.typeLabel}>
            Type <strong>{typeToConfirm}</strong> to continue
            <input
              className={styles.typeInput}
              disabled={busy}
              value={typed}
              onChange={(e) => setEntry({ prompt, word: e.target.value })}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        ) : null}
        <div className={styles.actions}>
          <Button ref={cancelRef} variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={() => void onConfirm()}
            loading={busy}
            disabled={!canConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
