import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import styles from './Lightbox.module.css';

export interface LightboxProps {
  images: string[];
  /** Index shown; null = closed. */
  index: number | null;
  title: string;
  onIndex: (index: number) => void;
  onClose: () => void;
}

/**
 * The photo viewer the app uses on a space page: dark backdrop, the photo whole,
 * previous / next, a thumbnail strip with the current one marked, and a close
 * button. Arrow keys move, Escape closes, focus returns to what opened it.
 */
export function Lightbox({ images, index, title, onIndex, onClose }: LightboxProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const open = index !== null && images.length > 0;
  const count = images.length;
  const current = open ? Math.min(Math.max(index, 0), count - 1) : 0;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (count > 1 && event.key === 'ArrowRight') onIndex((current + 1) % count);
      if (count > 1 && event.key === 'ArrowLeft') onIndex((current - 1 + count) % count);
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, [open, current, count, onClose, onIndex]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`lightbox-thumb-${current}`)?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [open, current]);

  if (!open) return null;

  return createPortal(
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label={`${title} photos`}>
      <button type="button" className={styles.scrim} aria-label="Close photos" tabIndex={-1} onClick={onClose} />
      <button ref={closeRef} type="button" className={`${styles.control} ${styles.close}`} aria-label="Close photo viewer" onClick={onClose}>
        <X size={24} aria-hidden="true" />
      </button>
      <p className={styles.counter} aria-live="polite">
        {current + 1} / {count}
      </p>
      <img className={styles.image} src={images[current]} alt={`${title}, ${current + 1} of ${count}`} />
      {count > 1 ? (
        <>
          <button type="button" className={`${styles.control} ${styles.prev}`} aria-label="Previous photo" onClick={() => onIndex((current - 1 + count) % count)}>
            <ChevronLeft size={30} aria-hidden="true" />
          </button>
          <button type="button" className={`${styles.control} ${styles.next}`} aria-label="Next photo" onClick={() => onIndex((current + 1) % count)}>
            <ChevronRight size={30} aria-hidden="true" />
          </button>
          <div className={styles.thumbs}>
            {images.map((url, i) => (
              <button
                key={`${url}-${i}`}
                id={`lightbox-thumb-${i}`}
                type="button"
                className={`${styles.thumb} ${i === current ? styles.thumbActive : ''}`}
                aria-label={`View ${title} photo ${i + 1} of ${count}`}
                aria-current={i === current ? 'true' : undefined}
                onClick={() => onIndex(i)}
              >
                <img src={url} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>,
    document.body,
  );
}
