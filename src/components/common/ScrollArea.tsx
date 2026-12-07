import type { ReactNode } from 'react';
import { useScrollHint } from '@/hooks/useScrollHint';
import { ListScrollCue } from './PageScrollCue';
import styles from './ServerTable.module.css';

/** Keeps a long record section scrollable with a cue, leaving its surrounding actions in place. */
export function ScrollArea({ label, children, footer, secondary = false }: { label: string; children: ReactNode; footer?: ReactNode; secondary?: boolean }) {
  const { scrollRef, direction, indicatorRef, scroll } = useScrollHint();
  return <div className={styles.recordArea} data-scroll-surface="" data-secondary-scroll={secondary || undefined}>
    <div ref={scrollRef} className={styles.recordScroll} role="region" aria-label={label}>{children}</div>
    <ListScrollCue direction={direction} indicatorRef={indicatorRef} onClick={scroll} footer={footer} />
  </div>;
}
