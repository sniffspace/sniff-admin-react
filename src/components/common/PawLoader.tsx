import { useEffect, useState } from 'react';
import paw from '@/assets/paw.svg';
import { PageSkeleton, SectionSkeleton } from './States';
import styles from './PawLoader.module.css';

export interface PawLoaderProps {
  /** Covers the whole viewport (app boot, sign-in exchange). */
  fullPage?: boolean;
  /** Covers the nearest positioned parent (a card while it saves). */
  overlay?: boolean;
  layout?: 'page' | 'section';
  label?: string;
  /** Shown only after this delay, so a fast answer never flashes a loader (the app uses 250 ms). */
  delayMs?: number;
  size?: number;
}

/**
 * The paw loader - the same mark and feel as the customer app's screen loader:
 * a paw that gently pulses, shown after a short delay, announced to assistive
 * tech through role="status".
 */
export function PawLoader({ fullPage = false, overlay = false, layout = 'page', label = 'Loading…', delayMs = 250, size = 44 }: PawLoaderProps) {
  const [visible, setVisible] = useState(delayMs === 0);
  useEffect(() => {
    if (delayMs === 0) return;
    const timer = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  const className = [styles.wrap, fullPage ? styles.fullPage : '', overlay ? styles.overlay : '', visible ? styles.visible : '']
    .filter(Boolean)
    .join(' ');

  if (!fullPage && !overlay) {
    return (
      <div role="status" aria-live="polite" aria-busy="true">
        <span className="visually-hidden">{label}</span>
        {layout === 'section' ? <SectionSkeleton /> : <PageSkeleton />}
      </div>
    );
  }
  return (
    <div className={className} role="status" aria-live="polite" aria-busy="true">
      <div className={styles.paw} style={{ width: size, height: size }}>
        <img src={paw} alt="" width={size} height={size} />
      </div>
      <span className={styles.label}>{label}</span>
    </div>
  );
}
