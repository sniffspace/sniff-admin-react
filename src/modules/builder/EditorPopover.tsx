import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, X } from 'lucide-react';
import styles from './DesignTools.module.css';

interface Props {
  open: boolean;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  size?: 'sm' | 'md' | 'lg';
  backLabel?: string;
  contentHeading?: boolean;
  /** The panel edits the chosen layer, so layer shortcuts keep working beside it. */
  layerSettings?: boolean;
}

/**
 * Leaves the toolbar and Layers available alongside a non-modal editor.
 *
 * @param props - The editor heading, content and close controls.
 * @returns An anchored dialog or a phone sheet while the editor is open.
 */
export function EditorPopover({ open, title, contentHeading, children, actions, onClose, busy = false, size = 'md', backLabel = 'Back to Layers', layerSettings = false }: Props) {
  const heading = useId();
  const panel = useRef<HTMLDivElement>(null);
  const startedInside = useRef(false);
  const [position, setPosition] = useState<{ left: number; width: number; top: number }>();

  useLayoutEffect(() => {
    if (!open) return;
    startedInside.current = false;
    const canvas = document.querySelector<HTMLElement>('[data-builder-canvas]');
    const measure = (event?: Event) => {
      if (event?.target instanceof Node && panel.current?.contains(event.target)) return;
      const rect = canvas?.getBoundingClientRect();
      const margin = 12;
      const available = window.innerWidth - margin * 2;
      const left = Math.max(margin, Math.min((rect?.left ?? 0) + margin, window.innerWidth - 410 - margin));
      const width = Math.min(available, window.innerWidth - left - margin, size === 'lg' ? 720 : 410);
      // The editor can open below a wrapped toolbar, with less than one panel height left.
      const top = Math.max(margin, Math.min((rect?.top ?? 72) + 8, window.innerHeight * 0.25 - margin));
      setPosition(previous => previous?.left === left && previous.width === width && previous.top === top
        ? previous : { left, width, top });
    };
    measure();
    const observer = canvas && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null;
    if (canvas) observer?.observe(canvas);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, size]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected && document.activeElement === document.body) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || busy || event.defaultPrevented || event.isComposing) return;
      const dialogs = document.querySelectorAll('[role="dialog"],[role="alertdialog"],[role="menu"]');
      if (dialogs[dialogs.length - 1] !== panel.current) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, busy, onClose]);

  /**
   * Stops a double-click on a layer from operating a control that just appeared under the pointer.
   *
   * @param event - A mouse press or click, including native selection and checkbox activation.
   * @returns Nothing. Keyboard activation and clicks begun in this editor are left untouched.
   */
  function guardOpeningClick(event: MouseEvent<HTMLDivElement>) {
    if (event.detail === 1) startedInside.current = true;
    if (event.detail > 1 && !startedInside.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  if (!open) return null;
  return createPortal(
    <div ref={panel} className={styles.editPopup} role="dialog" tabIndex={-1} aria-labelledby={heading} style={position} data-layer-settings={layerSettings || undefined}
      onMouseDownCapture={guardOpeningClick} onClickCapture={guardOpeningClick}>
      <header>
        <button type="button" disabled={busy} onClick={onClose} className={styles.popBack}>
          <ArrowLeft size={16} aria-hidden="true" />{backLabel}
        </button>
        <button type="button" disabled={busy} onClick={onClose} aria-label="Close editor">
          <X size={17} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.popBody}>
        <h2 hidden={contentHeading} className={styles.popTitle} id={heading}>{title}</h2>
        {children}
      </div>
      {actions && <div className={styles.popActions}>{actions}</div>}
    </div>,
    document.body,
  );
}
