import { useEffect } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef, FilterDef } from '@/types';
import { Badge, Card, PageHead } from '@/components/ui';
import { DateTimeStack } from '@/components/common/DateTimeStack';
import { FilterPanel } from '@/components/common/FilterPanel';
import { ServerTable } from '@/components/common/ServerTable';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { formatWallClock } from '@/lib/format';
import { spaceKeys, spacesApi } from './api';
import type { SpaceLogRow } from './api';
import styles from './Spaces.module.css';

const TABLE = { sortable: [] as const, defaultSort: 'id', defaultOrder: 'desc' as const, filterKeys: ['space_no', 'space_name', 'date'] as const };
/* The old admin's three filters. */
const FILTERS: FilterDef[] = [
  { key: 'space_no', label: 'Space number', type: 'number', placeholder: 'e.g. 1099' },
  { key: 'space_name', label: 'Space name', type: 'text', placeholder: 'Any part of the name' },
  { key: 'date', label: 'Day', type: 'date' },
];

/**
 * Space logs (the old admin's page of the same name): every space entry in the site log, newest
 * first. The site log holds millions of rows, so it is not counted - the pager shows "25+" and
 * finds the next page as you go.
 */
export default function SpaceLogsPage() {
  useEffect(() => {
    document.title = 'Space logs · SniffSpace Admin';
  }, []);
  const { can } = useAuth();
  const table = useServerTable(TABLE);
  const list = useQuery({ queryKey: spaceKeys.logs(table.key), queryFn: ({ signal }) => spacesApi.logs(table.queryParams, signal), placeholderData: keepPreviousData });

  const columns: ColumnDef<SpaceLogRow>[] = [
    { key: 'id', label: 'ID', width: '110px' },
    { key: 'when', label: 'When', width: '130px', render: (r) => (r.when ? <DateTimeStack text={formatWallClock(r.when)} /> : <span className="text-muted">—</span>) },
    {
      key: 'space',
      label: 'Space',
      render: (r) => {
        if (!r.space.number && !r.space.name) return <span className="text-muted">—</span>;
        const name = r.space.name || `Space number ${r.space.number}`;
        return (
          <span className={styles.logSpace}>
            {r.space.id ? <Link to={`/spaces/${r.space.id}`}>{name}</Link> : <span>{name}</span>}
            {r.space.number ? <small>Log reference {r.space.number}</small> : null}
          </span>
        );
      },
    },
    { key: 'kind', label: 'Entry', width: '190px', render: (r) => <Badge tone="neutral">{r.kind || 'Space'}</Badge> },
    {
      key: 'summary',
      label: 'What happened',
      render: (r) => (
        <span className={styles.logSummary}>
          <span>{r.summary || <span className="text-muted">—</span>}</span>
          {r.changed ? <small>Changed: {r.changed}</small> : null}
        </span>
      ),
    },
    {
      key: 'who',
      label: 'By',
      width: '170px',
      render: (r) => (
        <span className={styles.logSpace}>
          {r.who.id && can('customers.view') ? <Link to={`/customers/${r.who.id}`}>{r.who.name || `User ${r.who.id}`}</Link> : <span>{r.who.name || (r.who.id ? `User ${r.who.id}` : '—')}</span>}
          {r.who.role ? <small>{r.who.role}</small> : null}
        </span>
      ),
    },
    { key: 'device', label: 'Device', width: '110px', render: (r) => r.device || <span className="text-muted">—</span> },
  ];

  return (
    <>
      <PageHead title="Space logs" subtitle="Every space entry in the site log, newest first." crumbs={[{ label: 'Listings' }, { label: 'Space logs' }]} />
      <div className={styles.filters}>
        <FilterPanel filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} />
      </div>
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      <Card flush>
        <ServerTable<SpaceLogRow>
          columns={columns}
          result={list.data}
          isLoading={list.isPending}
          isFetching={list.isFetching}
          error={list.error}
          onRetry={() => void list.refetch()}
          onPage={table.setPage}
          onPerPage={table.setPerPage}
          emptyTitle="No space log entries"
          emptyMessage="Nothing has been logged for a space yet."
          hasActiveFilters={table.hasActiveFilters}
          onClearFilters={table.clearFilters}
        />
      </Card>
    </>
  );
}
