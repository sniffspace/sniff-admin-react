import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Card.module.css';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  title?: string;
  description?: string;
  /** Buttons at the right of the title. */
  actions?: ReactNode;
  /** No inner padding (for a table that fills the card). */
  flush?: boolean;
  as?: 'section' | 'div' | 'article';
}

export function Card({ title, description, actions, flush, as: Tag = 'section', className, children, ...rest }: CardProps) {
  return (
    <Tag className={[styles.card, className ?? ''].filter(Boolean).join(' ')} {...rest}>
      {title || actions ? (
        <header className={styles.header}>
          <div>
            {title ? <h2 className={styles.title}>{title}</h2> : null}
            {description ? <p className={styles.description}>{description}</p> : null}
          </div>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </header>
      ) : null}
      <div className={flush ? styles.flush : styles.body}>{children}</div>
    </Tag>
  );
}

/** A KPI tile for the dashboard: label, big number, optional delta line. */
export function StatCard({
  label,
  value,
  note,
  tone = 'neutral',
  icon,
  compact = false,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';
  icon?: ReactNode;
  /** A short tile for the row of figures above a list, so the list starts higher on the screen. */
  compact?: boolean;
}) {
  return (
    <div className={`${styles.stat} ${styles[`stat_${tone}`] ?? ''}`} data-compact={compact ? 'true' : undefined}>
      <div className={styles.statHead}>
        <span className={styles.statLabel}>{label}</span>
        {icon ? (
          <span className={styles.statIcon} aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>
      <div className={styles.statValue}>{value}</div>
      {note ? <div className={styles.statNote}>{note}</div> : null}
    </div>
  );
}
