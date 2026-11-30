import { useId, useLayoutEffect, useRef, useState } from 'react';

import styles from './ReadMore.module.css';

/**
 * Long written text, cut to a few lines with "Read more" / "Read less".
 * The button only appears when the text really is longer than the lines shown,
 * so a short answer looks exactly as it did before.
 *
 * @param props.text - The text to show; line breaks are kept.
 * @param props.lines - How many lines show before the cut (default 4).
 * @param props.className - Extra class for the paragraph (the caller's own text style).
 * @returns The paragraph and, when needed, its toggle button.
 */
export function ReadMore({ text, lines = 4, className }: { text: string; lines?: number; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  /* Measured while clamped: taller content than box means there is more to read. Measured again
     when the text or the width changes (a narrower card wraps the same text over more lines). */
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      if (!el.classList.contains(styles.clamped ?? '')) return;
      setLong(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, lines, open]);

  return (
    <div className={styles.wrap}>
      <p
        ref={ref}
        id={id}
        className={[styles.text, open ? '' : styles.clamped, className ?? ''].filter(Boolean).join(' ')}
        style={{ ['--read-more-lines' as string]: lines }}
      >
        {text}
      </p>
      {long || open ? (
        <button type="button" className={styles.toggle} aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
          {open ? 'Read less' : 'Read more'}
        </button>
      ) : null}
    </div>
  );
}
