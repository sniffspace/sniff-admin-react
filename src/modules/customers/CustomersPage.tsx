import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, Power, X } from 'lucide-react';
import type { ColumnDef, FilterDef, Id, RowActionDef } from '@/types';
import { Badge, Button, Card, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ServerTable } from '@/components/common/ServerTable';
import { FilterPanel } from '@/components/common/FilterPanel';
import { RowLegend } from '@/components/common/RowLegend';
import { SearchInput } from '@/components/common/SearchInput';
import { useServerTable } from '@/hooks/useServerTable';
import { toast } from '@/hooks/useToast';
import { useAuth } from '@/context/useAuth';
import { messageOf, saveFile } from '@/lib/http';
import { formatNumber } from '@/lib/format';
import { STATE_OPTIONS } from '@/modules/dashboard/api';
import { CUSTOMER_STATUS, customerKeys, customersApi, customerStatus, unreadableText } from './api';
import type { BulkAction, CustomerRow } from './api';
import styles from './Customers.module.css';

const TABLE = {
  sortable: ['id', 'firstname', 'created_date', 'last_login_time', 'account_label', 'sign_in', 'verified', 'active'] as const,
  defaultSort: 'id',
  defaultOrder: 'desc' as const,
  filterKeys: ['status', 'verified', 'account_type', 'user_type', 'sign_in', 'two_fa', 'newsletter', 'state', 'joined', 'login', 'never_signed_in'] as const,
};

const FILTERS: FilterDef[] = [
  { key: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'Active' }, { value: 'deactivated', label: 'Deactivated' }, { value: 'deleted', label: 'Deleted (pending removal)' }], placeholder: 'All statuses' },
  { key: 'verified', label: 'Verification', type: 'select', options: [{ value: '1', label: 'Fully verified' }, { value: '0', label: 'Not fully verified' }] },
  { key: 'account_type', label: 'Account', type: 'multiselect', options: [{ value: 'dog', label: 'Dog owner' }, { value: 'space', label: 'Host' }, { value: 'both', label: 'Both' }, { value: 'none', label: 'Not set' }] },
  { key: 'user_type', label: 'Kind', type: 'select', options: [{ value: '2', label: 'Personal' }, { value: '1', label: 'Business' }] },
  { key: 'sign_in', label: 'Signs in with', type: 'multiselect', options: [{ value: '0', label: 'Email code' }, { value: '1', label: 'Google' }, { value: '2', label: 'Facebook' }, { value: '3', label: 'Apple' }] },
  { key: 'two_fa', label: 'Email code at sign-in', type: 'select', options: [{ value: '1', label: 'On' }, { value: '0', label: 'Off' }] },
  { key: 'newsletter', label: 'Newsletter', type: 'select', options: [{ value: '1', label: 'Subscribed' }, { value: '0', label: 'Not subscribed' }] },
  { key: 'state', label: 'State', type: 'select', options: STATE_OPTIONS.map((s) => ({ value: s.value, label: s.label })), hint: 'Few accounts record a state' },
  { key: 'joined', label: 'Joined', type: 'daterange' },
  { key: 'login', label: 'Last sign-in', type: 'daterange' },
  { key: 'never_signed_in', label: 'Sign-in history', type: 'select', options: [{ value: '1', label: 'Never signed in' }] },
];

const fullName = (c: CustomerRow) => [c.firstname, c.lastname].filter(Boolean).join(' ') || `Customer ${c.id}`;

/** Each row carries its status colour (owner, 3 Dec 2026) - the same colour as its Status badge. */
const rowTone = (c: CustomerRow) => customerStatus(c).tone;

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
  const queryClient = useQueryClient();
  const canExport = can('customers.export');
  const table = useServerTable(TABLE);
  const [selected, setSelected] = useState<ReadonlySet<Id>>(new Set());
  const [bulkAction, setBulkAction] = useState<BulkAction | null>(null);
  const [exporting, setExporting] = useState(false);

  /* A new search, filter, sort or page starts a new selection: what is ticked is always on screen. */
  useEffect(() => {
    setSelected(new Set());
  }, [table.key]);

  useEffect(() => {
    document.title = 'Customers · SniffSpace Admin';
  }, []);

  const list = useQuery({
    queryKey: customerKeys.list(table.key),
    queryFn: ({ signal }) => customersApi.list(table.queryParams, signal),
    placeholderData: keepPreviousData,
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

  const columns: ColumnDef<CustomerRow>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '90px' },
    {
      key: 'firstname',
      label: 'Customer',
      sortable: true,
      render: (c) => (
        <Link to={`/customers/${c.id}`} className={styles.person}>
          <span className={styles.personName}>{fullName(c)}</span>
          <span className={styles.personSub}>{c.email === null ? unreadableText(c.identity) : c.email || 'No email recorded'}</span>
        </Link>
      ),
    },
    {
      key: 'mobile',
      label: 'Mobile',
      render: (c) => (c.mobile === null ? <span className="text-muted">{unreadableText(c.identity)}</span> : c.mobile || <span className="text-muted">—</span>),
    },
    { key: 'account_label', label: 'Account', sortable: true, render: (c) => <span>{c.account_label}</span> },
    { key: 'sign_in', label: 'Signs in with', sortable: true },
    {
      key: 'verified',
      label: 'Verified',
      sortable: true,
      render: (c) => (c.verified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Not fully</Badge>),
    },
    {
      key: 'active',
      label: 'Status',
      sortable: true,
      render: (c) => {
        const status = customerStatus(c);
        return <Badge tone={status.tone} dot>{status.label}</Badge>;
      },
    },
    { key: 'created_date', label: 'Joined', type: 'datetime', sortable: true },
    { key: 'last_login_time', label: 'Last sign-in', type: 'datetime', sortable: true },
  ];

  const rowActions: RowActionDef<CustomerRow>[] = [
    { key: 'view', label: 'Open', icon: <Eye size={16} aria-hidden="true" />, to: (c) => `/customers/${c.id}` },
    ...(canEdit
      ? ([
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
  ];

  return (
    <>
      <PageHead
        title="Customers"
        subtitle="Everyone with a SniffSpace account: dog owners and hosts."
        crumbs={[{ label: 'People' }, { label: 'Customers' }]}
        actions={
          canExport ? (
            <Button variant="secondary" icon={<Download size={16} aria-hidden="true" />} onClick={() => void exportCsv()} loading={exporting}>
              Export CSV{list.data ? ` (${formatNumber(list.data.total)})` : ''}
            </Button>
          ) : undefined
        }
      />
      <IdentityAccessBar />
      <div className={styles.filters}>
        <FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} placeholder="Name, email, mobile or ID" label="Search customers" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={Object.values(CUSTOMER_STATUS)} />} />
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
          rowTone={rowTone}
          zone="UTC"
          emptyTitle="No customers yet"
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={() => {
            table.clearFilters();
            table.setSearch('');
          }}
        />
      </Card>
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
