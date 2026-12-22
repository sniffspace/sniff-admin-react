import { useContext, useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { Badge as BadgeValue, ColumnDef, Entity, Id, ListResult, ServerPagination, RowActionDef, RowTone, SortOrder } from '@/types';
import { useAuth } from '@/context/useAuth';
import { Badge } from '@/components/ui';
import { formatDay, formatMoney, formatNumber } from '@/lib/format';
import { Timestamp } from './Timestamp';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from './States';
import { ListScrollCue } from './PageScrollCue';
import { Pagination } from './Pagination';
import { useScrollHint } from '@/hooks/useScrollHint';
import { useFitToScreen } from './useFitToScreen';
import { ColumnControls } from '@/components/columns/ColumnControls';
import { ColumnContext, hiddenFor, normaliseHidden } from '@/components/columns/columnModel';
import { RowActionsMenu } from './RowActionsMenu';
import styles from './ServerTable.module.css';

export interface ServerTableProps<TRow extends Entity> {
  columns: ColumnDef<TRow>[];
  /** Server totals keyed by column so changing visibility never shifts the amounts. */
  totals?: { label: ReactNode; cells: Partial<Record<ColumnDef<TRow>['key'], ReactNode>> };
  result: (Pick<ListResult<TRow>, 'rows' | 'page' | 'per_page'> & { pagination?: ServerPagination<number | null>; total?: number | null; total_pages?: number | null }) | undefined;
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
  rowTools?: (row: TRow) => ReactNode;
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
  /**
   * A row's status colour (owner, 3 Dec 2026): the row is tinted with it across its whole width and
   * carries a bar at its start. Give it the colour of the row's status badge, and put a `RowLegend`
   * of the list's statuses in the toolbar so the colours are explained; colour is never the only
   * sign, the badge says the status in words. A list without a status leaves it out.
   */
  rowTone?: (row: TRow) => RowTone | null | undefined;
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
      /* Every list's date opens the same conversion card (owner, 4 Dec 2026). */
      return <Timestamp value={raw as string} zone={zone} stack />;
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
  rowTools,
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
  totals,
  rowTone,
}: ServerTableProps<TRow>) {
  const { can } = useAuth();
  const [pending, setPending] = useState<{ action: RowActionDef<TRow>; row: TRow } | null>(null);
  const [busy, setBusy] = useState(false);
  const { viewport, scrollRef, direction, indicatorRef, scroll } = useScrollHint<HTMLElement>();
  useFitToScreen(viewport);
  const firstRowId = result?.rows[0]?.id;
  useLayoutEffect(() => { if (viewport) viewport.scrollTop = 0; }, [viewport, result?.page, result?.per_page, firstRowId, sortBy, sortOrder]);

  const session = useContext(ColumnContext);
  const [columnHost, setColumnHost] = useState<HTMLSpanElement | null>(null);
  // Keep the dialog mounted when hiding its own heading moves the button to another column.
  const pickerAnchor = session && !session.toolbar ? <span className={styles.columnTools} ref={setColumnHost} /> : null;
  const [draft, preview] = useState<string[] | null>(null);
  // Permission filtering comes before preferences, including in the column picker.
  const permitted = columns.filter(column => !hiddenColumns?.has(column.key));
  const fields = permitted.map((column, index) => ({
    key: column.key, label: column.label, group: column.group,
    alwaysVisible: column.alwaysVisible || (index === 0 && Boolean(rowTo || totals)),
  }));
  const hidden = normaliseHidden(fields, session?.state?.enabled ? draft ?? hiddenFor(session) : []);
  const visible = permitted.filter(column => !hidden.has(column.key));
  const hiddenSort = permitted.find(column => hidden.has(column.key) && sortBy === (column.sortKey ?? column.key));
  const firstTotal = totals ? visible.findIndex(column => Object.hasOwn(totals.cells, column.key)) : -1;
  const actions = rowActions.filter((a) => !a.permission || can(a.permission as `${string}.${string}`));
  const groups: Array<{ label?: string; span: number }> = [];
  if (visible.some(column => column.group)) {
    const labels = visible.map(column => column.group);
    if (selectable) labels.unshift(undefined);
    if (actions.length) labels.push(undefined);
    for (const label of labels) {
      const last = groups.at(-1);
      if (last && last.label === label) last.span++;
      else groups.push({ label, span: 1 });
    }
  }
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
      {session && <ColumnControls host={session.toolbar ?? columnHost} fields={fields} count={visible.length} preview={preview}
        sorted={hiddenSort && hiddenSort.label + (sortOrder === 'desc' ? ' ↓' : ' ↑')} />}
      {initialLoad && <span className="visually-hidden" role="status">Loading rows…</span>}
      {isFetching && result ? <div className={styles.refetchBar} aria-hidden="true" /> : null}
      <div className={styles.recordArea} data-scroll-surface="">
      {/* A named section is the native region: the rows scroll sideways inside it and the keyboard can reach them. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The named scroll region must support keyboard scrolling even when its cells have no controls. */}
      <section ref={scrollRef} className={styles.scroll} tabIndex={0} aria-label="Table rows">
        <table className={styles.table}>
          {groups.map(({ span }, index) => <colgroup key={index} span={span} />)}
          <thead>
            {groups.length > 0 && (
              <tr className={styles.groupHead}>
                {groups.map(({ label, span }, index) => (
                  <th key={index} scope="colgroup" data-group={label} colSpan={span} aria-hidden={label ? undefined : true}>{label}</th>
                ))}
              </tr>
            )}
            <tr>
              {selectable ? (
                <th scope="col" className={styles.checkCell}>
                  <input
                    type="checkbox"
                    aria-label="Select all rows on this page"
                    disabled={!pageIds.length}
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected;
                    }}
                    onChange={() => onToggleAll?.(pageIds)}
                  />
                </th>
              ) : null}
              {visible.map((column, index) => {
                const sortable = Boolean(column.sortable && onSort);
                const sortKey = column.sortKey ?? column.key;
                const active = sortBy === sortKey;
                const Icon = !active ? ArrowUpDown : sortOrder === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={column.key}
                    data-column={column.key} data-group={column.group}
                    scope="col"
                    style={{ width: column.width, textAlign: column.align ?? 'left' }}
                    aria-label={!actions.length && index === 0 && session ? column.label : undefined}
                    aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}
                  >
                    {!actions.length && index === 0 && pickerAnchor}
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
                <th scope="col" className={styles.actionsHead} aria-label="Actions">
                  <span className={styles.actionsLabel}>Actions</span>
                  {pickerAnchor}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {initialLoad ? <TableSkeletonRows columns={columnCount} cells={[
              ...(selectable ? [{ key: 'select', shape: 'check' }] : []),
              ...visible.map(column => ({
                key: column.key, group: column.group,
                shape: column.type ?? (/(?:status|role|account_label|dogs)$/.test(column.key) ? 'badge' : 'text'),
              })),
              ...(actions.length ? [{ key: 'actions', shape: 'tools' }] : []),
            ]} /> : rows.length === 0 ? (
              <tr>
                <td colSpan={columnCount}>
                  <div className={styles.emptyContent}><EmptyState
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
                  /></div>
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const selected = selectedIds?.has(row.id) ?? false;
                const tone = rowTone?.(row) ?? undefined;
                const rowLink = rowTo?.(row);
                return (
                  <tr key={row.id} className={selected ? `${styles.row} ${styles.rowSelected}` : styles.row} data-row-tone={tone}>
                    {selectable ? (
                      <td className={styles.checkCell}>
                        <input type="checkbox" aria-label={`Select row ${row.id}`} checked={selected} onChange={() => onToggleSelect?.(row.id)} />
                      </td>
                    ) : null}
                    {visible.map((column, index) => (
                      <td key={column.key} data-column={column.key} data-group={column.group} data-kind={column.type} style={{ textAlign: column.align ?? 'left' }} className={column.wrap ? styles.wrapCell : styles.cell}>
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
                        {rowTools?.(row)}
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
                              state: a.to && a.state ? a.state(row) : undefined,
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
          {totals && firstTotal > 0 && !initialLoad && rows.length > 0 && (
            <tfoot className={styles.totals}>
              <tr>
                <th scope="row" colSpan={firstTotal + Number(selectable)}>{totals.label}</th>
                {visible.slice(firstTotal).map(column => (
                  <td key={column.key} data-column={column.key} style={{ textAlign: column.align ?? 'left' }}>
                    {totals.cells[column.key]}
                  </td>
                ))}
                {actions.length > 0 && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </section>
      <ListScrollCue
        direction={direction}
        indicatorRef={indicatorRef}
        onClick={scroll}
        footer={<Pagination pagination={result?.pagination} onPage={onPage} onPerPage={onPerPage} />}
      />
      </div>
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
