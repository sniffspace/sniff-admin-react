import { useEffect } from 'react';
import { Timestamp } from '@/components/common/Timestamp';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarCheck, UserRound } from 'lucide-react';
import type { ColumnDef, RowActionDef } from '@/types';
import { Card, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';

import { formatNumber } from '@/lib/format';
import { bookingKeys, bookingsApi } from './api';
import type { BookingGuest } from './api';
import styles from './Bookings.module.css';

const TABLE = { sortable: ['total_bookings', 'firstname', 'joined'] as const, defaultSort: 'total_bookings', defaultOrder: 'desc' as const, filterKeys: [] as const };

/** The guest's bookings in the Bookings list, filtered to that guest. */
const bookingsOf = (id: number) => `/bookings?guest_id=${id}`;

/**
 * Guest booking list (the old admin's page of the same name): every guest who holds a booking,
 * most bookings first. Names are masked, as on every list; the count opens that guest's bookings.
 */
export default function GuestBookingsPage() {
  useEffect(() => {
    document.title = 'Guest booking list · SniffSpace Admin';
  }, []);
  const { can } = useAuth();
  const table = useServerTable(TABLE);
  const list = useQuery({ queryKey: bookingKeys.guests(table.key), queryFn: ({ signal }) => bookingsApi.guests(table.queryParams, signal), placeholderData: keepPreviousData });

  const columns: ColumnDef<BookingGuest>[] = [
    { key: 'id', label: 'ID', width: '90px' },
    {
      key: 'firstname',
      label: 'Guest',
      sortable: true,
      render: (g) => {
        const name = [g.firstname, g.lastname].filter(Boolean).join(' ') || `Customer ${g.id}`;
        return can('customers.view') ? <Link to={`/customers/${g.id}`} className={styles.whoName}>{name}</Link> : name;
      },
    },
    { key: 'account_no', label: 'Account number', width: '170px', render: (g) => g.account_no || <span className="text-muted">—</span> },
    { key: 'state', label: 'State', width: '100px', render: (g) => g.state || <span className="text-muted">—</span> },
    { key: 'postcode', label: 'Postcode', width: '110px', render: (g) => g.postcode || <span className="text-muted">—</span> },
    { key: 'joined', label: 'Joined', sortable: true, width: '150px', render: (g) => (g.joined ? <Timestamp value={g.joined} wall stack /> : <span className="text-muted">—</span>) },
    {
      key: 'total_bookings',
      label: 'Total bookings',
      sortable: true,
      width: '150px',
      align: 'right',
      render: (g) => (
        <Link to={bookingsOf(g.id)} className={styles.guestCount} aria-label={`${formatNumber(g.total_bookings)} bookings - open them`}>
          {formatNumber(g.total_bookings)}
        </Link>
      ),
    },
  ];
  const actions: RowActionDef<BookingGuest>[] = [
    { key: 'bookings', label: 'Open bookings', icon: <CalendarCheck size={16} aria-hidden="true" />, to: (g) => bookingsOf(g.id) },
    ...(can('customers.view') ? [{ key: 'customer', label: 'Open customer', icon: <UserRound size={16} aria-hidden="true" />, to: (g: BookingGuest) => `/customers/${g.id}` }] : []),
  ];

  return (
    <>
      <PageHead title="Guest booking list" subtitle="Every guest who holds a booking, most bookings first." crumbs={[{ label: 'Bookings' }, { label: 'Guest booking list' }]} />
      <IdentityAccessBar />
      <div className={styles.filters}>
      <FilterPanel
        search={<SearchInput value={table.search} onChange={table.setSearch} label="Search guests" placeholder="First name, customer ID or account number" />}
        filters={[]}
        values={table.params.filters}
        onChange={table.setFilter}
        onClear={table.clearFilters}
        activeCount={table.activeFilterCount}
      />
      </div>
      <Card flush>
        <ServerTable<BookingGuest>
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
          emptyTitle="No guests found"
          emptyMessage={table.params.search ? 'No guest with a booking matches this search.' : 'No guest holds a booking yet.'}
          hasActiveFilters={Boolean(table.params.search)}
          onClearFilters={() => table.setSearch('')}
        />
      </Card>
    </>
  );
}
