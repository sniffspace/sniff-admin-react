import { useEffect, useState } from 'react';
import { Timestamp } from '@/components/common/Timestamp';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarDays, Download, Eye, Pencil, Plus, UserRound } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ServerTable } from '@/components/common/ServerTable';
import { FilterPanel } from '@/components/common/FilterPanel';
import { ListTool } from '@/components/common/ListTool';
import { RowLegend } from '@/components/common/RowLegend';
import { SearchInput } from '@/components/common/SearchInput';
import { useServerTable } from '@/hooks/useServerTable';
import { toast } from '@/hooks/useToast';
import { useAuth } from '@/context/useAuth';
import { messageOf, saveFile } from '@/lib/http';
import { upperFirst, formatMoney, formatNumber } from '@/lib/format';

import { STATE_OPTIONS } from '@/modules/dashboard/api';
import { SPACE_STATUS, STATUS_TONE, spaceKeys, spacesApi } from './api';
import type { SpaceRow } from './api';
import styles from './Spaces.module.css';

const TABLE = {
  sortable: ['id', 'name', 'created', 'live_since', 'price_cents', 'rating', 'max_dogs', 'host_name', 'status'] as const,
  defaultSort: 'id',
  defaultOrder: 'desc' as const,
  filterKeys: ['status', 'state', 'host_id', 'created', 'live', 'price', 'dogs_min', 'rating_min', 'has_reviews'] as const,
};

const FILTERS: FilterDef[] = [
  {
    key: 'status',
    label: 'Status',
    type: 'multiselect',
    options: [
      { value: 'live', label: 'Live (guests can book)' },
      { value: 'draft', label: 'Draft' },
      { value: 'inactive', label: 'Switched off' },
      { value: 'no_calendar', label: 'No opening hours' },
    ],
  },
  { key: 'state', label: 'State', type: 'select', options: STATE_OPTIONS.map((s) => ({ value: s.value, label: s.label })) },
  { key: 'price', label: 'Price per hour ($)', type: 'sliderrange', floor: 0, ceiling: 200, limit: 100000, step: 1 },
  { key: 'dogs_min', label: 'Takes at least (dogs)', type: 'number', placeholder: 'e.g. 3' },
  { key: 'rating_min', label: 'Minimum rating', type: 'ratingmin' },
  { key: 'has_reviews', label: 'Reviews', type: 'select', options: [{ value: '1', label: 'Has reviews' }, { value: '0', label: 'No reviews yet' }] },
  { key: 'created', label: 'Created', type: 'daterange' },
  { key: 'live', label: 'Went live', type: 'daterange' },
  { key: 'host_id', label: 'Host', type: 'picker', source: 'hosts' },
];

/** Each row carries its status colour (owner, 3 Dec 2026) - the same colour as its Status badge. */
const rowTone = (s: SpaceRow) => STATUS_TONE[s.status];

export default function SpacesPage() {
  const { can } = useAuth();
  const canExport = can('spaces.export');
  const table = useServerTable(TABLE);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    document.title = 'Spaces · SniffSpace Admin';
  }, []);

  const list = useQuery({
    queryKey: spaceKeys.list(table.key),
    queryFn: ({ signal }) => spacesApi.list(table.queryParams, signal),
    placeholderData: keepPreviousData,
  });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await spacesApi.exportCsv(table.queryParams);
      saveFile(blob, filename);
      toast.success('Export ready', `${filename} has been downloaded with the current search and filters.`);
    } catch (error) {
      toast.error('The export did not start', messageOf(error));
    }
    setExporting(false);
  };

  const columns: ColumnDef<SpaceRow>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '80px' },
    {
      key: 'name',
      label: 'Space',
      sortable: true,
      render: (s) => (
        <Link to={`/spaces/${s.id}`} className={styles.title}>
          <span className={styles.titleName}>{upperFirst(s.name) || <em>No name yet</em>}</span>
          <span className={styles.titleSub}>{[s.suburb, s.state, s.postcode].filter(Boolean).join(', ') || 'No address yet'}</span>
        </Link>
      ),
    },
    {
      key: 'host_name',
      label: 'Host',
      sortable: true,
      render: (s) =>
        s.host_id ? (
          <Link to={`/customers/${s.host_id}`} className={styles.title}>
            <span className={styles.titleName}>{upperFirst(s.host_name)}</span>
            <span className={styles.titleSub}>{s.host_email ?? (s.host_identity === 'missing' ? 'Not in the sign-in service' : 'Not available')}</span>
          </Link>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    { key: 'status', label: 'Status', sortable: true, render: (s) => <Badge tone={STATUS_TONE[s.status]} dot>{s.status_label}</Badge> },
    { key: 'price_cents', label: 'Per hour', sortable: true, align: 'right', render: (s) => (s.price_cents === null ? <span className="text-muted">—</span> : formatMoney(s.price_cents)) },
    { key: 'max_dogs', label: 'Max dogs', sortable: true, align: 'right', render: (s) => s.max_dogs ?? <span className="text-muted">—</span> },
    {
      key: 'rating',
      label: 'Rating',
      sortable: true,
      render: (s) => (s.rating === null ? <span className="text-muted">No reviews</span> : `${s.rating.toFixed(1)} ★ (${formatNumber(s.reviews)})`),
    },
    { key: 'created', label: 'Created', sortable: true, render: (s) => (s.created ? <Timestamp value={s.created} wall stack /> : <span className="text-muted">—</span>) },
    { key: 'live_since', label: 'Went live', sortable: true, render: (s) => (s.live_since ? <Timestamp value={s.live_since} wall stack /> : <span className="text-muted">Not yet</span>) },
  ];

  const rowActions: RowActionDef<SpaceRow>[] = [
    { key: 'view', label: 'View space', icon: <Eye size={16} aria-hidden="true" />, to: (s) => `/spaces/${s.id}` },
    { key: 'edit', label: 'Edit space', icon: <Pencil size={16} />, permission: 'spaces.edit', to: (s) => `/spaces/${s.id}/edit` },
    { key: 'calendar', label: 'Opening hours', icon: <CalendarDays size={16} />, permission: 'spaces.view', to: (s) => `/spaces/${s.id}?tab=calendar` },
    { key: 'host', label: 'View host', icon: <UserRound size={16} aria-hidden="true" />, to: (s) => `/customers/${s.host_id}`, show: (s) => Boolean(s.host_id) },
  ];

  return (
    <>
      <PageHead
        title="Spaces"
        subtitle="Every listing: live, drafts, switched off and those without opening hours."
        crumbs={[{ label: 'Operations' }, { label: 'Spaces' }]}
        actions={
          <>
          {canExport ? (
            <ListTool><Button variant="secondary" icon={<Download size={16} aria-hidden="true" />} onClick={() => void exportCsv()} loading={exporting}>
              Export CSV{list.data ? ` (${formatNumber(list.data.total)})` : ''}
            </Button></ListTool>
          ) : null}
          {can('spaces.edit') ? <LinkButton variant="primary" to="/spaces/new" icon={<Plus size={16} />}>Add space</LinkButton> : null}
          </>
        }
      />
      <IdentityAccessBar />
      <div className={styles.filters}>
        <FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} placeholder="Space, suburb, postcode or host" label="Search spaces" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={Object.values(SPACE_STATUS)} />} />
      </div>
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      <Card flush>
        <ServerTable<SpaceRow>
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
          rowActions={rowActions}
          rowTone={rowTone}
          zone="UTC"
          emptyTitle="No spaces yet"
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={() => {
            table.clearFilters();
            table.setSearch('');
          }}
        />
      </Card>
      <p className={styles.footnote}>
        Status follows the app: a draft is not shown to guests; a published space needs to be switched on and have opening hours on at least one day. Sydney time is shown first.
      </p>
    </>
  );
}
