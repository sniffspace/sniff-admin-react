import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, Info, Pencil, Plus, Power, Trash2, X } from 'lucide-react';
import type { FilterDef, Id, RowActionDef } from '@/types';
import { Button, Card, LinkButton, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ServerTable } from '@/components/common/ServerTable';
import { FilterPanel } from '@/components/common/FilterPanel';
import { ListTool } from '@/components/common/ListTool';
import { SearchInput } from '@/components/common/SearchInput';
import { RowLegend } from '@/components/common/RowLegend';
import { Timestamp } from '@/components/common/Timestamp';
import { Modal } from '@/components/common/Modal';
import { DeleteCustomerDialog } from './DeleteCustomerDialog';
import { useBookingPreview } from './useBookingPreview';
import { NewUserButton, UserMetrics, UserSort } from './UserDirectory';
import { directoryColumns, userLegend, userName as fullName, userState } from './directoryColumns';
import css from './UserDirectory.module.css';
import { useServerTable } from '@/hooks/useServerTable';
import { toast } from '@/hooks/useToast';
import { useAuth } from '@/context/useAuth';
import { messageOf, saveFile } from '@/lib/http';
import { formatNumber } from '@/lib/format';
import { STATE_OPTIONS } from '@/modules/dashboard/api';
import { customerKeys, customersApi } from './api';
import type { BulkAction, UserOverviewRow as CustomerRow } from './api';
import styles from './Customers.module.css';

const TABLE = {
  sortable: ['id', 'firstname', 'created_date', 'last_login_time', 'account_label', 'sign_in', 'verified', 'active', 'user_status', 'guest_bookings', 'space_bookings', 'guest_wallet', 'host_wallet', 'dog_ids', 'space_id', 'space_status'] as const,
  defaultSort: 'id',
  defaultOrder: 'desc' as const,
  filterKeys: ['status', 'verified', 'account_type', 'user_type', 'sign_in', 'two_fa', 'newsletter', 'state', 'joined', 'login', 'never_signed_in', 'space_status', 'user_status'] as const,
};

const FILTERS: FilterDef[] = [
  { key: 'user_status', label: 'User status', type: 'select', options: [{ value: 'verified', label: 'Verified' }, { value: 'unverified', label: 'Unverified' }, { value: 'suspended', label: 'Suspended' }, { value: 'deleted', label: 'Deleted' }] },
  { key: 'space_status', label: 'Space status', type: 'select', options: [{ value: 'active', label: 'Space active' }, { value: 'disabled', label: 'Space disabled' }, { value: 'none', label: 'No space yet' }] },
  { key: 'status', label: 'Account access', type: 'select', options: [{ value: 'active', label: 'Active' }, { value: 'deactivated', label: 'Suspended' }, { value: 'deleted', label: 'Deleted (pending removal)' }], placeholder: 'All statuses' },
  { key: 'verified', label: 'Verification', type: 'select', options: [{ value: '1', label: 'Fully verified' }, { value: '0', label: 'Not fully verified' }] },
  { key: 'account_type', label: 'Roles', type: 'multiselect', options: [{ value: 'dog', label: 'Guest only' }, { value: 'space', label: 'Host only' }, { value: 'both', label: 'Guest + Host' }, { value: 'none', label: 'Not set' }] },
  { key: 'user_type', label: 'Kind', type: 'select', options: [{ value: '2', label: 'Personal' }, { value: '1', label: 'Business' }] },
  { key: 'sign_in', label: 'Signs in with', type: 'multiselect', options: [{ value: '0', label: 'Email code' }, { value: '1', label: 'Google' }, { value: '2', label: 'Facebook' }, { value: '3', label: 'Apple' }] },
  { key: 'two_fa', label: 'Email code at sign-in', type: 'select', options: [{ value: '1', label: 'On' }, { value: '0', label: 'Off' }] },
  { key: 'newsletter', label: 'Newsletter', type: 'select', options: [{ value: '1', label: 'Subscribed' }, { value: '0', label: 'Not subscribed' }] },
  { key: 'state', label: 'State', type: 'select', options: STATE_OPTIONS.map((s) => ({ value: s.value, label: s.label })), hint: 'Few accounts record a state' },
  { key: 'joined', label: 'Joined', type: 'daterange' },
  { key: 'login', label: 'Last sign-in', type: 'daterange' },
  { key: 'never_signed_in', label: 'Sign-in history', type: 'select', options: [{ value: '1', label: 'Never signed in' }] },
];

const BULK_MAX = 100;
const BULK_TEXT: Record<BulkAction, { label: string; done: string; title: string; message: (n: string) => string; tone: 'default' | 'danger' }> = {
  activate: { label: 'Activate', done: 'activated', title: 'Activate the selected customers?', message: (n) => `${n} will be able to sign in to the app again.`, tone: 'default' },
  deactivate: {
    label: 'Deactivate',
    done: 'deactivated',
    title: 'Deactivate the selected customers?',
    message: (n) => `${n} will be signed out of the app and cannot sign in until reactivated. Their bookings are not changed.`,
    tone: 'danger',
  },
};

export default function CustomersPage() {
  const { can } = useAuth();
  const canEdit = can('customers.edit');
  const canCreate = can('customers.view') && can('customers.create');
  const queryClient = useQueryClient();
  const canExport = can('customers.export');
  const table = useServerTable(TABLE);
  const canDelete = can('customers.delete');
  const finance = can('finance.view');
  const spaces = can('spaces.view');
  const dogs = can('dogs.view');
  const { count, popup, close } = useBookingPreview(can('bookings.view'));
  const [selectedDialog, setSelectedDialog] = useState<{ id: Id; kind: 'info' | 'delete' } | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<Id>>(new Set());
  const [bulkAction, setBulkAction] = useState<BulkAction | null>(null);
  const [exporting, setExporting] = useState(false);

  /* A new search, filter, sort or page starts a new selection: what is ticked is always on screen. */
  useEffect(() => {
    setSelected(new Set());
    setSelectedDialog(null);
    close();
  }, [close, table.key]);

  useEffect(() => {
    document.title = 'Users · SniffSpace Admin';
  }, []);

  const list = useQuery({
    queryKey: [...customerKeys.list(table.key), finance, spaces, dogs, canEdit],
    queryFn: ({ signal }) => customersApi.list(table.queryParams, signal),
    retry: false,
  });

  const act = useMutation({ mutationFn: (run: () => Promise<unknown>) => run(), onSuccess: () => void queryClient.invalidateQueries({ queryKey: customerKeys.all }) });
  const run = async (fn: () => Promise<unknown>, success: string) => {
    try {
      await act.mutateAsync(fn);
      toast.success(success);
    } catch (error) {
      toast.error('That did not work', messageOf(error));
    }
  };

  const bulk = useMutation({
    mutationFn: ({ action, ids }: { action: BulkAction; ids: Id[] }) => customersApi.bulk(action, ids),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: customerKeys.all }),
  });
  const runBulk = async () => {
    if (!bulkAction) return;
    const text = BULK_TEXT[bulkAction];
    try {
      const result = await bulk.mutateAsync({ action: bulkAction, ids: [...selected] });
      const failures = result.results.filter((r) => !r.ok && !r.unchanged);
      const summary = `${result.changed} ${text.done}${result.unchanged ? `, ${result.unchanged} already done` : ''}`;
      if (failures.length) {
        toast.error(
          `${summary}, ${failures.length} not changed`,
          failures
            .slice(0, 3)
            .map((f) => `Customer ${f.id}: ${f.message}`)
            .join(' '),
        );
      } else toast.success(`Done: ${summary}.`);
      setSelected(new Set());
    } catch (error) {
      toast.error('Nothing was changed', messageOf(error));
    }
    setBulkAction(null);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await customersApi.exportCsv(table.queryParams);
      saveFile(blob, filename);
      toast.success('Export ready', `${filename} has been downloaded with the current search and filters.`);
    } catch (error) {
      toast.error('The export did not start', messageOf(error));
    }
    setExporting(false);
  };

  const toggle = (id: Id) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < BULK_MAX) next.add(id);
      return next;
    });
  const toggleAll = (ids: Id[]) =>
    setSelected((current) => {
      const allOn = ids.every((id) => current.has(id));
      const next = new Set(current);
      for (const id of ids) {
        if (allOn) next.delete(id);
        else if (next.size < BULK_MAX) next.add(id);
      }
      return next;
    });

  const columns = directoryColumns({ finance, dogs, spaces, count });
  const dialogUser = list.data?.rows.find(row => row.id === selectedDialog?.id);
  const rowActions: RowActionDef<CustomerRow>[] = [
    { key: 'view', label: 'View user', icon: <Eye size={16} aria-hidden="true" />, to: (c) => `/customers/${c.id}` },
    { key: 'info', label: 'User info', icon: <Info size={16} />, onSelect: row => setSelectedDialog({ id: row.id, kind: 'info' }) },
    ...(canEdit
      ? ([
          {
            key: 'edit', label: 'Edit user', icon: <Pencil size={16} />,
            show: (c: CustomerRow) => !c.deleted, to: (c: CustomerRow) => `/customers/${c.id}/edit`,
          },
          {
            key: 'deactivate',
            label: 'Deactivate',
            icon: <Power size={16} aria-hidden="true" />,
            tone: 'danger',
            show: (c: CustomerRow) => c.active === '1' && !c.deleted,
            confirm: (c: CustomerRow) => ({ title: 'Deactivate this customer?', message: `${fullName(c)} is signed out of the app and cannot sign in until reactivated. Their bookings are not changed.`, confirmLabel: 'Deactivate' }),
            onSelect: (c: CustomerRow) => run(() => customersApi.setActive(c.id, '0'), `${fullName(c)} has been deactivated.`),
          },
          {
            key: 'activate',
            label: 'Activate',
            icon: <Power size={16} aria-hidden="true" />,
            show: (c: CustomerRow) => c.active === '0' && !c.deleted,
            onSelect: (c: CustomerRow) => run(() => customersApi.setActive(c.id, '1'), `${fullName(c)} has been activated.`),
          },
        ] satisfies RowActionDef<CustomerRow>[])
      : []),
    { key: 'delete', label: 'Delete user', icon: <Trash2 size={16} />, tone: 'danger', permission: 'customers.delete',
      show: row => !row.deleted, onSelect: row => setSelectedDialog({ id: row.id, kind: 'delete' }) },
  ];

  return (
    <>
      <PageHead title="Users" subtitle="Every guest and host account, with their dogs, spaces, bookings and wallets."
        crumbs={[{ label: 'Operations' }, { label: 'Users' }]}
        actions={canExport || canEdit || canCreate ? <>
          {/* The export uses the applied search, so it waits while typed words are still on their way. */}
          {canExport ? <ListTool><Button className={canCreate && canEdit ? styles.userAction : undefined} variant="secondary" icon={<Download size={16} aria-hidden="true" />} onClick={() => void exportCsv()} loading={exporting}
            disabled={table.search.trim() !== (table.params.search ?? '')}>Export CSV</Button></ListTool> : null}
          {canEdit ? <NewUserButton registration={list.data?.registration_url} secondary={canCreate} /> : null}
          {canCreate ? <LinkButton className={styles.userAction} to="/customers/new" variant="primary" icon={<Plus size={16} aria-hidden="true" />}>New user</LinkButton> : null}
        </> : undefined} />
      <IdentityAccessBar />
      {(list.isPending || list.data?.summary) && <UserMetrics summary={list.data?.summary} finance={finance} />}
      <div className={css.filters}>
        <FilterPanel
          search={<SearchInput value={table.search} onChange={table.setSearch} placeholder="Name, email, phone or account ID" label="Search users" />}
          filters={spaces ? FILTERS : FILTERS.filter(def => def.key !== 'space_status')} values={table.params.filters} onChange={table.setFilter}
          onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={userLegend} />}>
          <UserSort sort={table.params.sort} order={table.params.order} onSort={table.sort} />
        </FilterPanel>
      </div>
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      {canEdit && selected.size ? (
        <div className={styles.bulkBar} role="region" aria-label="Bulk actions">
          <span className={styles.bulkCount}>
            {formatNumber(selected.size)} selected{selected.size >= BULK_MAX ? ' (the most at once)' : ''}
          </span>
          {(Object.keys(BULK_TEXT) as BulkAction[]).map((action) => (
            <Button key={action} size="sm" variant={BULK_TEXT[action].tone === 'danger' ? 'danger' : 'secondary'} onClick={() => setBulkAction(action)}>
              {BULK_TEXT[action].label}
            </Button>
          ))}
          <Button size="sm" variant="ghost" icon={<X size={14} aria-hidden="true" />} onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </div>
      ) : null}
      <div className={css.directory}>
      <Card flush>
        <ServerTable<CustomerRow>
          selectable={canEdit}
          selectedIds={selected}
          onToggleSelect={toggle}
          onToggleAll={toggleAll}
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
          rowTone={row => userState(row).tone}
          rowTools={row => (
            <span className={css.rowTools}>
              <Link to={`/customers/${row.id}`} title="View profile" aria-label={`View profile for ${fullName(row)}`}><Eye size={14} /></Link>
              {canEdit && !row.deleted && <Link to={`/customers/${row.id}/edit`} title="Edit user" aria-label={`Edit user ${fullName(row)}`}><Pencil size={14} /></Link>}
            </span>
          )}
          zone="UTC"
          emptyTitle="No users yet"
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={table.resetFilters}
        />
      </Card>
      </div>
      {popup}
      {canDelete && dialogUser && selectedDialog?.kind === 'delete' && (
        <DeleteCustomerDialog open customerId={dialogUser.id} name={fullName(dialogUser)} onClose={() => setSelectedDialog(null)}
          onDeleted={() => { setSelected(new Set()); setSelectedDialog(null); }} />
      )}
      {dialogUser && selectedDialog?.kind === 'info' && (
        <Modal open size="sm" title="User info" onClose={() => setSelectedDialog(null)}>
          <div className={css.registration}>
            <strong>{fullName(dialogUser)} · {dialogUser.id}</strong>
            <p>{dialogUser.account_label} · {dialogUser.sign_in} · {dialogUser.verified ? 'Verified' : 'Unverified'}</p>
            <p>Last sign-in {dialogUser.last_login_time ? <Timestamp value={dialogUser.last_login_time} zone="UTC" /> : '—'}</p>
            <Link to={`/customers/${dialogUser.id}`}>View profile</Link>
          </div>
        </Modal>
      )}
      <p className={styles.footnote}>
        Times are Sydney time.{' '}
        {list.data?.identity_revealed
          ? 'Email, mobile and surname are shown in full until your access code’s time runs out. The export stays masked.'
          : 'Email, mobile and surname are masked. Choose Show real details above to see them in full in this list too, for 30 minutes. The export always stays masked.'}
      </p>
      <ConfirmDialog
        open={Boolean(bulkAction)}
        tone={bulkAction ? BULK_TEXT[bulkAction].tone : 'default'}
        title={bulkAction ? BULK_TEXT[bulkAction].title : ''}
        message={
          bulkAction
            ? `${BULK_TEXT[bulkAction].message(selected.size === 1 ? '1 customer' : `${formatNumber(selected.size)} customers`)} Each change is recorded. Nothing is sent to them.`
            : ''
        }
        confirmLabel={bulkAction ? BULK_TEXT[bulkAction].label : 'Confirm'}
        busy={bulk.isPending}
        onCancel={() => setBulkAction(null)}
        onConfirm={runBulk}
      />
    </>
  );
}
