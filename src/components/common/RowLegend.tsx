import type { RowTone, StatusDef } from '@/types';
import styles from './RowLegend.module.css';

/** The colour's name a screen reader says before each status, so "the red rows" can be followed without seeing them. */
const COLOUR_NAMES: Record<RowTone, string> = { success: 'Green', info: 'Blue', warning: 'Amber', danger: 'Red', neutral: 'Grey', violet: 'Purple' };

export interface RowLegendProps {
  /** Every status the list can show, each with the colour its badge and its rows carry. */
  items: readonly StatusDef[];
}

/**
 * The colour key of a list whose rows carry their status colour (ServerTable `rowTone`): a dot of each
 * status's colour beside its name. It sits at the end of the list's toolbar (FilterPanel `aside`),
 * where it explains the table without pushing it down.
 *
 * @param {RowLegendProps} props - The list's statuses and their colours.
 * @returns {JSX.Element} The key, announced as a note named "What the row colours mean".
 */
export function RowLegend({ items }: RowLegendProps) {
  return (
    <div className={styles.legend} role="note" aria-label="What the row colours mean">
      <span className={styles.title}>Row colours</span>
      <ul className={styles.items}>
        {items.map((item) => (
          <li key={item.label} className={styles.item}>
            <span className={styles.dot} data-row-tone={item.tone} aria-hidden="true" />
            <span className="visually-hidden">{COLOUR_NAMES[item.tone]}: </span>
            {item.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
