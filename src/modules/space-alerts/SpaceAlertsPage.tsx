import { useEffect } from 'react';
import { Timestamp } from '@/components/common/Timestamp';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, Plus } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Card, LinkButton, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';

import { alertApi, alertKeys } from './api';
import type { SpaceAlert } from './api';
import styles from './SpaceAlerts.module.css';

const TABLE = { sortable: ['id', 'alert_name', 'alert_postcode', 'suburb', 'state', 'postcode_distance', 'created_date', 'owner_name'] as const, defaultSort: 'id', defaultOrder: 'desc' as const, filterKeys: ['owner_id', 'state', 'postcode', 'distance', 'created'] as const };
const FILTERS: FilterDef[] = [
  { key: 'owner_id', label: 'Customer ID', type: 'number' },
  { key: 'state', label: 'State', type: 'select', options: ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'].map((value) => ({ value, label: value })) },
  { key: 'postcode', label: 'Postcode', type: 'text', placeholder: '4 digits' },
  { key: 'distance', label: 'Radius (km)', type: 'numberrange' },
  { key: 'created', label: 'Created', type: 'daterange' },
];
export default function SpaceAlertsPage() {
  useEffect(() => { document.title = 'Space alerts · SniffSpace Admin'; }, []);
  const { can } = useAuth();
  const table = useServerTable(TABLE);
  const list = useQuery({ queryKey: alertKeys.list(table.key), queryFn: ({ signal }) => alertApi.list(table.queryParams, signal), placeholderData: keepPreviousData });
  const columns: ColumnDef<SpaceAlert>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '76px' },
    { key: 'alert_name', label: 'Alert', sortable: true, render: (r) => <Link to={`/marketing/space-alerts/${r.id}`} className={styles.link}>{r.alert_name}</Link> },
    { key: 'owner_name', label: 'Customer', sortable: true, render: (r) => <Link to={`/customers/${r.user_id}`} className={styles.link}>{r.owner_name}</Link> },
    { key: 'alert_postcode', label: 'Postcode', sortable: true },
    { key: 'suburb', label: 'Suburb', sortable: true },
    { key: 'state', label: 'State', sortable: true },
    { key: 'postcode_distance', label: 'Radius', sortable: true, render: (r) => r.postcode_distance === null ? 'No radius' : `${r.postcode_distance} km` },
    { key: 'created_date', label: 'Created', sortable: true, render: (r) => r.created_date ? <Timestamp value={r.created_date} wall /> : '—' },
  ];
  const actions: RowActionDef<SpaceAlert>[] = [{ key: 'open', label: 'View space alert', icon: <Eye size={16} aria-hidden="true" />, to: (r) => `/marketing/space-alerts/${r.id}` }];
  return <>
    <PageHead title="Space alerts" subtitle="Saved searches for customers looking for a nearby space." crumbs={[{ label: 'Marketing' }, { label: 'Space alerts' }]}
      actions={can('alerts.edit') ? <LinkButton to="/marketing/space-alerts/new" variant="primary" icon={<Plus size={17} aria-hidden="true" />}>Add alert</LinkButton> : undefined} />
    <IdentityAccessBar />
    <div className={styles.filters}><FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} label="Search space alerts" placeholder="Alert, customer or location" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} /></div>
    {list.data?.notice ? <p role="status">{list.data.notice}</p> : null}
    <Card flush><ServerTable<SpaceAlert> columns={columns} result={list.data} isLoading={list.isPending} isFetching={list.isFetching} error={list.error} onRetry={() => void list.refetch()}
      sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage} onPerPage={table.setPerPage} rowActions={actions}
      emptyTitle="No space alerts found" emptyMessage="Try another search or filter." hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)} onClearFilters={() => { table.clearFilters(); table.setSearch(''); }} /></Card>
  </>;
}
