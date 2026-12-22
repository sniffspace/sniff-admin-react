import { formatLedgerDescription } from '@/lib/format';
import { Timestamp } from '@/components/common/Timestamp';
import { TransactionCorrection } from './TransactionCorrection';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Download, Eye, Receipt } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Button, Card, PageHead, StatCard } from '@/components/ui';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { FilterPanel } from '@/components/common/FilterPanel';
import { ListTool } from '@/components/common/ListTool';
import { SearchInput } from '@/components/common/SearchInput';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf, saveFile } from '@/lib/http';
import { formatDay, formatMoney } from '@/lib/format';
import financeStyles from './Transactions.module.css';
import styles from '../bookings/Bookings.module.css';
import { LEDGER_STATUS, financeApi, financeKeys, ledgerStatus } from './api';
import { Movements } from './SniffBankPage';
import type { LedgerRow } from './api';

const TABLE = {
  sortable: ['id', 'created_at', 'booking_date', 'amount_cents'] as const,
  defaultSort: 'id',
  defaultPerPage: 50,
  defaultOrder: 'desc' as const,
  filterKeys: ['type', 'paid', 'kind', 'created', 'booking', 'host_id'] as const,
};

const FILTERS: FilterDef[] = [
  { key: 'kind', label: 'Kind', type: 'select', options: [{ value: 'booking', label: 'Booking rows' }, { value: 'payout', label: 'Payouts to hosts' }, { value: 'liability', label: 'With a discount liability' }] },
  { key: 'type', label: 'Credit or debit', type: 'select', options: [{ value: 'credit', label: 'Credits' }, { value: 'debit', label: 'Debits' }] },
  { key: 'paid', label: 'Paid', type: 'select', options: [{ value: 'yes', label: 'Paid' }, { value: 'no', label: 'Not paid yet' }] },
  { key: 'created', label: 'Written on', type: 'daterange', hint: 'Sydney days.' },
  { key: 'booking', label: 'Visit date', type: 'daterange' },
  { key: 'host_id', label: 'Host', type: 'picker', source: 'customers' },
];

/**
 * Every row of the hosts' earnings ledger: what each completed booking earned,
 * cancellation charges, payouts and discount liabilities. The old admin's
 * "Host transaction" and "Liability transaction" lists in one.
 */
export default function TransactionsPage() {
  const { can } = useAuth();
  const [url] = useSearchParams();
  const guestView = url.get('view') === 'guest';
  const liability = !guestView && url.get('kind') === 'liability';
  const table = useServerTable(TABLE);
  const [action, setAction] = useState<{row:LedgerRow; mode:'edit'|'reverse'} | null>(null);
  const editable = (row: LedgerRow) => can('finance.adjust') && !row.paid && row.kind === 'booking' && !row.reversed && !/^(?:Reversal of transaction|Debit of credit) #/.test(row.description);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    document.title = 'Transactions · SniffSpace Admin';
  }, []);
  const list = useQuery({
    queryKey: financeKeys.transactions(table.key),
    queryFn: ({ signal }) => financeApi.transactions(table.queryParams, signal),
    placeholderData: keepPreviousData,
    enabled: !guestView,
  });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await financeApi.exportTransactions(table.queryParams);
      saveFile(blob, filename);
      toast.success('Export ready', `${filename} has been downloaded with the current search and filters.`);
    } catch (error) {
      toast.error('The export did not start', messageOf(error));
    }
    setExporting(false);
  };

  const description: ColumnDef<LedgerRow> = {key:'description',label:'Description',wrap:true,render:r=><span className={styles.statusCell}><strong>{formatLedgerDescription(r.description)}</strong>{r.created_at && !liability && <small>{<Timestamp value={r.created_at} />}</small>}</span>};
  const columns: ColumnDef<LedgerRow>[] = liability ? [
    {key:'booking',label:'Booking ID',render:r=>r.booking?.id ? <Link to={'/bookings/'+r.booking.id}>{r.booking.code}</Link> : r.booking?.code || '—'}, description,
    {key:'created_at',label:'Date',sortable:true,render:r=>r.created_at ? <Timestamp value={r.created_at} /> : '—'},
    {key:'amount_cents',label:'Total amount',sortable:true,align:'right',render:r=>formatMoney(r.amount_cents)},
    {key:'liability_cents',label:'Liability amount',align:'right',render:r=>formatMoney(r.liability_cents)},
  ] : [
    description,
    {key:'amount_cents',label:'Credit',align:'right',render:r=>r.type==='credit' ? <span className={styles.credit}>{formatMoney(r.amount_cents)}</span> : '—'},
    {key:'type',label:'Debit',align:'right',render:r=>r.type==='debit' ? <span className={styles.debit}>{formatMoney(r.amount_cents)}</span> : '—'},
    {key:'balance_cents',label:'Balance',align:'right',render:r=>formatMoney(r.balance_cents)},
    {key:'booking_date',label:'Booking Date',sortable:true,render:r=><span className={styles.statusCell}>{r.booking_date ? formatDay(r.booking_date) : '—'}{r.booking?.id && <Link to={'/bookings/'+r.booking.id}>#{r.booking.code}</Link>}</span>},
    {key:'host',label:'User',render:r=>r.host ? <Link to={'/customers/'+r.host.id}>{r.host.name}</Link> : '—'},
    {key:'paid',label:'Status',render:r=><span className={styles.statusCell}><Badge tone={ledgerStatus(r).tone} dot>{ledgerStatus(r).label}</Badge>{r.paid && r.paid_at && <small>{<Timestamp value={r.paid_at} wall />}</small>}</span>},
  ];
  const rowActions: RowActionDef<LedgerRow>[] = [{ key: 'booking', label: 'View booking', icon: <Eye size={16} aria-hidden="true" />, show: (r) => Boolean(r.booking && r.booking.id), to: (r) => `/bookings/${r.booking?.id}` }];

  rowActions.push({key:'edit',label:'Edit transaction',show:editable,onSelect:row=>setAction({row,mode:'edit'})},
    {key:'reverse',label:'Delete (reverse entry)',show:editable,onSelect:row=>setAction({row,mode:'reverse'})});
  return (
    <>
      {action && <TransactionCorrection row={action.row} mode={action.mode} close={()=>setAction(null)} />}
      <PageHead
        title="Transactions"

        crumbs={[{ label: 'Finance' }, { label: 'Transactions' }]}
        actions={
          !guestView && can('finance.export') ? (
            <ListTool><Button variant="secondary" icon={<Download size={16} aria-hidden="true" />} onClick={() => void exportCsv()} loading={exporting}>
              Export CSV
            </Button></ListTool>
          ) : undefined
        }
      />
      <nav aria-label="Transaction lists" className={financeStyles.tabs}>
        <Link aria-current={!guestView && !liability ? 'page':undefined} to="/finance/transactions">Host transactions</Link>
        <Link aria-current={guestView ? 'page':undefined} to="/finance/transactions?view=guest">Guest transactions</Link>
        <Link aria-current={liability ? 'page':undefined} to="/finance/transactions?kind=liability">Liability transactions</Link>
      </nav>
      {guestView ? <Movements ledgerColumns /> : <>
      {list.data ? (
        <div className={financeStyles.figures} role="group" aria-label="Transaction totals">
          <StatCard compact label="Transactions" value={list.data.total.toLocaleString('en-AU')} icon={<Receipt size={18} />} tone="info" />
          <StatCard compact label="Credits" value={formatMoney(list.data.summary.credits_cents)} icon={<ArrowDownLeft size={18} />} tone="success" />
          <StatCard compact label="Debits" value={formatMoney(list.data.summary.debits_cents)} icon={<ArrowUpRight size={18} />} tone="danger" />
        </div>
      ) : null}
      <div className={styles.filters}>
        <FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} placeholder="Booking number, details, host name, email or ID" label="Search transactions" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={Object.values(LEDGER_STATUS)} />} />
      </div>
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      <Card flush>
        <ServerTable<LedgerRow>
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
          rowTone={(r) => ledgerStatus(r).tone}
          emptyTitle="No transactions"
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={() => {
            table.clearFilters();
            table.setSearch('');
          }}
        />
      </Card>
      <p className={styles.footnote}>Primary times are Sydney time. Paid dates show when the month was marked as paid.</p></>}
    </>
  );
}
