import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, Pencil, Plus, Trash2, RotateCcw, CalendarClock, FilePenLine } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Card, LinkButton, PageHead } from '@/components/ui';
import { Timestamp } from '@/components/common/Timestamp';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { builderApi } from '../builder/api';
import { ScheduleDialog } from '../builder/PublicationActions';
import { useRefreshVersions } from '../builder/useRefreshVersions';
import nav from '@/components/common/FilterNav.module.css';
import {toast} from '@/hooks/useToast';
import { formatNumber } from '@/lib/format';
import { APP_PAGE_STATUS, appPageKeys, appPagesApi } from './api';
import type { AppPageRow } from './api';
import styles from './AppPages.module.css';

/* Every column sorts on the server (node-admin pages.list.js SORTS); the registry's own order is the default. */
const TABLE = { sortable: ['position', 'name', 'path', 'group', 'status', 'published_date', 'draft_date'] as const, defaultSort: 'position', defaultOrder: 'asc' as const, filterKeys: ['group', 'status','state'] as const };
const views = [
  { label: 'All pages', value: undefined }, { label: 'Drafts', value: 'draft' },
  { label: 'Scheduled', value: 'scheduled' }, { label: 'Published', value: 'live' }, { label: 'Trash', value: 'bin' },
];
const FILTERS: FilterDef[] = [
  { key: 'group', label: 'Group', type: 'select', options: [{ value: 'content', label: 'Content pages' }, { value: 'legal', label: 'Support and legal' }, { value: 'site', label: 'Site pages' }] },
  { key: 'status', label: 'Status', type: 'select', options: [{ value: 'draft', label: APP_PAGE_STATUS.draft.label }, { value: 'scheduled', label: APP_PAGE_STATUS.scheduled.label }, { value: 'live', label: APP_PAGE_STATUS.live.label }, { value: 'original', label: APP_PAGE_STATUS.original.label }] },
];

/** Page manager: the 21 app pages, what the app shows on each and what waits as a draft. */
export default function AppPagesPage() {
  useEffect(() => {
    document.title = 'Pages · SniffSpace Admin';
  }, []);
  const { can } = useAuth();
  const canEdit = can('pages.edit');
  const refresh = useRefreshVersions();
  const pending = useRef(false);
  const [scheduling, setScheduling] = useState<AppPageRow | null>(null);
  const table = useServerTable(TABLE);
  const currentView = table.params.filters.state === 'bin' ? 'bin' : table.params.filters.status;
  const list = useQuery({ queryKey: appPageKeys.list(table.key), queryFn: ({ signal }) => appPagesApi.list(table.queryParams, signal), placeholderData: keepPreviousData });
  const mayView = (page: AppPageRow) => !page.in_bin && (page.editor !== 'blocks' || can('builder.view'));
  const mayEdit = (page: AppPageRow) => mayView(page) && list.data?.table_ready !== false
    && (page.editor === 'blocks' ? can('builder.edit') : canEdit && list.data?.content_ready !== false);
  const edit = (page: AppPageRow) => open(page) + '/edit';
  const open = (page: AppPageRow) => `/marketing/pages/${encodeURIComponent(page.key)}`;

  const columns: ColumnDef<AppPageRow>[] = [
    { key: 'name', label: 'Page', sortable: true, render: (page) => <span className={styles.pageCell}>{!mayView(page) ? page.name : <Link to={open(page)}>{page.name}</Link>}</span> },
    { key: 'path', label: 'Address', sortable: true, width: '220px', render: (page) => <span className="text-muted">{page.path}</span> },
    { key: 'group', label: 'Group', sortable: true, width: '170px' },
    { key: 'status', label: 'Status', sortable: true, width: '190px', render: (page) => (
      <span className={styles.stamp}>
        <Badge tone={page.in_bin ? 'neutral' : APP_PAGE_STATUS[page.status].tone} dot>{page.in_bin ? 'In Trash' : APP_PAGE_STATUS[page.status].label}</Badge>
        {page.scheduled_at && !page.in_bin && <span className={styles.muted}><Timestamp wall value={page.scheduled_at} /> · Sydney</span>}
        {page.in_bin && page.trashed_at && <Timestamp wall value={page.trashed_at} />}
      </span>
    ) },
    {
      key: 'live',
      label: 'Live since',
      sortable: true,
      sortKey: 'published_date',
      width: '200px',
      render: (page) =>
        page.live ? (
          <span className={styles.stamp}>
            <Timestamp wall stack value={page.live.published_date} />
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
            <Timestamp wall stack value={page.draft.updated_date} />
            <span className={styles.muted}>
              {page.editor==='blocks' ? 'Version '+page.draft.version : formatNumber(page.draft.edit_count)+' '+(page.draft.edit_count===1?'change':'changes')} · {page.draft.updated_by_name || 'An admin'}
            </span>
          </span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
  ];
  const managed = (page: AppPageRow) => page.editor === 'blocks' && page.removable === true
    && page.draft_token !== undefined && page.key.toLowerCase() !== 'home' && page.path !== '/';
  const available = (page: AppPageRow) => managed(page) && !page.in_bin && !page.scheduled_at;
  /**
   * Sends exactly the versions shown when the publisher selected the action.
   *
   * @param page - The confirmed row, including its revision markers.
   * @param action - The requested visibility or Trash change.
   * @returns Completion after refreshing the directory and editor queries.
   */
  async function change(page: AppPageRow, action: 'withdraw' | 'trash' | 'restore' | 'delete') {
    if (pending.current || !managed(page) || !page.draft_token) return;
    pending.current = true;
    const live = page.live?.version ?? 0;
    try {
      if (action === 'withdraw') await builderApi.unpublishPage(page.key, page.draft_token, live);
      else if (action === 'delete') {
        if (!page.in_bin || !page.trashed_at) return;
        await builderApi.deletePermanently(page.key, Math.abs(page.id), page.trashed_at, page.draft_token, live);
      } else await builderApi.pageLocation(page.key, action === 'trash', page.draft_token, live);
      toast.success({ withdraw: 'Page switched to draft', trash: 'Page moved to Trash', restore: 'Page restored', delete: 'Page permanently deleted' }[action]);
    } catch (error) {
      toast.error('Page could not be updated', error instanceof Error ? error.message : 'Refresh the list and try again.');
    } finally {
      await refresh();
      pending.current = false;
    }
  }
  const actions: RowActionDef<AppPageRow>[] = [
    { key: 'view', label: 'View page', show: mayView, icon: <Eye size={16} aria-hidden="true" />, to: open },
    { key: 'edit', label: 'Edit page', show: mayEdit, icon: <Pencil size={16} aria-hidden="true" />, to: edit },
    { key: 'schedule', label: 'Schedule draft', permission: 'builder.publish', icon: <CalendarClock size={16} aria-hidden="true" />,
      show: page => mayView(page) && page.editor === 'blocks' && Boolean(page.draft && page.draft_token), onSelect: setScheduling },
    { key: 'withdraw', label: 'Switch to draft', permission: 'builder.publish', icon: <FilePenLine size={16} aria-hidden="true" />,
      show: page => available(page) && Boolean(page.live),
      confirm: page => ({ title: 'Switch ' + page.name + ' to draft?', confirmLabel: 'Switch to draft',
        message: 'Visitors will no longer see this page. ' + (page.draft ? 'Your newer draft will be kept.' : 'The published version will become an editable draft.') }),
      onSelect: page => change(page, 'withdraw') },
    { key: 'trash', label: 'Move to Trash', permission: 'builder.publish', tone: 'danger', icon: <Trash2 size={16} aria-hidden="true" />,
      show: available, confirm: page => ({ title: 'Move ' + page.name + ' to Trash?', confirmLabel: 'Move to Trash',
        message: 'Visitors will no longer see this page. You can restore it and all its versions from Trash.' }), onSelect: page => change(page, 'trash') },
    { key: 'restore', label: 'Restore page', permission: 'builder.publish', icon: <RotateCcw size={16} aria-hidden="true" />,
      show: page => managed(page) && Boolean(page.in_bin), confirm: page => ({ title: 'Restore ' + page.name + '?', confirmLabel: 'Restore page',
        message: page.live ? 'The previously published version will be visible to visitors again.' : 'This page will return to Drafts.' }), onSelect: page => change(page, 'restore') },
    { key: 'delete', label: 'Delete permanently', permission: 'builder.publish', tone: 'danger', icon: <Trash2 size={16} aria-hidden="true" />,
      show: page => managed(page) && Boolean(page.in_bin && page.trashed_at), confirm: page => ({ title: 'Permanently delete ' + page.name + '?',
        message: 'This removes ' + page.path + ' and all its versions. Shared media will be kept. This cannot be undone.',
        confirmLabel: 'Delete permanently', typeToConfirm: 'DELETE' }), onSelect: page => change(page, 'delete') },
  ];

  return (
    <>
      <PageHead title="Pages" crumbs={[{ label: 'Marketing' }, { label: 'Pages' }]}
        actions={can('builder.view') && <>
          <LinkButton to="/marketing/pages/site/header">Header</LinkButton>
          <LinkButton to="/marketing/pages/site/footer">Footer</LinkButton>
          <LinkButton to="/marketing/pages/site/library/saved_section">Saved sections</LinkButton>
          <LinkButton to="/marketing/pages/site/redirects">Redirects</LinkButton>
          {can('builder.edit') && list.data?.table_ready !== false && <LinkButton to="/marketing/pages/new" variant="primary" icon={<Plus size={16} aria-hidden="true" />}>New page</LinkButton>}
        </>}
      />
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
      {can('builder.view') && (
        <div role="group" aria-label="Page views" className={`${nav.group} ${styles.views}`}>
          {views.map(({ label, value }) => (
            <button key={label} type="button" aria-pressed={value === currentView}
              onClick={() => table.setFilters({ state: value === 'bin' ? 'bin' : undefined, status: value === 'bin' ? undefined : value })}>
              {label}
            </button>
          ))}
        </div>
      )}
      {scheduling?.draft && scheduling.draft_token && (
        <ScheduleDialog kind="page" pageKey={scheduling.key} entry={{ draft_token: scheduling.draft_token, draft: scheduling.draft }}
          onClose={() => setScheduling(null)} />
      )}
      <div className={styles.filters}>
        <FilterPanel
          search={<SearchInput value={table.search} onChange={table.setSearch} label="Search pages" placeholder="Page name or address" />}
          filters={can('builder.view')?[...FILTERS,{key:'state',label:'Location',type:'select',options:[{value:'active',label:'Active pages'},{value:'bin',label:'Trash'}]}]:FILTERS}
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
          result={list.isPlaceholderData ? undefined : list.data}
          isLoading={list.isPending || list.isPlaceholderData}
          isFetching={list.isFetching}
          error={list.error}
          onRetry={() => void list.refetch()}
          sortBy={table.params.sort}
          sortOrder={table.params.order}
          onSort={table.sort}
          onPage={table.setPage}
          onPerPage={table.setPerPage}
          rowTools={(page) => mayView(page) && <span className={styles.shortcuts}>
            <Link to={open(page)} aria-label={'View ' + page.name} title="View page">
              <Eye size={16} aria-hidden="true" />
            </Link>
            {mayEdit(page) && <Link to={edit(page)} aria-label={'Edit ' + page.name} title="Edit page">
              <Pencil size={16} aria-hidden="true" />
            </Link>}
          </span>}
          rowActions={actions}
          rowTone={(page) => page.in_bin ? 'neutral' : APP_PAGE_STATUS[page.status].tone}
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
