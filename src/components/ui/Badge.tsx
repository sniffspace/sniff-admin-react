import type { ReactNode } from 'react';
import type { BadgeTone } from '@/types';
import styles from './Badge.module.css';

export function Badge({ tone = 'neutral', children, dot = false }: { tone?: BadgeTone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`${styles.badge} ${styles[tone] ?? ''}`} data-badge={tone}>
      {dot ? <span className={styles.dot} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/** The app's "0"/"1" flags and booking statuses, mapped once. */
export function flagBadge(value: '0' | '1' | boolean | null | undefined, labels: [string, string] = ['Off', 'On']) {
  const on = value === '1' || value === true;
  return <Badge tone={on ? 'success' : 'neutral'} dot>{on ? labels[1] : labels[0]}</Badge>;
}
