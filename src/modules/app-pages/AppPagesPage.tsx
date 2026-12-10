import { useEffect } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, Pencil } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Card, PageHead } from '@/components/ui';
import { DateTimeStack } from '@/components/common/DateTimeStack';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { formatNumber } from '@/lib/format';
import { APP_PAGE_STATUS, appPageKeys, appPagesApi, wallTime } from './api';
import type { AppPageRow } from './api';
import styles from './AppPages.module.css';

/* Every column sorts on the server (node-admin pages.list.js SORTS); the registry's own order is the default. */
const TABLE = { sortable: ['position', 'name', 'path', 'group', 'status', 'published_date', 'draft_date'] as const, defaultSort: 'position', defaultOrder: 'asc' as const, filterKeys: ['group', 'status'] as const };
const FILTERS: FilterDef[] = [
  { key: 'group', label: 'Group', type: 'select', options: [{ value: 'content', label: 'Content pages' }, { value: 'legal', label: 'Support and legal' }] },
  { key: 'status', label: 'Status', type: 'select', options: [{ value: 'draft', label: 'Draft waiting' }, { value: 'live', label: 'Changed words live' }, { value: 'original', label: 'Original words' }] },
];

/** Page manager: the 21 app pages, what the app shows on each and what waits as a draft. */
export default function AppPagesPage() {
  useEffect(() => {
    document.title = 'Pages · SniffSpace Admin';
  }, []);
  const { can } = useAuth();
  const canEdit = can('pages.edit');
  const table = useServerTable(TABLE);
  const list = useQuery({ queryKey: appPageKeys.list(table.key), queryFn: ({ signal }) => appPagesApi.list(table.queryParams, signal), placeholderData: keepPreviousData });
  const open = (page: AppPageRow) => `/marketing/pages/${page.key}`;

  const columns: ColumnDef<AppPageRow>[] = [
    { key: 'name', label: 'Page', sortable: true, render: (page) => <span className={styles.pageCell}><Link to={open(page)}>{page.name}</Link></span> },
    { key: 'path', label: 'Address', sortable: true, width: '220px', render: (page) => <span className="text-muted">{page.path}</span> },
    { key: 'group', label: 'Group', sortable: true, width: '170px' },
    { key: 'status', label: 'Status', sortable: true, width: '190px', render: (page) => <Badge tone={APP_PAGE_STATUS[page.status].tone} dot>{APP_PAGE_STATUS[page.status].label}</Badge> },
    {
      key: 'live',
      label: 'Live since',
      sortable: true,
      sortKey: 'published_date',
      width: '200px',
      render: (page) =>
        page.live ? (
          <span className={styles.stamp}>
            <DateTimeStack text={wallTime(page.live.published_date)} />
            <span className={styles.muted}>Version {formatNumber(page.live.version)} · {page.live.published_by_name || 'An admin'}</span>
          </span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    {
      key: 'draft',
      label: 'Draft saved',
      sortable: true,
      sortKey: 'draft_date',
      width: '200px',
      render: (page) =>
        page.draft ? (
          <span className={styles.stamp}>
            <DateTimeStack text={wallTime(page.draft.updated_date)} />
            <span className={styles.muted}>
              {formatNumber(page.draft.edit_count)} {page.draft.edit_count === 1 ? 'change' : 'changes'} · {page.draft.updated_by_name || 'An admin'}
            </span>
          </span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
  ];
  const actions: RowActionDef<AppPageRow>[] = [
    { key: 'view', label: 'Open', icon: <Eye size={16} aria-hidden="true" />, to: open },
    // Nothing can be changed until the pages can be read and the table exists: no offer that would only fail.
    ...(canEdit && list.data?.content_ready !== false && list.data?.table_ready !== false ? [{ key: 'edit', label: 'Change the words', icon: <Pencil size={16} aria-hidden="true" />, to: (page: AppPageRow) => `${open(page)}/edit` }] : []),
  ];

  return (
    <>
      <PageHead title="Pages" subtitle="The words, sections and pictures of the app’s content and legal pages. Changes wait as a draft until you publish them." crumbs={[{ label: 'Marketing' }, { label: 'Pages' }]} />
      {list.data && !list.data.content_ready ? (
        <p className={styles.notice} role="status">
          The Page manager can’t read the app’s pages yet. Ask a developer to set LIVE_BACKEND_BASE_URL to the app server’s address.
        </p>
      ) : null}
      {list.data && !list.data.table_ready ? (
        <p className={styles.notice} role="status">
          Changes can’t be saved yet: the Page manager’s table is not set up on this database. The pages open to read. Ask a developer to run sniff-node/scripts/page-builder-tables-2026-12-09.sql.
        </p>
      ) : null}
      <div className={styles.filters}>
        <FilterPanel
          search={<SearchInput value={table.search} onChange={table.setSearch} label="Search pages" placeholder="Page name or address" />}
          filters={FILTERS}
          values={table.params.filters}
          onChange={table.setFilter}
          onClear={table.clearFilters}
          activeCount={table.activeFilterCount}
          aside={<RowLegend items={Object.values(APP_PAGE_STATUS)} />}
        />
      </div>
      <Card flush>
        <ServerTable<AppPageRow>
          columns={columns}
          result={list.data}
          isLoading={list.isPending}
          isFetching={list.isFetching}
          error={list.error}
          onRetry={() => void list.refetch()}
          sortBy={table.params.sort}
          sortOrder={table.params.order}
          onSort={table.sort}
          onPage={table.setPage}
          onPerPage={table.setPerPage}
          rowActions={actions}
          rowTone={(page) => APP_PAGE_STATUS[page.status].tone}
          emptyTitle="No pages match"
          emptyMessage="Try other words or clear the filters."
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={() => {
            table.clearFilters();
            table.setSearch('');
          }}
        />
      </Card>
    </>
  );
}
