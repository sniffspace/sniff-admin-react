import type { RefCallback } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import styles from './Pagination.module.css';

/**
 * Renders a direction button whose background fills with its surface's scroll progress.
 *
 * @param props - The scroll action, button ref, accessible labels and placement.
 * @returns The scroll button when the surface overflows.
 */
export function ScrollCue({ direction, indicatorRef, onClick, downLabel = 'Scroll to more rows', upLabel = 'Back to first row', scope = 'local', controls }: {
  direction: 'up' | 'down' | null;
  indicatorRef: RefCallback<HTMLButtonElement>;
  onClick: () => void;
  downLabel?: string;
  upLabel?: string;
  scope?: 'local' | 'menu' | 'page';
  controls?: string;
}) {
  if (!direction) return null;
  const Icon = direction === 'up' ? ArrowUp : ArrowDown;
  const label = direction === 'up' ? upLabel : downLabel;
  return (
    <button type="button" ref={indicatorRef} data-direction={direction} data-scroll-control={scope}
      aria-controls={controls} className={styles.down} aria-label={label} title={label} onClick={onClick}>
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}
