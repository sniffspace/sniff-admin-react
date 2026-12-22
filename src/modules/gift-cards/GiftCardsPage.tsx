import { useEffect } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, Gift, Plus } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Card, LinkButton, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { formatDay, formatMoney } from '@/lib/format';
import { GIFT_CARD_STATUS, giftCardKeys, giftCardsApi, giftCardStatus } from './api';
import type { GiftCard } from './api';
import styles from './GiftCards.module.css';

const TABLE = { sortable: ['id', 'coupen_code', 'to_first_name', 'from_first_name', 'created', 'expire_date', 'price_cents', 'remaining_cents', 'status'] as const, defaultSort: 'id', defaultOrder: 'desc' as const, filterKeys: ['status', 'created'] as const };
const FILTERS: FilterDef[] = [
  { key: 'status', label: 'Status', type: 'select', options: [{ value: 'available', label: 'Available' }, { value: 'partly_used', label: 'Partly used' }, { value: 'used', label: 'Used' }, { value: 'expired', label: 'Expired' }, { value: 'scheduled', label: 'Scheduled' }] },
  { key: 'created', label: 'Issued', type: 'daterange' },
];
const todayInSydney = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default function GiftCardsPage() {
  useEffect(() => { document.title = 'Gift cards · SniffSpace Admin'; }, []);
  const { can } = useAuth();
  const table = useServerTable(TABLE);
  const today = todayInSydney();
  const list = useQuery({ queryKey: giftCardKeys.list(table.key), queryFn: ({ signal }) => giftCardsApi.list(table.queryParams, signal), placeholderData: keepPreviousData });
  const columns: ColumnDef<GiftCard>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '72px' },
    { key: 'coupen_code', label: 'Gift card', sortable: true, render: (r) => <Link to={`/marketing/gift-cards/${r.id}`} className={styles.code}>{r.coupen_code || `Gift card #${r.id}`}</Link> },
    { key: 'to_first_name', label: 'Recipient', sortable: true, render: (r) => <span className={styles.person}><strong>{r.to_first_name} {r.to_last_name}</strong><small>{r.to_email}</small></span> },
    { key: 'from_first_name', label: 'Sender', sortable: true, render: (r) => <span className={styles.person}><strong>{r.from_first_name} {r.from_last_name}</strong><small>{r.from_email}</small></span> },
    { key: 'created', label: 'Issued', sortable: true, render: (r) => formatDay(r.created) },
    { key: 'expire_date', label: 'Expires', sortable: true, render: (r) => formatDay(r.expire_date) },
    { key: 'price_cents', label: 'Value', sortable: true, align: 'right', render: (r) => formatMoney(r.price_cents) },
    { key: 'remaining_cents', label: 'Remaining', sortable: true, align: 'right', render: (r) => formatMoney(r.remaining_cents) },
    { key: 'status', label: 'Status', sortable: true, render: (r) => { const s = GIFT_CARD_STATUS[giftCardStatus(r, today)]; return <Badge tone={s.tone} dot>{s.label}</Badge>; } },
  ];
  const actions: RowActionDef<GiftCard>[] = [{ key: 'open', label: 'View gift card', icon: <Eye size={16} aria-hidden="true" />, to: (r) => `/marketing/gift-cards/${r.id}` }];
  return <>
    <PageHead title="Gift cards" subtitle="Issued value, remaining balance and redemption history." crumbs={[{ label: 'Marketing' }, { label: 'Gift cards' }]}
      actions={can('discounts.edit') ? <LinkButton to="/marketing/gift-cards/new" variant="primary" icon={<Plus size={17} aria-hidden="true" />}>Add gift card</LinkButton> : undefined} />
    <IdentityAccessBar />
    <div className={styles.filters}><FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} label="Search gift cards" placeholder="Code, sender or recipient" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={Object.values(GIFT_CARD_STATUS)} />} /></div>
    <Card flush><ServerTable<GiftCard> columns={columns} result={list.data} isLoading={list.isPending} isFetching={list.isFetching} error={list.error}
      onRetry={() => void list.refetch()} sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage} onPerPage={table.setPerPage}
      rowActions={actions} rowTone={(r) => GIFT_CARD_STATUS[giftCardStatus(r, today)].tone} emptyTitle="No gift cards found" emptyMessage={<span><Gift size={18} aria-hidden="true" /> Try a different search or filter.</span>}
      hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)} onClearFilters={() => { table.clearFilters(); table.setSearch(''); }} /></Card>
  </>;
}
