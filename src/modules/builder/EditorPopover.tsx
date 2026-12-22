import { useContext, useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, PencilLine } from 'lucide-react';
import { StudioDockContext } from './studioDock';
import fields from './EditorFields.module.css';
import styles from './EditorPopover.module.css';

interface Props {
  open: boolean;
  title: string;
  /** A small line under the title that says where the part sits on the page. */
  detail?: string;
  children: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  backLabel?: string;
  /** The panel edits the chosen layer, so layer shortcuts keep working beside it. */
  layerSettings?: boolean;
  /** Puts a Rename button in the heading: what a screen reader calls it, and what a press opens. */
  nameTool?: { label: string; disabled?: boolean; run: () => void };
}

/**
 * Opens one editor tool in the side panel, so the page stays in view and every tool is in the same
 * place. On a phone, where there is no side panel, the same tool is a sheet at the foot of the screen.
 *
 * @param props - The tool's heading, content and what closing it does.
 * @returns A dialog that leaves the page and the bar above it usable, while the tool is open.
 */
export function EditorPopover({ open, title, detail, children, actions, onClose, busy = false, backLabel = 'Back to Layers', layerSettings = false, nameTool }: Props) {
  const heading = useId();
  const panel = useRef<HTMLDivElement>(null);
  const startedInside = useRef(false);
  const dock = useContext(StudioDockContext);
  const showPanel = dock?.setHidden;
  // The side panel is drawn just before the tools that open in it.
  const ready = open && (!dock || dock.host !== null);

  useEffect(() => {
    if (!ready) return;
    showPanel?.(false);
    startedInside.current = false;
    const previous = document.activeElement;
    const field = panel.current?.querySelector<HTMLElement>('[data-initial-focus]');
    (field ?? panel.current)?.focus({ preventScroll: !field });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected && document.activeElement === document.body) {
        // A pasted layer can replace the original selection. Other commands return to their own trigger.
        const current = previous.matches('[data-layer-name]')
          ? previous.closest('[data-layer-keys]')?.querySelector<HTMLElement>('[data-layer-name][aria-pressed="true"]')
          : null;
        (current ?? previous).focus({ preventScroll: true });
      }
    };
  }, [ready, showPanel]);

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

  if (!ready) return null;
  return createPortal(
    <div ref={panel} className={styles.panel} role="dialog" tabIndex={-1} aria-labelledby={heading} aria-describedby={detail ? heading + '-detail' : undefined} data-layer-settings={layerSettings || undefined}
      onMouseDownCapture={guardOpeningClick} onClickCapture={guardOpeningClick}>
      <header className={styles.head}>
        <button type="button" disabled={busy} onClick={onClose} className={styles.back} aria-label={backLabel} title={backLabel}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <div className={styles.name}>
          <h2 className={styles.title} id={heading} title={title}>{title}</h2>
          {detail && <p className={styles.detail} id={heading + '-detail'} title={detail}>{detail}</p>}
        </div>
        {nameTool && <button type="button" disabled={busy || nameTool.disabled} onClick={nameTool.run} className={styles.tool} aria-haspopup="dialog" aria-label={nameTool.label} title="Rename">
          <PencilLine size={17} aria-hidden="true" />
        </button>}
      </header>
      <div className={`${styles.body} ${fields.fields}`}>{children}</div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>,
    dock?.host ?? document.body,
  );
}
