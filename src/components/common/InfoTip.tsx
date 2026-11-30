import { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import styles from './InfoTip.module.css';

export interface InfoTipProps {
  /** What the icon explains. Shown on hover or keyboard focus, and read out by a screen reader. */
  text: string;
  /** What the icon itself is called, for a screen reader (e.g. "About this refund"). */
  label: string;
  className?: string;
}

/**
 * A small information icon that shows its text on hover, and on keyboard focus for
 * anyone not using a mouse. The text is in the page and tied to the icon with
 * aria-describedby, so it is never hover-only knowledge: a screen reader reads it
 * when the icon is reached, and Escape closes it.
 */
export function InfoTip({ text, label, className }: InfoTipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!text.trim()) return null;
  return (
    <span className={[styles.wrap, className ?? ''].filter(Boolean).join(' ')} ref={wrap}>
      <button
        type="button"
        className={styles.trigger}
        aria-label={label}
        aria-describedby={`${id}-tip`}
        aria-expanded={open}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
      >
        <Info size={15} aria-hidden="true" />
      </button>
      <span id={`${id}-tip`} role="tooltip" className={[styles.tip, open ? styles.tipOpen : ''].filter(Boolean).join(' ')}>
        {text}
      </span>
    </span>
  );
}
