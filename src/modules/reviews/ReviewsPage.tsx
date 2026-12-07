import { useEffect, useState } from 'react';
import { Timestamp } from '@/components/common/Timestamp';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Pencil, Trash2 } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Card, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { upperFirst, formatNumber } from '@/lib/format';

import { KIND_SHORT, KIND_TONE, REVIEW_STATUS, reviewKeys, reviewStatus, reviewsApi } from './api';
import type { Review, ReviewKind } from './api';
import { DeleteReviewDialog, VisibilityDialog } from './ReviewDialogs';
import { Stars } from './Stars';
import styles from './Reviews.module.css';

const TABLE = {
  sortable: ['id', 'created', 'rating'] as const,
  defaultSort: 'created',
  defaultOrder: 'desc' as const,
  filterKeys: ['kind', 'status', 'rating', 'created', 'anonymous', 'has_text', 'space_id', 'host_id', 'guest_id', 'booking'] as const,
};

const FILTERS: FilterDef[] = [
  { key: 'status', label: 'Status', type: 'select', options: [{ value: 'shown', label: 'Shown' }, { value: 'hidden', label: 'Hidden' }] },
  { key: 'rating', label: 'Rating', type: 'starrange' },
  { key: 'created', label: 'Written', type: 'daterange' },
  { key: 'anonymous', label: 'Anonymous', type: 'select', options: [{ value: '1', label: 'Asked to be anonymous' }, { value: '0', label: 'Shows the name' }] },
  { key: 'has_text', label: 'Written text', type: 'select', options: [{ value: '1', label: 'Has text' }, { value: '0', label: 'Stars only' }] },
  { key: 'space_id', label: 'Space', type: 'picker', source: 'spaces' },
  { key: 'host_id', label: 'Host', type: 'picker', source: 'customers' },
  { key: 'guest_id', label: 'Guest', type: 'picker', source: 'customers' },
  { key: 'booking', label: 'Booking', type: 'text', placeholder: 'Booking number or ID' },
];

const KIND_TABS: { value: ReviewKind | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'space', label: 'Guests about spaces' },
  { value: 'guest', label: 'Hosts about guests' },
  { value: 'dog', label: 'Hosts about dogs' },
];

/** Where the "about" of a review leads: a space or a guest; dogs have no page here yet. */
const aboutLink = (r: Review) => (r.about.kind === 'space' && r.about.id ? `/spaces/${r.about.id}` : r.about.kind === 'guest' && r.about.id ? `/customers/${r.about.id}` : null);

/** Every review on the site, both ways round: guests about spaces, and hosts about guests and dogs. */
export default function ReviewsPage() {
  const { can } = useAuth();
  const canEdit = can('reviews.edit');
  const table = useServerTable(TABLE);
  const [visibilityFor, setVisibilityFor] = useState<Review | null>(null);
  const [deleteFor, setDeleteFor] = useState<Review | null>(null);

  useEffect(() => {
    document.title = 'Reviews · SniffSpace Admin';
  }, []);

  const list = useQuery({
    queryKey: reviewKeys.list(table.key),
    queryFn: ({ signal }) => reviewsApi.list(table.queryParams, signal),
    placeholderData: keepPreviousData,
  });

  const kindValue = table.params.filters.kind;
  const chosenKind = Array.isArray(kindValue) ? (kindValue.length === 1 ? kindValue[0] : '') : typeof kindValue === 'string' ? kindValue : '';
  const s = list.data?.summary;

  const columns: ColumnDef<Review>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '80px' },
    { key: 'created', label: 'Written', sortable: true, render: (r) => (r.created ? <Timestamp value={r.created} wall stack /> : <span className="text-muted">—</span>) },
    { key: 'kind', label: 'Kind', render: (r) => <Badge tone={KIND_TONE[r.kind]}>{KIND_SHORT[r.kind]}</Badge> },
    { key: 'rating', label: 'Stars', sortable: true, render: (r) => <Stars value={r.rating} /> },
    {
      key: 'text',
      label: 'Review',
      wrap: true,
      render: (r) => (r.text ? <span className={styles.textCell}>{r.text}</span> : <span className="text-muted">Stars only</span>),
    },
    {
      key: 'reviewer',
      label: 'Written by',
      render: (r) =>
        r.reviewer ? (
          <Link to={`/customers/${r.reviewer.id}`} className={styles.who}>
            <span>{upperFirst(r.reviewer.name)}</span>
            <span className={styles.whoSub}>
              {r.reviewer.role}
              {r.anonymous ? ' · anonymous to others' : ''}
            </span>
          </Link>
        ) : (
          <span className="text-muted">Unknown</span>
        ),
    },
    {
      key: 'about',
      label: 'About',
      render: (r) => {
        const to = aboutLink(r);
        const sub = r.kind === 'space' ? 'Space' : r.kind === 'guest' ? 'Guest' : `Dog${r.guest ? ` of ${upperFirst(r.guest.name)}` : ''}`;
        const body = (
          <>
            <span>{upperFirst(r.about.name)}</span>
            <span className={styles.whoSub}>{sub}</span>
          </>
        );
        return to ? (
          <Link to={to} className={styles.who}>
            {body}
          </Link>
        ) : (
          <span className={styles.who}>{body}</span>
        );
      },
    },
    {
      key: 'booking',
      label: 'Booking',
      render: (r) =>
        r.booking ? (
          <span className={styles.who}>
            {can('bookings.view') ? <Link to={`/bookings/${r.booking.id}`}>#{r.booking.code ?? r.booking.id}</Link> : <span>#{r.booking.code ?? r.booking.id}</span>}
            {r.space && r.kind !== 'space' ? <span className={styles.whoSub}>{upperFirst(r.space.name)}</span> : null}
          </span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    { key: 'visible', label: 'Status', render: (r) => <Badge tone={reviewStatus(r).tone} dot>{reviewStatus(r).label}</Badge> },
  ];

  const rowActions: RowActionDef<Review>[] = [
    { key: 'view', label: 'Open', icon: <Eye size={16} aria-hidden="true" />, to: (r) => `/reviews/${r.id}` },
    { key: 'edit', label: 'Edit', icon: <Pencil size={16} aria-hidden="true" />, to: (r) => `/reviews/${r.id}/edit`, permission: 'reviews.edit' },
    { key: 'hide', label: 'Hide', icon: <EyeOff size={16} aria-hidden="true" />, permission: 'reviews.edit', show: (r) => r.visible, onSelect: (r) => setVisibilityFor(r) },
    { key: 'show', label: 'Show again', icon: <Eye size={16} aria-hidden="true" />, permission: 'reviews.edit', show: (r) => !r.visible, onSelect: (r) => setVisibilityFor(r) },
    { key: 'delete', label: 'Delete', tone: 'danger', icon: <Trash2 size={16} aria-hidden="true" />, permission: 'reviews.edit', onSelect: (r) => setDeleteFor(r) },
  ];

  return (
    <>
      <PageHead
        title="Reviews"
        subtitle="Every review, both ways round: guests about spaces, and hosts about their guests and dogs."
        crumbs={[{ label: 'Listings' }, { label: 'Reviews' }]}
      />
      <IdentityAccessBar />

      <div className={styles.kinds} role="radiogroup" aria-label="Kind of review">
        {KIND_TABS.map((k) => (
          <button
            key={k.value || 'all'}
            type="button"
            role="radio"
            aria-checked={chosenKind === k.value}
           
            onClick={() => table.setFilter('kind', k.value ? [k.value] : undefined)}
          >
            {k.label}
            {s ? <span>{formatNumber(k.value ? (s.kinds?.[k.value] ?? 0) : s.all)}</span> : null}
          </button>
        ))}
      </div>

      <div className={styles.filters}>
        <FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} placeholder="Words in the review, space, booking, person or ID" label="Search reviews" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={Object.values(REVIEW_STATUS)} />} />
      </div>
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      <Card flush>
        <ServerTable<Review>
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
          rowTone={(r) => reviewStatus(r).tone}
          zone="UTC"
          emptyTitle="No reviews"
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={() => {
            table.clearFilters();
            table.setSearch('');
          }}
        />
      </Card>
      <p className={styles.footnote}>
        Only shown reviews count in a rating, worked out the app’s way. Reviews of guests have no rating. Sydney time is shown first.
        {s ? ` ${formatNumber(s.shown)} shown, ${formatNumber(s.hidden)} hidden.` : ''}
      </p>
      {canEdit ? (
        <>
          <VisibilityDialog review={visibilityFor} onClose={() => setVisibilityFor(null)} />
          <DeleteReviewDialog review={deleteFor} onClose={() => setDeleteFor(null)} />
        </>
      ) : null}
    </>
  );
}
