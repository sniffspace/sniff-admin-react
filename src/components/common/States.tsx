import type { ReactNode } from 'react';
import { Inbox, RefreshCw, TriangleAlert, WifiOff } from 'lucide-react';
import { ApiError, messageOf } from '@/lib/http';
import { Button } from '@/components/ui';
import styles from './States.module.css';

/**
 * Reserves the heading, page actions and content columns of a record while it loads.
 *
 * @returns A decorative placeholder for the surrounding loading status.
 */
export function PageSkeleton() {
  const lines = (card: number, count: number) =>
    Array.from({ length: count }).map((_, i) => <span key={i} className={styles.skeletonCell} style={{ width: `${58 + ((card * 17 + i * 23) % 38)}%` }} />);
  return (
    <div className={styles.pageSkeleton} data-skeleton="page" aria-hidden="true">
      <div className={styles.skeletonHeading}>
        <div>
          <span className={`${styles.skeletonCell} ${styles.skeletonSubtitle}`} />
          <span className={`${styles.skeletonCell} ${styles.skeletonTitle}`} />
          <span className={`${styles.skeletonCell} ${styles.skeletonSubtitle}`} />
        </div>
        <span className={`${styles.skeletonCell} ${styles.skeletonAction}`} data-skeleton="actions" />
      </div>
      {[0, 1, 2].map((row) => (
        <div className={styles.skeletonGrid} key={row}>
          <div className={styles.skeletonCard} data-skeleton-card>
            <span className={`${styles.skeletonCell} ${styles.skeletonCardTitle}`} />
            {lines(row * 2, 6)}
          </div>
          <div className={styles.skeletonCard} data-skeleton-card>
            <span className={`${styles.skeletonCell} ${styles.skeletonCardTitle}`} />
            {lines(row * 2 + 1, 5)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Nothing matched - says WHY (filters? search? truly empty) and what to do. */
export function EmptyState({
  title = 'Nothing here yet',
  message,
  action,
  icon,
}: {
  title?: string;
  message?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className={styles.state} role="status">
      <div className={styles.icon} aria-hidden="true">
        {icon ?? <Inbox size={28} />}
      </div>
      <p className={styles.title}>{title}</p>
      {message ? <p className={styles.message}>{message}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}

/**
 * A request failed: the server's own words under a heading that says what kind of failure it was, and a retry.
 *
 * @param props.error - What the request threw.
 * @param props.onRetry - Asks again; no button is drawn without it.
 * @param props.compact - Draws the smaller block used inside a card or dialog.
 * @returns The alert block.
 */
export function ErrorState({ error, onRetry, compact = false }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const offline = error instanceof ApiError && (error.isNetworkError || error.isTimeout || error.isServerDown);
  /* A missing record is the server's considered answer, not a fault, so it is not headed "Something went wrong". */
  const missing = error instanceof ApiError && error.status === 404;
  const title = offline ? 'Could not reach the server' : missing ? 'Not found' : 'Something went wrong';
  return (
    <div className={`${styles.state} ${compact ? styles.compact : ''}`} role="alert">
      <div className={`${styles.icon} ${styles.iconDanger}`} aria-hidden="true">
        {offline ? <WifiOff size={28} /> : <TriangleAlert size={28} />}
      </div>
      <p className={styles.title}>{title}</p>
      <p className={styles.message}>{messageOf(error)}</p>
      {onRetry ? (
        <div className={styles.action}>
          <Button variant="secondary" icon={<RefreshCw size={16} aria-hidden="true" />} onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Draws a compact block inside an existing card or dialog. */
export function SectionSkeleton() {
  return <div className={styles.sectionSkeleton} data-skeleton="section" aria-hidden="true">
    <span className={styles.skeletonCell} /><span className={styles.skeletonCell} /><span className={styles.skeletonCell} />
  </div>;
}

type SkeletonShape = 'map' | 'records' | 'calendar' | 'chart' | 'messages' | 'metric';
const skeletonParts: Record<SkeletonShape, number> = { map: 1, records: 4, calendar: 35, chart: 7, messages: 3, metric: 4 };

/**
 * Reserves the shape of an asynchronous section without displaying fictitious values.
 *
 * @param props - The content shape and its screen-reader announcement, when needed.
 * @returns The decorative placeholder with one optional loading status.
 */
export function ContentSkeleton({ shape, label }: { shape: SkeletonShape; label?: string }) {
  return <div className={styles.contentSkeleton} data-skeleton={shape}
    role={label ? 'status' : undefined} aria-busy={label ? true : undefined} aria-hidden={label ? undefined : true}>
    {label && <span className="visually-hidden">{label}</span>}
    <div className={styles.shape} aria-hidden="true">
      {Array.from({ length: skeletonParts[shape] }, (_, i) => <span key={i} className={styles.skeletonCell} />)}
    </div>
  </div>;
}

interface LoadingCell {
  key: string;
  group?: string;
  shape?: string;
}

/**
 * Reserves the same cells, groups and content shapes as the visible list.
 * @param props - Visible columns or a count for standalone tables.
 * @returns Decorative rows while the first result loads.
 */
export function TableSkeletonRows({ rows = 8, columns, cells }: { rows?: number; columns: number; cells?: LoadingCell[] }) {
  return Array.from({ length: rows }, (_, row) => (
    <tr key={row} aria-hidden="true" data-skeleton="row">
      {Array.from({ length: columns }, (_, col) => {
        const cell = cells?.[col];
        return (
          <td key={col} data-column={cell?.key} data-group={cell?.group} data-placeholder={cell?.shape}>
            <span className={styles.skeletonCell} style={{ width: `${55 + ((row * 7 + col * 13) % 40)}%` }} />
            {cell?.shape === 'datetime' && <span className={styles.skeletonCell} style={{ width: '50%' }} />}
          </td>
        );
      })}
    </tr>
  ));
}

/** Reserves a header and body for lists that supply their own table after loading. */
export function TableSkeleton({ rows = 8, columns = 6 }: { rows?: number; columns?: number }) {
  return <div role="status" aria-busy="true">
    <span className="visually-hidden">Loading rows…</span>
    <table className={styles.skeletonTable} aria-hidden="true">
      <thead><tr>{Array.from({ length: columns }, (_, i) => <th scope="col" key={i}><span className={styles.skeletonCell} /></th>)}</tr></thead>
      <tbody><TableSkeletonRows rows={rows} columns={columns} /></tbody>
    </table>
  </div>;
}
