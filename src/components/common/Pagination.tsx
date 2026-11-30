import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PER_PAGE_OPTIONS } from '@/types';
import { formatNumber } from '@/lib/format';
import { selectClassName } from '@/components/ui';
import styles from './Pagination.module.css';

export interface PaginationProps {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
  onPage: (page: number) => void;
  onPerPage: (perPage: number) => void;
  /** Big tables answer a capped count ("10,000+"); the pager then shows that instead of an exact total. */
  totalIsCapped?: boolean;
}

/** 1 … 4 5 [6] 7 8 … 42 - at most seven slots, ellipses where pages are skipped. */
export function pageItems(page: number, totalPages: number): Array<number | 'gap'> {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const items: Array<number | 'gap'> = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);
  if (start > 2) items.push('gap');
  for (let p = start; p <= end; p++) items.push(p);
  if (end < totalPages - 1) items.push('gap');
  items.push(totalPages);
  return items;
}

export function Pagination({ page, perPage, total, totalPages, onPage, onPerPage, totalIsCapped = false }: PaginationProps) {
  const first = total === 0 ? 0 : (page - 1) * perPage + 1;
  const last = Math.min(page * perPage, total);
  const totalLabel = totalIsCapped ? `${formatNumber(total)}+` : formatNumber(total);

  return (
    <nav className={styles.bar} aria-label="Pagination">
      <p className={styles.summary} aria-live="polite">
        {total === 0 ? 'No rows' : `Showing ${formatNumber(first)}–${formatNumber(last)} of ${totalLabel}`}
      </p>
      <div className={styles.right}>
        <label className={styles.perPage}>
          <span>Rows per page</span>
          <select className={selectClassName} value={perPage} onChange={(e) => onPerPage(Number(e.target.value))}>
            {PER_PAGE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <ul className={styles.pages}>
          <li>
            <button type="button" className={styles.pageButton} onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
          </li>
          {pageItems(page, Math.max(1, totalPages)).map((item, index) =>
            item === 'gap' ? (
              <li key={`gap-${index}`} className={styles.gap} aria-hidden="true">
                …
              </li>
            ) : (
              <li key={item}>
                <button
                  type="button"
                  className={`${styles.pageButton} ${item === page ? styles.current : ''}`}
                  onClick={() => onPage(item)}
                  aria-current={item === page ? 'page' : undefined}
                  aria-label={`Page ${item}`}
                >
                  {item}
                </button>
              </li>
            ),
          )}
          <li>
            <button type="button" className={styles.pageButton} onClick={() => onPage(page + 1)} disabled={page >= totalPages} aria-label="Next page">
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>
        </ul>
      </div>
    </nav>
  );
}
