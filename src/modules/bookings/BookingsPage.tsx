import { useEffect, useState } from 'react';
import { Timestamp } from '@/components/common/Timestamp';
import { Link, useLocation } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Ban, Download, Eye, Home, UserRound } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Button, Card, PageHead } from '@/components/ui';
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
import { upperFirst, formatDay, formatMoney, formatNumber, knownStatus } from '@/lib/format';

import { BOOKING_STATUS, STATUS_TONE, bookingKeys, bookingsApi, visitTime } from './api';
import type { BookingPerson, BookingRow, BookingStatus } from './api';
import { CancelBookingDialog } from './CancelBookingDialog';
import { DiscountCell } from './BookingDiscount';
import { STATE_OPTIONS } from '@/modules/dashboard/api';
import styles from './Bookings.module.css';

const TABLE = {
  sortable: ['id', 'date', 'booked', 'total_cents', 'discount_cents', 'space', 'status'] as const,
  defaultSort: 'id',
  defaultOrder: 'desc' as const,
  filterKeys: ['state', 'status', 'date', 'booked', 'cancelled_by', 'payment', 'total', 'discount', 'wallet', 'link', 'review', 'space_id', 'guest_id', 'host_id'] as const,
};

const FILTERS: FilterDef[] = [
  { key: 'state', label: 'State', type: 'select', options: [...STATE_OPTIONS] },
  { key: 'date', label: 'Visit date', type: 'daterange', ahead: true },
  { key: 'booked', label: 'Booked on', type: 'daterange' },
  {
    key: 'payment',
    label: 'Paid by',
    type: 'multiselect',
    options: [
      { value: 'card', label: 'Card' },
      { value: 'paypal', label: 'PayPal' },
      { value: 'wallet', label: 'Wallet' },
      { value: 'free', label: 'No payment' },
    ],
  },
  { key: 'total', label: 'Booking price ($)', type: 'numberrange' },
  {
    key: 'cancelled_by',
    label: 'Cancelled by',
    type: 'multiselect',
    options: [
      { value: 'guest', label: 'The guest' },
      { value: 'host', label: 'The host' },
      { value: 'admin', label: 'An admin' },
      { value: 'unknown', label: 'Not recorded' },
    ],
  },
  {
    key: 'discount',
    label: 'Discount',
    type: 'select',
    options: [
      { value: 'any', label: 'Any discount' },
      { value: 'coupon', label: 'Coupon' },
      { value: 'gift', label: 'Gift card' },
      { value: 'gift_check', label: 'Gift card not matching the card’s history' },
      { value: 'none', label: 'No discount' },
    ],
  },
  { key: 'wallet', label: 'Wallet used', type: 'select', options: [{ value: '1', label: 'Paid partly or fully from the wallet' }, { value: '0', label: 'No wallet money' }] },
  {
    key: 'link',
    label: 'Invited friends',
    type: 'select',
    options: [
      { value: 'invited_friends', label: 'The guest invited friends' },
      { value: 'friend', label: 'A friend joining a booking' },
      { value: 'none', label: 'Neither' },
    ],
  },
  {
    key: 'review',
    label: 'Reviews',
    type: 'select',
    options: [
      { value: 'guest_given', label: 'The guest reviewed the space' },
      { value: 'guest_missing', label: 'Completed, no review from the guest' },
      { value: 'host_given', label: 'The host reviewed the guest or a dog' },
      { value: 'host_missing', label: 'Completed, no review from the host' },
    ],
  },
  { key: 'space_id', label: 'Space', type: 'picker', source: 'spaces' },
  { key: 'guest_id', label: 'Guest', type: 'picker', source: 'customers' },
  { key: 'host_id', label: 'Host', type: 'picker', source: 'customers' },
];

const STATUS_TABS: { value: BookingStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const CANCELLED_BY: Record<string, string> = { guest: 'by the guest', host: 'by the host', admin: 'by an admin', unknown: '' };

function Person({ p, fallback }: { p: BookingPerson | null; fallback: string }) {
  if (!p) return <span className="text-muted">—</span>;
  return (
    <Link to={`/customers/${p.id}`} className={styles.who}>
      <span className={styles.whoName}>{upperFirst(p.name)}</span>
      <span className={styles.whoSub}>{p.email ?? (p.identity === 'masked' ? 'Hidden' : p.identity === 'missing' ? 'Not in the sign-in service' : fallback)}</span>
    </Link>
  );
}

/** Every booking: upcoming, completed and cancelled, with who, where, when and the money. */
export default function BookingsPage() {
  const { can } = useAuth();
  const canExport = can('bookings.export');
  const table = useServerTable(TABLE);
  const [exporting, setExporting] = useState(false);
  const [cancelFor, setCancelFor] = useState<BookingRow | null>(null);
  /* The list's filters, sort and page travel with the booking it opens, so its page can lead back to this list as it is. */
  const location = useLocation();
  const toRecord = { listQuery: location.search };

  useEffect(() => {
    document.title = 'Bookings · SniffSpace Admin';
  }, []);

  const list = useQuery({
    queryKey: bookingKeys.list(table.key),
    queryFn: ({ signal }) => bookingsApi.list(table.queryParams, signal),
    placeholderData: keepPreviousData,
  });

  const statusValue = table.params.filters.status;
  const chosen = Array.isArray(statusValue) ? (statusValue.length === 1 ? statusValue[0] : '') : typeof statusValue === 'string' ? statusValue : '';
  const counts = list.data?.counts;
  const countOf = (s: BookingStatus | '') => (counts ? (s ? counts[s] : list.data?.all_count ?? null) : null);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await bookingsApi.exportCsv(table.queryParams);
      saveFile(blob, filename);
      toast.success('Export ready', `${filename} has been downloaded with the current search and filters.`);
    } catch (error) {
      toast.error('The export did not start', messageOf(error));
    }
    setExporting(false);
  };

  const columns: ColumnDef<BookingRow>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '80px' },
    {
      key: 'date',
      label: 'Visit',
      sortable: true,
      render: (b) => (
        <Link to={`/bookings/${b.id}`} state={toRecord} className={styles.who}>
          <span className={styles.whoName}>
            {formatDay(b.date)} <span className={styles.code}>#{b.code || b.id}</span>
          </span>
          <span className={styles.whoSub}>
            Space time · {visitTime(b.from)} – {visitTime(b.to)}
            {b.zone ? ` ${b.zone}` : ''} · {b.dogs} dog{b.dogs === 1 ? '' : 's'}
          </span>
        </Link>
      ),
    },
    {
      key: 'space',
      label: 'Space',
      sortable: true,
      render: (b) =>
        b.space.id ? (
          <Link to={`/spaces/${b.space.id}`} className={styles.whoName}>
            {upperFirst(b.space.name) || `Space ${b.space.id}`}
          </Link>
        ) : (
          <span>{upperFirst(b.space.name) || '—'}</span>
        ),
    },
    { key: 'guest', label: 'Guest', render: (b) => <Person p={b.guest} fallback="Guest" /> },
    { key: 'host', label: 'Host', render: (b) => <Person p={b.host} fallback="Host" /> },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (b) => (
        <span className={styles.statusCell}>
          <Badge tone={STATUS_TONE[b.status]} dot>
            {b.status_label}
          </Badge>
          {b.cancelled_by && CANCELLED_BY[b.cancelled_by] ? <span className={styles.whoSub}>{CANCELLED_BY[b.cancelled_by]}</span> : null}
          {b.joined ? <span className={styles.whoSub}>Joined #{b.joined.code ?? b.joined.id}</span> : b.invited_friends ? <span className={styles.whoSub}>Invited friends</span> : null}
        </span>
      ),
    },
    {
      key: 'total_cents',
      label: 'Guest paid',
      sortable: true,
      align: 'right',
      render: (b) => (
        <span className={styles.moneyCell}>
          <span>{formatMoney(b.paid_cents)}</span>
          {b.discount_cents > 0 ? <span className={styles.whoSub}>of {formatMoney(b.total_cents)}</span> : null}
        </span>
      ),
    },
    /* Owner, 3 Dec 2026: which gift card paid, how much, who bought it, and whether the card's own history agrees. */
    { key: 'discount_cents', label: 'Gift card / coupon', sortable: true, render: (b) => <DiscountCell discount={b.discount} /> },
    {
      key: 'payment',
      label: 'Paid by',
      render: (b) => (
        <span className={styles.statusCell}>
          <span>{b.payment_label}</span>
          {b.wallet_cents > 0 && b.payment !== 'wallet' ? <span className={styles.whoSub}>{formatMoney(b.wallet_cents)} from wallet</span> : null}
        </span>
      ),
    },
    { key: 'booked', label: 'Booked', sortable: true, render: (b) => (b.booked ? <Timestamp value={b.booked} wall stack /> : <span className="text-muted">—</span>) },
    {
      key: 'guest_reviewed',
      label: 'Reviews',
      render: (b) => (
        <span className={styles.reviewMarks}>
          <span className={b.guest_reviewed ? styles.markOn : styles.markOff} title={b.guest_reviewed ? 'The guest reviewed the space' : 'No review from the guest'}>
            Guest {b.guest_reviewed ? '✓' : '–'}
          </span>
          <span className={b.host_reviewed ? styles.markOn : styles.markOff} title={b.host_reviewed ? 'The host reviewed the guest or a dog' : 'No review from the host'}>
            Host {b.host_reviewed ? '✓' : '–'}
          </span>
        </span>
      ),
    },
  ];

  const rowActions: RowActionDef<BookingRow>[] = [
    { key: 'view', label: 'View booking', icon: <Eye size={16} aria-hidden="true" />, to: (b) => `/bookings/${b.id}`, state: () => toRecord },
    { key: 'guest', label: 'View guest', icon: <UserRound size={16} aria-hidden="true" />, to: (b) => `/customers/${b.guest?.id}`, show: (b) => Boolean(b.guest) },
    { key: 'host', label: 'View host', icon: <UserRound size={16} aria-hidden="true" />, to: (b) => `/customers/${b.host?.id}`, show: (b) => Boolean(b.host) },
    { key: 'space', label: 'View space', icon: <Home size={16} aria-hidden="true" />, to: (b) => `/spaces/${b.space.id}`, show: (b) => Boolean(b.space.id) },
    { key: 'cancel', label: 'Cancel booking', tone: 'danger', icon: <Ban size={16} aria-hidden="true" />, permission: 'bookings.cancel', show: (b) => b.status !== 'cancelled', onSelect: (b) => setCancelFor(b) },
  ];

  return (
    <>
      <PageHead
        title="Bookings"
        subtitle="Every booking: upcoming, completed and cancelled - who, where, when and what was paid."
        crumbs={[{ label: 'Operations' }, { label: 'Bookings' }]}
        actions={
          canExport ? (
            <ListTool><Button variant="secondary" icon={<Download size={16} aria-hidden="true" />} onClick={() => void exportCsv()} loading={exporting}>
              Export CSV{list.data ? ` (${formatNumber(list.data.total)})` : ''}
            </Button></ListTool>
          ) : undefined
        }
      />
      <IdentityAccessBar />

      <div className={styles.tabs} role="radiogroup" aria-label="Booking status">
        {STATUS_TABS.map((t) => {
          const n = countOf(t.value);
          return (
            <button
              key={t.value || 'all'}
              type="button"
              role="radio"
              aria-checked={chosen === t.value}
             
              onClick={() => table.setFilter('status', t.value ? [t.value] : undefined)}
            >
              {t.label}
              {n !== null ? <span>{formatNumber(n)}</span> : null}
            </button>
          );
        })}
      </div>

      <div className={styles.filters}>
        <FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} placeholder="Booking number, space, name, email or mobile" label="Search bookings" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={Object.values(BOOKING_STATUS)} />} />
      </div>
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      <Card flush>
        <ServerTable<BookingRow>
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
          rowTone={(b) => knownStatus(BOOKING_STATUS[b.status], b.status).tone}
          zone="UTC"
          emptyTitle="No bookings"
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={() => {
            table.clearFilters();
            table.setSearch('');
          }}
        />
      </Card>
      {can('bookings.cancel') && cancelFor ? (
        <CancelBookingDialog open bookingId={Number(cancelFor.id)} code={cancelFor.code || String(cancelFor.id)} onClose={() => setCancelFor(null)} />
      ) : null}
    </>
  );
}
