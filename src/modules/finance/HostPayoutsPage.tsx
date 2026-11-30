import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Download, Eye, FileText, RefreshCw, X } from 'lucide-react';
import type { ColumnDef, Id, RowActionDef } from '@/types';
import { Badge, Button, Card, PageHead, selectClassName } from '@/components/ui';
import { ServerTable } from '@/components/common/ServerTable';
import { SearchInput } from '@/components/common/SearchInput';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf, saveFile } from '@/lib/http';
import { openInvoice } from './openInvoice';
import { formatMoney, formatNumber, formatWallClock } from '@/lib/format';
import styles from '../bookings/Bookings.module.css';
import fin from './Finance.module.css';
import { MONTH_NAMES, financeApi, financeKeys } from './api';
import type { PayoutRow } from './api';
import { MarkManyPaidDialog, MarkPaidDialog } from './PayoutDialogs';
import type { PayoutTarget } from './PayoutDialogs';
import { readMonth, yearOptions } from './month';

const TABLE = {
  sortable: ['amount_cents', 'name', 'host_id', 'paid_at'] as const,
  defaultSort: 'amount_cents',
  defaultOrder: 'desc' as const,
  filterKeys: ['state', 'month', 'year'] as const,
};
const BULK_MAX = 50;

const targetOf = (r: PayoutRow, month: number, year: number, label: string): PayoutTarget => ({
  hostId: Number(r.id),
  name: r.host.name,
  month,
  year,
  label,
  amountCents: r.amount_cents,
  creditsCents: r.credits_cents,
  debitsCents: r.debits_cents,
  fingerprint: r.fingerprint || '',
  bankChangedAt: r.host.bank.changed_at,
});

/**
 * Host payouts: what each host is owed for a month, "Mark as paid" (one or
 * several), the invoice and the CSV for the bank. Replaces the old admin's
 * "Host payment" and "Host completed payment" pages.
 */
export default function HostPayoutsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const canPay = can('finance.payout');
  const table = useServerTable(TABLE);
  const { month, year } = readMonth(table.params.filters.month, table.params.filters.year);
  const state = table.params.filters.state === 'paid' ? 'paid' : 'to_pay';
  const [paying, setPaying] = useState<PayoutTarget | null>(null);
  const [many, setMany] = useState<PayoutTarget[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<Id>>(new Set());
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    document.title = 'Host payouts · SniffSpace Admin';
  }, []);
  useEffect(() => setSelected(new Set()), [month, year, state]);

  const params = useMemo(() => ({ ...table.queryParams, month, year, state }), [table.queryParams, month, year, state]);
  const list = useQuery({
    queryKey: financeKeys.payouts(`${table.key}|${month}|${year}|${state}`),
    queryFn: ({ signal }) => financeApi.payouts(params, signal),
    placeholderData: keepPreviousData,
  });
  const label = list.data?.month.label ?? `${MONTH_NAMES[month - 1]} ${year}`;
  const remake = useMutation({ mutationFn: (r: PayoutRow) => financeApi.remakeInvoice(r.id, month, year) });

  const setMonth = (m: number, y: number) => table.setFilters({ month: String(m), year: String(y) });
  const rowsById = new Map((list.data?.rows ?? []).map((r) => [r.id, r]));
  const toggle = (id: Id) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < BULK_MAX && rowsById.get(id)?.can_pay) next.add(id);
      return next;
    });
  const toggleAll = (ids: Id[]) =>
    setSelected((current) => {
      const payable = ids.filter((id) => rowsById.get(id)?.can_pay);
      const allOn = payable.every((id) => current.has(id));
      const next = new Set(current);
      for (const id of payable) {
        if (allOn) next.delete(id);
        else if (next.size < BULK_MAX) next.add(id);
      }
      return next;
    });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await financeApi.exportPayouts(params);
      saveFile(blob, filename);
      toast.success('Export ready', `${filename} has been downloaded${canPay ? ', with the bank details' : ''}.`);
    } catch (error) {
      toast.error('The export did not start', messageOf(error));
    }
    setExporting(false);
  };
  const remakeInvoice = async (r: PayoutRow) => {
    try {
      const made = await remake.mutateAsync(r);
      toast.success('Invoice made', `${made.name} is ready.`);
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    } catch (error) {
      toast.error('The invoice was not made', messageOf(error));
    }
  };

  const columns: ColumnDef<PayoutRow>[] = [
    {
      key: 'host',
      label: 'Host',
      render: (r) => (
        <Link to={`/finance/payouts/${r.id}?month=${month}&year=${year}`} className={styles.who}>
          <span className={styles.whoName}>{r.host.name}</span>
          <span className={styles.whoSub}>{[r.host.account_no ? `Account ${r.host.account_no}` : '', r.host.email].filter(Boolean).join(' · ') || `Host ${r.id}`}</span>
        </Link>
      ),
    },
    { key: 'credit_rows', label: 'Spaces', render: (r) => <span className={styles.whoSub}>{r.host.spaces || '—'}</span> },
    {
      key: 'credits_cents',
      label: 'Credits',
      align: 'right',
      render: (r) => (
        <span className={styles.moneyCell}>
          {formatMoney(r.credits_cents)}
          <span className={styles.whoSub}>{formatNumber(r.credit_rows)} booking{r.credit_rows === 1 ? '' : 's'}</span>
        </span>
      ),
    },
    {
      key: 'debits_cents',
      label: 'Debits',
      align: 'right',
      render: (r) => (r.debits_cents ? <span className={styles.debit}>−{formatMoney(r.debits_cents)}</span> : <span className="text-muted">—</span>),
    },
    {
      key: 'amount_cents',
      label: state === 'paid' ? 'Settled' : 'To pay',
      sortable: true,
      align: 'right',
      render: (r) => <strong>{formatMoney(r.amount_cents)}</strong>,
    },
    state === 'paid'
      ? { key: 'paid_at', label: 'Paid on', sortable: true, render: (r) => (r.paid_at ? formatWallClock(r.paid_at) : '—') }
      : {
          key: 'can_pay',
          label: 'Bank account',
          render: (r) =>
            r.host.bank.on_file ? (
              <span className={styles.statusCell}>
                <Badge tone={r.host.bank.changed_recently ? 'warning' : 'success'} dot>
                  {r.host.bank.changed_recently ? 'Changed recently' : 'On file'}
                </Badge>
              </span>
            ) : (
              <Badge tone="danger" dot>
                Missing
              </Badge>
            ),
        },
    {
      key: 'invoice',
      label: 'Invoice',
      render: (r) =>
        r.invoice.exists ? (
          <Badge tone="success" dot>
            Made
          </Badge>
        ) : (
          <span className="text-muted">{state === 'paid' ? 'Not made' : '—'}</span>
        ),
    },
  ];

  const rowActions: RowActionDef<PayoutRow>[] = [
    { key: 'pay', label: 'Mark as paid', icon: <CircleCheck size={16} aria-hidden="true" />, permission: 'finance.payout', show: (r) => state === 'to_pay' && r.can_pay, onSelect: (r) => setPaying(targetOf(r, month, year, label)) },
    { key: 'open', label: 'Open the month', icon: <Eye size={16} aria-hidden="true" />, to: (r) => `/finance/payouts/${r.id}?month=${month}&year=${year}` },
    { key: 'invoice', label: 'View the invoice', icon: <FileText size={16} aria-hidden="true" />, show: (r) => r.invoice.exists, onSelect: (r) => openInvoice(r.id, month, year) },
    { key: 'remake', label: 'Make the invoice again', icon: <RefreshCw size={16} aria-hidden="true" />, permission: 'finance.invoice', show: () => state === 'paid', onSelect: (r) => remakeInvoice(r) },
  ];

  const s = list.data?.summary;
  const chosenTargets = [...selected].map((id) => rowsById.get(id)).filter((r): r is PayoutRow => Boolean(r)).map((r) => targetOf(r, month, year, label));
  return (
    <>
      <PageHead
        title="Host payouts"
        subtitle="What each host is owed for a month. Transfer it by bank, then mark it as paid: the invoice is made and the host is told."
        crumbs={[{ label: 'Finance' }, { label: 'Host payouts' }]}
        actions={
          can('finance.export') ? (
            <Button variant="secondary" icon={<Download size={16} aria-hidden="true" />} onClick={() => void exportCsv()} loading={exporting}>
              Export CSV
            </Button>
          ) : undefined
        }
      />
      <div className={fin.monthBar}>
        <label>
          Month
          <select className={selectClassName} value={month} onChange={(e) => setMonth(Number(e.target.value), year)} aria-label="Month">
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Year
          <select className={selectClassName} value={year} onChange={(e) => setMonth(month, Number(e.target.value))} aria-label="Year">
            {yearOptions().map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <p className={fin.monthHint}>
          Credits count by the booking’s month, debits by the month they were made (Sydney time).{list.data?.month.future ? ' This month has not started yet.' : ''}
        </p>
      </div>
      <div className={styles.tabs} role="radiogroup" aria-label="Payout state">
        {(['to_pay', 'paid'] as const).map((value) => (
          <button key={value} type="button" role="radio" aria-checked={state === value} onClick={() => table.setFilter('state', value === 'to_pay' ? undefined : value)}>
            {value === 'to_pay' ? 'To pay' : 'Paid'}
            {s ? <span>{formatNumber(value === 'to_pay' ? s.to_pay_hosts : s.paid_hosts)}</span> : null}
          </button>
        ))}
      </div>
      {s && state === 'to_pay' && s.hosts ? (
        <p className={styles.owed} role="status">
          {formatMoney(s.amount_cents)} to pay to {formatNumber(s.hosts)} host{s.hosts === 1 ? '' : 's'} for {label}.{s.without_bank ? ` ${formatNumber(s.without_bank)} ha${s.without_bank === 1 ? 's' : 've'} no bank account yet.` : ''}
        </p>
      ) : null}
      <div className={styles.toolbar}>
        <SearchInput value={table.search} onChange={table.setSearch} placeholder="Host name, email, mobile, host ID or account number" label="Search host payouts" />
      </div>
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      {canPay && state === 'to_pay' && selected.size ? (
        <div className={fin.bulkBar} role="region" aria-label="Bulk actions">
          <span className={fin.bulkCount}>
            {formatNumber(selected.size)} selected · {formatMoney(chosenTargets.reduce((n, t) => n + t.amountCents, 0))}
          </span>
          <Button size="sm" variant="primary" onClick={() => setMany(chosenTargets)}>
            Mark selected as paid
          </Button>
          <Button size="sm" variant="ghost" icon={<X size={14} aria-hidden="true" />} onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </div>
      ) : null}
      <Card flush>
        <ServerTable<PayoutRow>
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
          selectable={canPay && state === 'to_pay'}
          selectedIds={selected}
          onToggleSelect={toggle}
          onToggleAll={toggleAll}
          emptyTitle={state === 'paid' ? `Nothing paid for ${label} yet` : `Nothing to pay for ${label}`}
          hasActiveFilters={Boolean(table.params.search)}
          onClearFilters={() => table.setSearch('')}
        />
      </Card>
      <p className={styles.footnote}>Paid = credits less debits, never below $0.00. A host without a bank account cannot be marked as paid until they add one in the app.</p>
      {canPay ? (
        <>
          <MarkPaidDialog target={paying} onClose={() => setPaying(null)} />
          <MarkManyPaidDialog targets={many} month={month} year={year} label={label} onClose={() => setMany(null)} onDone={() => setSelected(new Set())} />
        </>
      ) : null}
    </>
  );
}
