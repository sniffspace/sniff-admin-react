import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { Badge as BadgeValue, ColumnDef, Entity, Id, ListResult, RowActionDef, SortOrder } from '@/types';
import { useAuth } from '@/context/useAuth';
import { Badge } from '@/components/ui';
import { formatDateTime, formatDay, formatMoney, formatNumber } from '@/lib/format';
import { DateTimeStack } from './DateTimeStack';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from './States';
import { Pagination } from './Pagination';
import { RowActionsMenu } from './RowActionsMenu';
import styles from './ServerTable.module.css';

export interface ServerTableProps<TRow extends Entity> {
  columns: ColumnDef<TRow>[];
  result: ListResult<TRow> | undefined;
  isLoading: boolean;
  isFetching?: boolean;
  error: unknown;
  onRetry?: () => void;
  sortBy?: string;
  sortOrder?: SortOrder;
  onSort?: (key: string) => void;
  onPage: (page: number) => void;
  onPerPage: (perPage: number) => void;
  rowActions?: RowActionDef<TRow>[];
  /** Where a row click goes (usually the detail page). */
  rowTo?: (row: TRow) => string;
  /** Row selection for bulk actions. */
  selectable?: boolean;
  selectedIds?: ReadonlySet<Id>;
  onToggleSelect?: (id: Id) => void;
  onToggleAll?: (ids: Id[]) => void;
  /** A zone for datetime cells (a space's own clock); default is the site clock. */
  zone?: string;
  emptyTitle?: string;
  emptyMessage?: ReactNode;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  /** Hidden column keys (role-wise or user-chosen). */
  hiddenColumns?: ReadonlySet<string>;
}

function cellValue<TRow extends Entity>(row: TRow, column: ColumnDef<TRow>, zone?: string): ReactNode {
  if (column.render) return column.render(row);
  const raw = row[column.key as keyof TRow] as unknown;
  if (raw === null || raw === undefined || raw === '') return <span className={styles.muted}>—</span>;
  switch (column.type) {
    case 'money':
      return formatMoney(raw as number);
    case 'number':
      return formatNumber(raw as number);
    case 'date':
      return formatDay(raw as string);
    case 'datetime':
      return <DateTimeStack text={formatDateTime(raw as string, zone)} />;
    case 'boolean':
      return raw === true || raw === '1' || raw === 1 ? 'Yes' : 'No';
    case 'badge': {
      const badge = raw as BadgeValue;
      return <Badge tone={badge.tone}>{badge.label}</Badge>;
    }
    case 'link':
      return column.to ? <Link to={column.to(row)}>{String(raw)}</Link> : String(raw);
    default:
      return String(raw);
  }
}

/**
 * The one list table. Everything that changes the data (sort, page, per page)
 * is a callback to the server-driven hook; this component only renders.
 */
export function ServerTable<TRow extends Entity>({
  columns,
  result,
  isLoading,
  isFetching = false,
  error,
  onRetry,
  sortBy,
  sortOrder,
  onSort,
  onPage,
  onPerPage,
  rowActions = [],
  rowTo,
  selectable = false,
  selectedIds,
  onToggleSelect,
  onToggleAll,
  zone,
  emptyTitle,
  emptyMessage,
  hasActiveFilters = false,
  onClearFilters,
  hiddenColumns,
}: ServerTableProps<TRow>) {
  const { can } = useAuth();
  const [pending, setPending] = useState<{ action: RowActionDef<TRow>; row: TRow } | null>(null);
  const [busy, setBusy] = useState(false);

  const visible = columns.filter((c) => !hiddenColumns?.has(c.key));
  const actions = rowActions.filter((a) => !a.permission || can(a.permission as `${string}.${string}`));
  const rows = result?.rows ?? [];
  const pageIds = rows.map((r) => r.id);
  const allSelected = selectable && pageIds.length > 0 && pageIds.every((id) => selectedIds?.has(id));
  const someSelected = selectable && pageIds.some((id) => selectedIds?.has(id)) && !allSelected;

  const runAction = async (action: RowActionDef<TRow>, row: TRow) => {
    if (action.confirm) {
      setPending({ action, row });
      return;
    }
    await action.onSelect?.(row);
  };

  const confirmPending = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await pending.action.onSelect?.(pending.row);
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  const initialLoad = isLoading && !result;
  const columnCount = visible.length + Number(selectable) + Number(actions.length > 0);

  return (
    <div className={styles.wrap} aria-busy={initialLoad || isFetching || undefined}>
      {initialLoad && <span className="visually-hidden" role="status">Loading rows…</span>}
      {isFetching && result ? <div className={styles.refetchBar} aria-hidden="true" /> : null}
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {selectable ? (
                <th className={styles.checkCell}>
                  <input
                    type="checkbox"
                    aria-label="Select all rows on this page"
                    disabled={initialLoad}
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected;
                    }}
                    onChange={() => onToggleAll?.(pageIds)}
                  />
                </th>
              ) : null}
              {visible.map((column) => {
                const sortable = Boolean(column.sortable && onSort);
                const sortKey = column.sortKey ?? column.key;
                const active = sortBy === sortKey;
                const Icon = !active ? ArrowUpDown : sortOrder === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={column.key}
                    style={{ width: column.width, textAlign: column.align ?? 'left' }}
                    aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}
                  >
                    {sortable ? (
                      <button type="button" className={`${styles.sortButton} ${active ? styles.sortActive : ''}`} onClick={() => onSort?.(sortKey)}>
                        {column.label}
                        <Icon size={14} aria-hidden="true" />
                      </button>
                    ) : (
                      column.label
                    )}
                  </th>
                );
              })}
              {actions.length ? (
                <th className={styles.actionsHead}>
                  <span className="visually-hidden">Actions</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {initialLoad ? <TableSkeletonRows columns={columnCount} /> : rows.length === 0 ? (
              <tr>
                <td colSpan={columnCount}>
                  <EmptyState
                    title={hasActiveFilters ? 'No results match these filters' : (emptyTitle ?? 'Nothing here yet')}
                    message={
                      hasActiveFilters
                        ? 'Try widening the date range, removing a filter or changing the search.'
                        : emptyMessage
                    }
                    action={
                      hasActiveFilters && onClearFilters ? (
                        <button type="button" className={styles.linkButton} onClick={onClearFilters}>
                          Clear all filters
                        </button>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const selected = selectedIds?.has(row.id) ?? false;
                const rowLink = rowTo?.(row);
                return (
                  <tr key={row.id} className={`${styles.row} ${selected ? styles.rowSelected : ''}`}>
                    {selectable ? (
                      <td className={styles.checkCell}>
                        <input type="checkbox" aria-label={`Select row ${row.id}`} checked={selected} onChange={() => onToggleSelect?.(row.id)} />
                      </td>
                    ) : null}
                    {visible.map((column, index) => (
                      <td key={column.key} style={{ textAlign: column.align ?? 'left' }} className={column.wrap ? styles.wrapCell : styles.cell}>
                        {index === 0 && rowLink && !column.render && column.type !== 'link' ? (
                          <Link to={rowLink} className={styles.rowLink}>
                            {cellValue(row, column, zone)}
                          </Link>
                        ) : (
                          cellValue(row, column, zone)
                        )}
                      </td>
                    ))}
                    {actions.length ? (
                      <td className={styles.actionsCell}>
                        <RowActionsMenu
                          rowId={row.id}
                          items={actions
                            .filter((a) => !a.show || a.show(row))
                            .map((a) => ({
                              key: a.key,
                              label: a.label,
                              icon: a.icon,
                              tone: a.tone,
                              to: a.to ? a.to(row) : undefined,
                              onSelect: a.to ? undefined : () => void runAction(a, row),
                            }))}
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {result ? (
        <Pagination page={result.page} perPage={result.per_page} total={result.total} totalPages={result.total_pages} onPage={onPage} onPerPage={onPerPage} totalIsCapped={result.total_is_capped === true} />
      ) : null}
      {pending ? (
        <ConfirmDialog
          open
          busy={busy}
          tone={pending.action.tone === 'danger' ? 'danger' : 'default'}
          onCancel={() => setPending(null)}
          onConfirm={confirmPending}
          {...pending.action.confirm!(pending.row)}
        />
      ) : null}
    </div>
  );
}
