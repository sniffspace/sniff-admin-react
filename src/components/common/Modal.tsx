import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import styles from './Modal.module.css';

export interface ModalProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Buttons at the bottom right (Cancel / Save). */
  footer?: ReactNode;
  onClose: () => void;
  /** While a save runs, Escape and the backdrop do nothing. */
  busy?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

/**
 * Finds controls available to the keyboard, including controls added after the dialog opened.
 * @param panel - The current form dialog.
 * @returns The enabled tab stops in document order.
 */
function tabStops(panel: HTMLElement) {
  const controls = panel.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]');
  return [...controls].filter(control =>
    control.tabIndex >= 0 && !control.matches(':disabled, input[type="hidden"]') &&
    !control.closest('[hidden], [inert]') && (control.checkVisibility?.({ visibilityProperty: true }) ?? true));
}

/**
 * Leaves keyboard events to a nested dialog or confirmation while it is open.
 * @param panel - The form dialog handling the key.
 * @returns Whether this dialog is the current modal layer.
 */
function isTopDialog(panel: HTMLElement) {
  const dialogs = document.querySelectorAll('[aria-modal="true"]:is([role="dialog"], [role="alertdialog"])');
  return dialogs[dialogs.length - 1] === panel;
}

/* How long after opening a double click still belongs to the press that opened the popup. */
const OPENING_DOUBLE_CLICK_MS = 600;

/**
 * Contains keyboard focus inside a form until it closes and then restores the opener.
 * @param props - Content, busy state and close action.
 * @returns The modal portal while open, or null.
 */
export function Modal({ open, title, description, children, footer, onClose, busy = false, size = 'md' }: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scrim = scrimRef.current;
    if (!open || !scrim) return;
    const openedAt = performance.now();
    /**
     * Drops the second click of the double click that opened the popup. The popup appears under
     * the pointer, so that click would land on its backdrop (closing it) or on one of its buttons
     * (saving or undoing something nobody chose).
     * @param event - A click anywhere in the popup, before the popup's own handlers see it.
     * @returns Nothing.
     */
    const dropOpeningDoubleClick = (event: MouseEvent) => {
      if (event.detail < 2 || performance.now() - openedAt >= OPENING_DOUBLE_CLICK_MS) return;
      event.stopPropagation();
      event.preventDefault();
    };
    scrim.addEventListener('click', dropOpeningDoubleClick, true);
    return () => scrim.removeEventListener('click', dropOpeningDoubleClick, true);
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel || !isTopDialog(panel)) return;
    const items = tabStops(panel);
    if (items.some(item => item === document.activeElement)) return;
    const field = items.find(item => item.matches('input, select, textarea'));
    (field ?? items[0] ?? panel).focus();
  }, [open, busy]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;

    /**
     * Wraps Tab in both directions, including while every control is disabled during a save.
     * @param event - Keyboard input received while the form is open.
     * @returns Nothing.
     */
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || (event.key !== 'Tab' && event.key !== 'Escape')) return;
      if (!isTopDialog(panel)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busy) onClose();
        return;
      }
      const items = tabStops(panel);
      const head = items[0];
      const tail = items[items.length - 1];
      if (!head || !tail) {
        event.preventDefault();
        panel.focus();
      } else if (!panel.contains(document.activeElement) || document.activeElement === panel ||
        document.activeElement === (event.shiftKey ? head : tail)) {
        event.preventDefault();
        (event.shiftKey ? tail : head).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  return createPortal(
    <div ref={scrimRef} className={styles.scrim}>
      <button type="button" className={styles.backdrop} tabIndex={-1} aria-label="Close dialog" disabled={busy} onClick={onClose} />
      <div
        ref={panelRef}
        className={`${styles.panel} ${styles[size]}`}
        role="dialog"
        aria-modal="true"
        aria-busy={busy || undefined}
        tabIndex={-1}
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
      >
        <header className={styles.head}>
          <div>
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
            {description ? (
              <p id={descId} className={styles.description}>
                {description}
              </p>
            ) : null}
          </div>
          <button type="button" className={styles.close} onClick={onClose} disabled={busy} aria-label="Close">
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className={styles.body}>{children}</div>
        {footer ? <footer className={styles.foot}>{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
