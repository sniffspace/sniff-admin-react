import type { ReactNode, RefCallback } from 'react';
import { ScrollCue } from './ScrollCue';
import styles from './ServerTable.module.css';

/**
 * Pins a list's scroll control to the upper edge of its own footer.
 *
 * @param props - The list direction, scroll action and optional pagination.
 * @returns The sticky group shared by the list controls.
 */
export function ListScrollCue({ direction, indicatorRef, onClick, footer }: {
  direction: 'up' | 'down' | null;
  indicatorRef: RefCallback<HTMLButtonElement>;
  onClick: () => void;
  footer?: ReactNode;
}) {
  return (
    <div className={styles.recordDock} data-list-dock="">
      <ScrollCue direction={direction} indicatorRef={indicatorRef} onClick={onClick} />
      {footer}
    </div>
  );
}
