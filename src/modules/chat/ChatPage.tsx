import { useEffect } from 'react';
import { Timestamp } from '@/components/common/Timestamp';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Card, PageHead } from '@/components/ui';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { useServerTable } from '@/hooks/useServerTable';

import { CHAT_STATUS, chatApi, chatKeys, chatStatus } from './api';
import type { ChatRow } from './api';
import styles from './Chat.module.css';

const TABLE = { sortable: ['id', 'last_activity', 'started_at', 'guest_name', 'host_name', 'message_count'] as const,
  defaultSort: 'last_activity', defaultOrder: 'desc' as const,
  filterKeys: ['guest_id', 'host_id', 'booking_id', 'space_id', 'status', 'archived', 'activity'] as const };
const FILTERS: FilterDef[] = [
  { key: 'guest_id', label: 'Guest ID', type: 'number' },
  { key: 'host_id', label: 'Host ID', type: 'number' },
  { key: 'booking_id', label: 'Booking ID', type: 'number' },
  { key: 'space_id', label: 'Space ID', type: 'number' },
  { key: 'status', label: 'Status', type: 'select', options: [{ value: '1', label: 'Open' }, { value: '0', label: 'Closed' }] },
  { key: 'archived', label: 'Archive', type: 'select', options: [{ value: 'yes', label: 'Archived' }, { value: 'no', label: 'Not archived' }] },
  { key: 'activity', label: 'Last activity', type: 'daterange' },
];

export default function ChatPage() {
  useEffect(() => { document.title = 'Chat · SniffSpace Admin'; }, []);
  const table = useServerTable(TABLE);
  const list = useQuery({ queryKey: chatKeys.list(table.key), queryFn: ({ signal }) => chatApi.list(table.queryParams, signal), placeholderData: keepPreviousData });
  const columns: ColumnDef<ChatRow>[] = [
    { key: 'id', label: 'Chat ID', sortable: true, render: (r) => <Link className={styles.link} to={`/communication/chat/${r.id}`}>#{r.id}</Link> },
    { key: 'guest_name', label: 'Guest', sortable: true, render: (r) => r.guest.id ? <Link className={styles.link} to={`/customers/${r.guest.id}`}>{r.guest.name}</Link> : 'Unknown' },
    { key: 'host_name', label: 'Host', sortable: true, render: (r) => r.host.id ? <Link className={styles.link} to={`/customers/${r.host.id}`}>{r.host.name}</Link> : 'Unknown' },
    { key: 'last_activity', label: 'Last activity', sortable: true, render: (r) => r.last_activity ? <Timestamp value={r.last_activity} wall /> : '—' },
    { key: 'message_count', label: 'Messages', sortable: true },
    { key: 'started_at', label: 'Started', sortable: true, render: (r) => r.started_at ? <Timestamp value={r.started_at} wall /> : '—' },
    { key: 'status', label: 'Status', render: (r) => <><Badge tone={chatStatus(r).tone} dot>{chatStatus(r).label}</Badge>{r.archived ? ' · Archived' : ''}</> },
  ];
  const actions: RowActionDef<ChatRow>[] = [{ key: 'open', label: 'Open conversation', icon: <Eye size={16} aria-hidden="true" />, to: (r) => `/communication/chat/${r.id}` }];
  return <>
    <PageHead title="Chat" subtitle="Guest and host conversations, grouped across linked chat records." crumbs={[{ label: 'Communication' }, { label: 'Chat' }]} />
    <div className={styles.filters}><FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} label="Search conversations" placeholder="Name, message, booking or chat ID" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={Object.values(CHAT_STATUS)} />} /></div>
    {list.data?.notice ? <p role="status">{list.data.notice}</p> : null}
    <Card flush><ServerTable<ChatRow> columns={columns} result={list.data} isLoading={list.isPending} isFetching={list.isFetching} error={list.error} onRetry={() => void list.refetch()}
      sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage} onPerPage={table.setPerPage} rowActions={actions} rowTone={(r) => chatStatus(r).tone}
      emptyTitle="No conversations found" emptyMessage="Try another search or filter." hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)} onClearFilters={() => { table.clearFilters(); table.setSearch(''); }} /></Card>
  </>;
}
