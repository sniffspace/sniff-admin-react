import { useEffect } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, Gift, Plus } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Card, LinkButton, PageHead } from '@/components/ui';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { formatDay, formatMoney } from '@/lib/format';
import { giftCardKeys, giftCardsApi, giftCardStatus } from './api';
import type { GiftCard } from './api';
import styles from './GiftCards.module.css';

const TABLE = { sortable: ['id', 'coupen_code', 'to_first_name', 'from_first_name', 'created', 'expire_date', 'price_cents', 'remaining_cents', 'status'] as const, defaultSort: 'id', defaultOrder: 'desc' as const, filterKeys: ['status', 'created'] as const };
const FILTERS: FilterDef[] = [
  { key: 'status', label: 'Status', type: 'select', options: [{ value: 'available', label: 'Available' }, { value: 'partly_used', label: 'Partly used' }, { value: 'used', label: 'Used' }, { value: 'expired', label: 'Expired' }, { value: 'scheduled', label: 'Scheduled' }] },
  { key: 'created', label: 'Issued', type: 'daterange' },
];
const todayInSydney = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const tone = (s: string) => s === 'Available' ? 'success' : s === 'Expired' ? 'danger' : s === 'Scheduled' ? 'info' : 'warning';

export default function GiftCardsPage() {
  useEffect(() => { document.title = 'Gift cards · SniffSpace Admin'; }, []);
  const { can } = useAuth();
  const table = useServerTable(TABLE);
  const list = useQuery({ queryKey: giftCardKeys.list(table.key), queryFn: ({ signal }) => giftCardsApi.list(table.queryParams, signal), placeholderData: keepPreviousData });
  const columns: ColumnDef<GiftCard>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '72px' },
    { key: 'coupen_code', label: 'Gift card', sortable: true, render: (r) => <Link to={`/marketing/gift-cards/${r.id}`} className={styles.code}>{r.coupen_code}</Link> },
    { key: 'to_first_name', label: 'Recipient', sortable: true, render: (r) => <span className={styles.person}><strong>{r.to_first_name} {r.to_last_name}</strong><small>{r.to_email}</small></span> },
    { key: 'from_first_name', label: 'Sender', sortable: true, render: (r) => <span className={styles.person}><strong>{r.from_first_name} {r.from_last_name}</strong><small>{r.from_email}</small></span> },
    { key: 'created', label: 'Issued', sortable: true, render: (r) => formatDay(r.created) },
    { key: 'expire_date', label: 'Expires', sortable: true, render: (r) => formatDay(r.expire_date) },
    { key: 'price_cents', label: 'Value', sortable: true, render: (r) => formatMoney(r.price_cents) },
    { key: 'remaining_cents', label: 'Remaining', sortable: true, render: (r) => formatMoney(r.remaining_cents) },
    { key: 'status', label: 'Status', sortable: true, render: (r) => { const s = giftCardStatus(r, todayInSydney()); return <Badge tone={tone(s)}>{s}</Badge>; } },
  ];
  const actions: RowActionDef<GiftCard>[] = [{ key: 'open', label: 'Open', icon: <Eye size={16} aria-hidden="true" />, to: (r) => `/marketing/gift-cards/${r.id}` }];
  return <>
    <PageHead title="Gift cards" subtitle="Issued value, remaining balance and redemption history." crumbs={[{ label: 'Marketing' }, { label: 'Gift cards' }]}
      actions={can('discounts.edit') ? <LinkButton to="/marketing/gift-cards/new" variant="primary" icon={<Plus size={17} aria-hidden="true" />}>Add gift card</LinkButton> : undefined} />
    <div className={styles.toolbar}><SearchInput value={table.search} onChange={table.setSearch} label="Search gift cards" placeholder="Code, sender or recipient" /></div>
    <div className={styles.filters}><FilterPanel filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} /></div>
    <Card flush><ServerTable<GiftCard> columns={columns} result={list.data} isLoading={list.isPending} isFetching={list.isFetching} error={list.error}
      onRetry={() => void list.refetch()} sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage} onPerPage={table.setPerPage}
      rowActions={actions} emptyTitle="No gift cards found" emptyMessage={<span><Gift size={18} aria-hidden="true" /> Try a different search or filter.</span>}
      hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)} onClearFilters={() => { table.clearFilters(); table.setSearch(''); }} /></Card>
  </>;
}
