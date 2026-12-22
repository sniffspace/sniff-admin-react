import { useEffect } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, Plus } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Card, LinkButton, PageHead } from '@/components/ui';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { formatDay } from '@/lib/format';
import { COUPON_STATUS, couponApi, couponKeys, maskedCoupon } from './api';
import type { Coupon } from './api';
import styles from './Coupons.module.css';

const TABLE = { sortable: ['id', 'coupon', 'coupen_type', 'discount', 'start_date', 'end_date', 'no_of_coupen_use', 'totalused', 'status'] as const, defaultSort: 'id', defaultOrder: 'desc' as const, filterKeys: ['status', 'liability', 'kind', 'start'] as const };
const FILTERS: FilterDef[] = [
  { key: 'status', label: 'Status', type: 'select', options: ['active', 'inactive', 'upcoming', 'expired', 'exhausted'].map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) })) },
  { key: 'liability', label: 'Funded by', type: 'select', options: [{ value: '1', label: 'SniffSpace' }, { value: '2', label: 'Host' }] },
  { key: 'kind', label: 'Value type', type: 'select', options: [{ value: '1', label: 'Fixed amount' }, { value: '2', label: 'Percentage' }] },
  { key: 'start', label: 'Start date', type: 'daterange' },
];
export default function CouponsPage() {
  useEffect(() => { document.title = 'Coupons · SniffSpace Admin'; }, []);
  const { can } = useAuth();
  const access = useIdentityAccess();
  const table = useServerTable(TABLE);
  const list = useQuery({ queryKey: couponKeys.list(table.key), queryFn: ({ signal }) => couponApi.list(table.queryParams, signal), placeholderData: keepPreviousData });
  const columns: ColumnDef<Coupon>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '76px' },
    { key: 'coupon', label: 'Coupon code', sortable: true, render: (r) => <Link className={styles.link} to={`/marketing/coupons/${r.id}`}>{access.revealed ? r.coupon : maskedCoupon(r.coupon, r.identity)}</Link> },
    { key: 'coupen_type', label: 'Type', sortable: true, render: (r) => r.coupen_type === 1 ? 'Fixed amount' : 'Percentage' },
    { key: 'discount', label: 'Value', sortable: true, align: 'right', render: (r) => r.coupen_type === 1 ? `$${r.discount.toFixed(2)}` : `${r.discount}%` },
    { key: 'start_date', label: 'Starts', sortable: true, render: (r) => formatDay(r.start_date) },
    { key: 'end_date', label: 'Ends', sortable: true, render: (r) => formatDay(r.end_date) },
    { key: 'no_of_coupen_use', label: 'Use limit', sortable: true, align: 'right', render: (r) => r.no_of_coupen_use || 'Unlimited' },
    { key: 'totalused', label: 'Used', sortable: true, align: 'right' },
    { key: 'status', label: 'Status', sortable: true, render: (r) => <Badge tone={COUPON_STATUS[r.status].tone} dot>{COUPON_STATUS[r.status].label}</Badge> },
  ];
  const actions: RowActionDef<Coupon>[] = [{ key: 'open', label: 'View coupon', icon: <Eye size={16} aria-hidden="true" />, to: (r) => `/marketing/coupons/${r.id}` }];
  return <>
    <PageHead title="Coupons" subtitle="Guest entered coupon codes and their effective booking rules." crumbs={[{ label: 'Marketing' }, { label: 'Coupons' }]}
      actions={can('discounts.edit') ? <LinkButton to="/marketing/coupons/new" variant="primary" icon={<Plus size={17} aria-hidden="true" />}>Add coupon</LinkButton> : undefined} />
    <IdentityAccessBar />
    <div className={styles.filters}><FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} label="Search coupons" placeholder="Coupon code" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={Object.values(COUPON_STATUS)} />} /></div>
    <Card flush><ServerTable<Coupon> columns={columns} result={list.data} isLoading={list.isPending} isFetching={list.isFetching} error={list.error} onRetry={() => void list.refetch()}
      sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage} onPerPage={table.setPerPage} rowActions={actions} rowTone={(r) => COUPON_STATUS[r.status].tone}
      emptyTitle="No coupons found" emptyMessage="Try another code or filter." hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)} onClearFilters={() => { table.clearFilters(); table.setSearch(''); }} /></Card>
  </>;
}
