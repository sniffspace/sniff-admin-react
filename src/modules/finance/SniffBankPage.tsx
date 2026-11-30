import { formatLedgerDescription } from '@/lib/format';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download, Eye } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Button, Card, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ServerTable } from '@/components/common/ServerTable';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf, saveFile } from '@/lib/http';
import { SpaceTime } from '@/components/common/SpaceTime';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import styles from '../bookings/Bookings.module.css';
import { financeApi, financeKeys } from './api';
import type { Movement, WalletRow } from './api';

const WALLETS = {
  sortable: ['balance_cents', 'last_at', 'movements', 'id'] as const,
  defaultSort: 'balance_cents',
  defaultOrder: 'desc' as const,
  filterKeys: ['balance'] as const,
};
const MOVEMENTS = {
  sortable: ['id', 'amount_cents'] as const,
  defaultSort: 'id',
  defaultOrder: 'desc' as const,
  filterKeys: ['type', 'created', 'guest_id'] as const,
};
const MOVEMENT_FILTERS: FilterDef[] = [
  { key: 'type', label: 'Credit or debit', type: 'select', options: [{ value: 'credit', label: 'Money in' }, { value: 'debit', label: 'Money out' }] },
  { key: 'created', label: 'Date', type: 'daterange', hint: 'Sydney days.' },
  { key: 'guest_id', label: 'Customer ID', type: 'number' },
];
const BALANCE_TABS: { value: '' | 'positive' | 'zero' | 'negative'; label: string }[] = [
  { value: 'positive', label: 'Holding money' },
  { value: '', label: 'All wallets' },
  { value: 'zero', label: 'Empty' },
  { value: 'negative', label: 'Below zero' },
];

function Wallets() {
  const { can } = useAuth();
  const table = useServerTable(WALLETS);
  const [exporting, setExporting] = useState(false);
  const list = useQuery({ queryKey: financeKeys.wallets(table.key), queryFn: ({ signal }) => financeApi.wallets(table.queryParams, signal), placeholderData: keepPreviousData });
  const balance = typeof table.params.filters.balance === 'string' ? table.params.filters.balance : '';
  const s = list.data?.summary;
  const countOf = (v: string) => (!s ? null : v === 'positive' ? s.positive : v === 'zero' ? s.zero : v === 'negative' ? s.negative : s.guests);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await financeApi.exportWallets(table.queryParams);
      saveFile(blob, filename);
      toast.success('Export ready', `${filename} has been downloaded.`);
    } catch (error) {
      toast.error('The export did not start', messageOf(error));
    }
    setExporting(false);
  };

  const columns: ColumnDef<WalletRow>[] = [
    {
      key: 'guest',
      label: 'Customer',
      render: (r) => (
        <Link to={`/finance/ledger/${r.id}`} className={styles.who}>
          <span className={styles.whoName}>{r.guest?.name || `Customer ${r.id}`}</span>
          <span className={styles.whoSub}>{[r.guest?.email, r.guest?.mobile].filter(Boolean).join(' · ') || `ID ${r.id}`}</span>
        </Link>
      ),
    },
    { key: 'balance_cents', label: 'Balance', sortable: true, align: 'right', render: (r) => <strong className={r.balance_cents < 0 ? styles.debit : undefined}>{formatMoney(r.balance_cents)}</strong> },
    { key: 'movements', label: 'Movements', sortable: true, align: 'right', render: (r) => formatNumber(r.movements) },
    { key: 'last_at', label: 'Last movement', sortable: true, render: (r) => (r.last_at ? <>{formatDateTime(r.last_at)}<SpaceTime text={r.last_space_time} /></> : '—') },
  ];
  const rowActions: RowActionDef<WalletRow>[] = [{ key: 'open', label: 'Open the wallet', icon: <Eye size={16} aria-hidden="true" />, to: (r) => `/finance/ledger/${r.id}` }];

  return (
    <>
      {s ? (
        <p className={styles.owed} role="status">
          {formatNumber(s.positive)} customer{s.positive === 1 ? '' : 's'} hold {formatMoney(s.owed_cents)} in SniffBank.
        </p>
      ) : null}
      <div className={styles.tabs} role="radiogroup" aria-label="Wallet balance">
        {BALANCE_TABS.map((t) => {
          const n = countOf(t.value);
          return (
            <button key={t.value || 'all'} type="button" role="radio" aria-checked={balance === t.value} className={styles.tab} onClick={() => table.setFilter('balance', t.value || undefined)}>
              {t.label}
              {n !== null ? <span className={styles.tabCount}>{formatNumber(n)}</span> : null}
            </button>
          );
        })}
      </div>
      <div className={styles.toolbar}>
        <SearchInput value={table.search} onChange={table.setSearch} placeholder="Customer name, email, mobile or ID" label="Search wallets" />
        {can('finance.export') ? (
          <Button variant="secondary" size="sm" icon={<Download size={16} aria-hidden="true" />} onClick={() => void exportCsv()} loading={exporting}>
            Export CSV
          </Button>
        ) : null}
      </div>
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      <Card flush>
        <ServerTable<WalletRow>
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
          rowTo={(r) => `/finance/ledger/${r.id}`}
          emptyTitle="No wallets"
          hasActiveFilters={Boolean(balance) || Boolean(table.params.search)}
          onClearFilters={() => {
            table.setFilter('balance', undefined);
            table.setSearch('');
          }}
        />
      </Card>
    </>
  );
}

export function Movements({ ledgerColumns = false }: { ledgerColumns?: boolean } = {}) {
  const table = useServerTable(MOVEMENTS);
  const list = useQuery({ queryKey: ledgerColumns ? ['finance','guest-transactions',table.key] : financeKeys.movements(table.key), queryFn: ({ signal }) => ledgerColumns ? financeApi.guestTransactions(table.queryParams,signal) : financeApi.movements(table.queryParams, signal), placeholderData: keepPreviousData });
  const standard: ColumnDef<Movement>[] = [
    { key: 'created_at', label: 'Date', sortKey: 'id', sortable: true, render: (r) => (r.created_at ? <>{formatDateTime(r.created_at)}<SpaceTime text={r.created_space_time} /></> : '—') },
    {
      key: 'guest',
      label: 'Customer',
      render: (r) =>
        r.guest ? (
          <Link to={ledgerColumns ? `/customers/${r.guest.id}` : `/finance/ledger/${r.guest.id}`} className={styles.who}>
            <span className={styles.whoName}>{r.guest.name}</span>
            <span className={styles.whoSub}>{r.guest.email || `ID ${r.guest.id}`}</span>
          </Link>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    {
      key: 'description',
      label: 'Details',
      wrap: true,
      render: (r) => (
        <span className={styles.statusCell}>
          <span>{formatLedgerDescription(r.description)}</span>
          {r.booking ? <span className={styles.whoSub}>{r.booking.id ? <Link to={`/bookings/${r.booking.id}`}>Booking #{r.booking.key}</Link> : `Booking #${r.booking.key}`}</span> : null}
        </span>
      ),
    },
    {
      key: 'amount_cents',
      label: 'Amount',
      sortable: true,
      align: 'right',
      render: (r) => (
        <span className={r.type === 'debit' ? styles.debit : styles.credit}>
          {r.type === 'debit' ? '−' : '+'}
          {formatMoney(r.amount_cents)}
        </span>
      ),
    },
    { key: 'balance_cents', label: 'Balance after', align: 'right', render: (r) => formatMoney(r.balance_cents) },
  ];
  const columns: ColumnDef<Movement>[] = ledgerColumns ? [
    {...standard[2]!,label:'Description'}, {key:'amount_cents',label:'Credit',align:'right',render:r=>r.type==='credit'?formatMoney(r.amount_cents):'—'},
    {key:'type',label:'Debit',align:'right',render:r=>r.type==='debit'?formatMoney(r.amount_cents):'—'},
    {...standard[4]!,label:'Balance'}, {...standard[1]!,label:'User'},standard[0]!,
  ] : standard;
  return (
    <>
      <div className={styles.toolbar}>
        <SearchInput value={table.search} onChange={table.setSearch} placeholder="Details, booking number, customer name, email or ID" label="Search movements" />
      </div>
      <div className={styles.filters}>
        <FilterPanel filters={MOVEMENT_FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} />
      </div>
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      <Card flush>
        <ServerTable<Movement>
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
          emptyTitle="No movements"
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={() => {
            table.clearFilters();
            table.setSearch('');
          }}
        />
      </Card>
    </>
  );
}

/** SniffBank: the customers' wallets - who holds what, and every movement. */
export default function SniffBankPage() {
  const [search, setSearch] = useSearchParams();
  const view = search.get('view') === 'movements' ? 'movements' : 'wallets';
  useEffect(() => {
    document.title = 'SniffBank · SniffSpace Admin';
  }, []);
  return (
    <>
      <PageHead title="SniffBank" subtitle="Customers’ wallets: what each holds, every movement, and the credits and transfers the team records by hand." crumbs={[{ label: 'Finance' }, { label: 'SniffBank' }]} />
      <IdentityAccessBar />
      <div className={styles.tabs} role="radiogroup" aria-label="SniffBank view">
        {(['wallets', 'movements'] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={view === v}
            className={styles.tab}
            onClick={() => {
              const next = new URLSearchParams();
              if (v === 'movements') next.set('view', 'movements');
              setSearch(next);
            }}
          >
            {v === 'wallets' ? 'Wallets' : 'All movements'}
          </button>
        ))}
      </div>
      {view === 'wallets' ? <Wallets /> : <Movements />}
      <p className={styles.footnote}>Primary times are Sydney time. A wallet’s balance is its newest movement’s balance, as in the app.</p>
    </>
  );
}
