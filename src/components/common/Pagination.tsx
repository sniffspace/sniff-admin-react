import { ChevronLeft, ChevronRight, Rows3 } from 'lucide-react';
import type { ServerPagination } from '@/types';
import { selectClassName } from '@/components/ui';
import styles from './Pagination.module.css';

export interface PaginationProps {
  pagination?: ServerPagination<number | null>;
  onPage: (page: number) => void;
  onPerPage: (perPage: number) => void;
}

/** Renders the page the API returned and requests only destinations it provides. */
export function Pagination({ pagination, onPage, onPerPage }: PaginationProps) {
  if (!pagination) return null;
  const { page, previous_page: previous, next_page: next } = pagination;
  return (
    <nav className={styles.bar} aria-label="Pagination">
      <div className={styles.summaryGroup}><Rows3 size={16} aria-hidden="true" /><p className={styles.summary} aria-live="polite">
        {pagination.summary}
      </p></div>
      <div className={styles.right}>
        <label className={styles.perPage}>
          <span>Rows per page</span>
          <select aria-label="Rows per page" className={selectClassName} value={pagination.per_page} onChange={(e) => onPerPage(Number(e.target.value))}>
            {pagination.per_page_options.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <ul className={styles.pages}>
          <li>
            <button type="button" className={styles.pageButton} onClick={() => previous !== null && onPage(previous)} disabled={previous === null} aria-label="Previous page">
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
          </li>
          {pagination.pages.map((item, index) =>
            item === null ? (
              <li key={`gap-${index}`} className={styles.gap} aria-hidden="true">
                …
              </li>
            ) : (
              <li key={item} className={item === page ? styles.currentSlot : styles.numberSlot}>
                <button
                  type="button"
                  className={`${styles.pageButton} ${item === page ? styles.current : ''}`}
                  onClick={() => onPage(item)}
                  aria-current={item === page ? 'page' : undefined}
                  aria-label={`Page ${item === page ? pagination.compact_label || item : item}`}
                >
                  {item === page ? <><span className={styles.desktopNumber}>{item.toLocaleString('en-AU')}</span><span className={styles.mobileTotal}>{pagination.compact_label || item}</span></> : item}
                </button>
              </li>
            ),
          )}
          <li>
            <button type="button" className={styles.pageButton} onClick={() => next !== null && onPage(next)} disabled={next === null} aria-label="Next page">
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>
        </ul>
      </div>
    </nav>
  );
}
