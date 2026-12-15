import { Link } from 'react-router';
import type { ColumnDef } from '@/types';
import type { ServerTableApi } from '@/hooks/useServerTable';
import { formatMoney } from '@/lib/format';
import { Timestamp } from '@/components/common/Timestamp';
import { DogTags } from './DogTags';
import { unreadableText, type UserOverviewRow as Row } from './api';
import type { useBookingPreview } from './useBookingPreview';
import css from './UserDirectory.module.css';

export const statusOptions = { verified: 'Verified', unverified: 'Unverified', suspended: 'Suspended', deleted: 'Deleted' };
export const spaceOptions = { active: 'Space active', disabled: 'Space disabled', none: 'No space yet' };
const ROLES = { dog: 'Guest', space: 'Host', both: 'Guest + Host' };
export const userStates = {
  verified: { label: 'Verified', tone: 'success' },
  unverified: { label: 'Unverified', tone: 'warning' },
  suspended: { label: 'Suspended', tone: 'danger' },
  deleted: { label: 'Deleted', tone: 'danger' },
} as const;

/**
 * Describes the two quick selections outside the advanced filter panel.
 * @param filters - Current URL-backed filters.
 * @param spaces - Whether space details may be read.
 * @returns Removable selections with their user-facing values.
 */
export function userFilterChips(filters: ServerTableApi['params']['filters'], spaces: boolean) {
  const choices: Array<[string, string, Record<string, string>]> = [['user_status', 'User status', statusOptions]];
  if (spaces) choices.push(['space_status', 'Space status', spaceOptions]);
  return choices.flatMap(([key, label, options]) => {
    const raw = filters[key];
    return typeof raw === 'string' && Object.hasOwn(options, raw) ? [{ key, label, value: options[raw]! }] : [];
  });
}

/**
 * Uses the same account state for the words, row tint and legend.
 * @param row - The account as returned by the server.
 * @returns The visible account state.
 */
export function userState(row: Row) {
  return userStates[row.user_status ?? (row.deleted ? 'deleted' : row.active !== '1' ? 'suspended' : row.verified ? 'verified' : 'unverified')];
}

/**
 * Preserves the server's masked values and provides a stable fallback.
 * @param row - A visible user.
 * @returns The name available in this session.
 */
export function userName(row: Row) {
  return [row.firstname, row.lastname].filter(Boolean).join(' ') || `User ${row.id}`;
}

interface ColumnOptions {
  finance: boolean;
  dogs: boolean;
  spaces: boolean;
  count: ReturnType<typeof useBookingPreview>['count'];
}

/**
 * Defines the user, guest and host columns using each role's own identifiers.
 * @param options - Permission flags and the shared bookings preview.
 * @returns Ordered, permission-aware server table columns.
 */
export function directoryColumns({ finance, dogs, spaces, count }: ColumnOptions): ColumnDef<Row>[] {
  const wallet = (amount: number | null | undefined, type: string) => amount == null ? '—' : (
    <span className={css.wallet}>{formatMoney(amount)}<small>{type}</small></span>
  );
  const columns: ColumnDef<Row>[] = [
    { key: 'firstname', label: 'User', sortable: true, render: row => (
      <Link to={`/customers/${row.id}`} className={css.person}>
        <span className={css.initials} aria-hidden="true" data-colour={row.id % 4}>{[row.firstname, row.lastname].map(word => word?.trim().match(/^\p{L}/u)?.[0]).join('').toLocaleUpperCase('en-AU') || 'U'}</span>
        <span><strong>{userName(row)}</strong><small className={css.login} data-method={row.sign_in}>{row.sign_in}</small></span>
      </Link>
    ) },
    { key: 'id', label: 'Account ID', sortable: true, render: row => <span className={css.mono}>{row.id}</span> },
    { key: 'email', label: 'Contact', render: row => (
      <span className={css.contact}><span>{row.email === null ? unreadableText(row.identity) : row.email || 'No email recorded'}</span>
        <small>{row.mobile === null ? unreadableText(row.identity) : row.mobile || '—'}</small></span>
    ) },
    { key: 'account_label', label: 'Role', sortable: true, render: row => (
      <span className={css.pill} data-tone={row.account_type === 'both' ? 'violet' : row.account_type === 'space' ? 'success' : row.account_type === 'dog' ? 'info' : 'neutral'}>
        {row.account_type ? ROLES[row.account_type] : 'Not set'}
      </span>
    ) },
    { key: 'guest_bookings', group: 'Guest', label: 'Bookings', sortable: true, align: 'center',
      render: row => count(row.guest_bookings, row.id, userName(row), 'guest') },
  ];
  if (finance) columns.push({ key: 'guest_wallet_cents', group: 'Guest', label: 'Wallet', sortable: true, sortKey: 'guest_wallet',
    render: row => wallet(row.guest_wallet_cents, 'Credit') });
  if (dogs) columns.push({ key: 'dogs', label: 'Dogs', group: 'Guest', sortable: true, sortKey: 'dog_ids',
    render: row => <DogTags row={row} name={userName(row)} /> });
  if (spaces) columns.push(
    { key: 'spaces', group: 'Host space', label: 'Space ID', sortable: true, sortKey: 'space_id',
      render: row => row.spaces?.length ? <div className={css.stack}>{row.spaces.map(space => (
        <Link key={space.id} to={`/spaces/${space.id}`} title={space.name} className={css.mono}>{space.space_no ?? space.id}</Link>
      ))}</div> : '—' },
    { key: 'space_status', group: 'Host space', label: 'Space status', sortable: true, render: row => (
      row.spaces?.length ? <div className={css.stack}>{row.spaces.map(space => (
        <div key={space.id}><span className={css.pill} data-tone={space.status === 'active' ? 'success' : 'warning'}>{space.status === 'active' ? 'Active' : 'Disabled'}</span></div>
      ))}</div> : row.account_type === 'space' || row.account_type === 'both' ? <span className={css.pill}>Not created</span> : '—'
    ) },
  );
  columns.push({ key: 'space_bookings', group: 'Host space', label: 'Space bookings', sortable: true, align: 'center',
    render: row => spaces && row.spaces?.length ? <div className={css.stack}>{row.spaces.map(space => (
      <div key={space.id}>{count(space.bookings, row.id, space.name || `Space ${space.space_no ?? space.id}`, 'host', space.id)}</div>
    ))}</div> : row.space_bookings ? count(row.space_bookings, row.id, userName(row), 'host') : '—' });
  if (finance) columns.push({ key: 'host_wallet_cents', group: 'Host space', label: 'Host wallet', sortable: true, sortKey: 'host_wallet',
    render: row => wallet(row.host_wallet_cents, 'Earnings') });
  columns.push(
    { key: 'user_status', label: 'Status', sortable: true, render: row => {
      const state = userState(row);
      return <span className={css.pill} data-tone={state.tone}>{state.label}</span>;
    } },
    { key: 'created_date', label: 'Joined', type: 'datetime', sortable: true, render: row => <Timestamp value={row.created_date} wall stack /> },
  );
  return columns;
}
