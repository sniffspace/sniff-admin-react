import { PawLoader } from '@/components/common/PawLoader';
import { formatLedgerDescription } from '@/lib/format';
import { Timestamp } from '@/components/common/Timestamp';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Plus } from 'lucide-react';
import type { ColumnDef } from '@/types';
import { Button, Card, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ServerTable } from '@/components/common/ServerTable';
import { ErrorState } from '@/components/common/States';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { formatMoney, formatNumber } from '@/lib/format';
import styles from '../bookings/Bookings.module.css';
import fin from './Finance.module.css';
import { financeApi, financeKeys } from './api';
import type { Movement } from './api';
import { AddCreditDialog, TransferOutDialog } from './WalletDialogs';

const TABLE = { sortable: ['id'] as const, defaultSort: 'id', defaultOrder: 'desc' as const, filterKeys: [] as const };

/** One customer's SniffBank: the balance, every movement, and the two hand-made entries. */
export default function GuestWalletPage() {
  const userId = Number(useParams().userId) || 0;
  const { can } = useAuth();
  const canAdjust = can('finance.adjust');
  const table = useServerTable(TABLE);
  const [dialog, setDialog] = useState<'credit' | 'transfer' | null>(null);
  const one = useQuery({ queryKey: financeKeys.wallet(userId, table.key), queryFn: ({ signal }) => financeApi.wallet(userId, table.queryParams, signal), placeholderData: keepPreviousData });
  useEffect(() => {
    document.title = `${one.data ? `${one.data.guest.name}’s SniffBank` : 'SniffBank'} · SniffSpace Admin`;
  }, [one.data]);

  if (one.isPending) return <PawLoader label="Loading the guest wallet…" />;
  if (one.error) return <ErrorState error={one.error} onRetry={() => void one.refetch()} />;
  const w = one.data;

  const columns: ColumnDef<Movement>[] = [
    { key: 'created_at', label: 'Date', sortKey: 'id', sortable: true, render: (r) => (r.created_at ? <Timestamp value={r.created_at} /> : '—') },
    {
      key: 'description',
      label: 'Details',
      wrap: true,
      render: (r) => (
        <span className={styles.statusCell}>
          <span>{formatLedgerDescription(r.description)}</span>
          {r.booking ? <span className={styles.whoSub}>{r.booking.id ? <Link to={`/bookings/${r.booking.id}`}>Booking #{r.booking.key}</Link> : `Booking #${r.booking.key}`}</span> : null}
          {r.receipt ? <span className={styles.whoSub}>Receipt {r.receipt}</span> : null}
        </span>
      ),
    },
    {
      key: 'amount_cents',
      label: 'Amount',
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

  return (
    <>
      <PageHead
        title={`${w.guest.name}’s SniffBank`}
        subtitle={[w.guest.email, w.guest.mobile].filter(Boolean).join(' · ') || `Customer ${w.guest.id}`}
        crumbs={[{ label: 'Finance' }, { label: 'SniffBank', to: '/finance/ledger' }, { label: w.guest.name }]}
        actions={
          canAdjust ? (
            <>
              <Button variant="secondary" icon={<Plus size={16} aria-hidden="true" />} onClick={() => setDialog('credit')}>
                Add a credit
              </Button>
              <Button variant="primary" icon={<ArrowUpRight size={16} aria-hidden="true" />} onClick={() => setDialog('transfer')} disabled={w.balance_cents <= 0}>
                Record money sent
              </Button>
            </>
          ) : undefined
        }
      />
      <IdentityAccessBar />
      {w.notice ? (
        <p className={styles.notice} role="status">
          {w.notice}
        </p>
      ) : null}
      <div className={fin.cards}>
        <div className={fin.cardStat}>
          <span>Balance</span>
          <strong className={`${fin.balance} ${w.balance_cents < 0 ? fin.balanceNegative : ''}`}>{formatMoney(w.balance_cents)}</strong>
          <span>{w.balance_cents < 0 ? 'Below zero: it cannot be spent.' : 'What they can spend on a booking.'}</span>
        </div>
        <div className={fin.cardStat}>
          <span>Movements</span>
          <strong>{formatNumber(w.movements)}</strong>
          <span>
            <Link to={`/customers/${w.guest.id}`}>Open the customer</Link>
          </span>
        </div>
      </div>
      <Card flush>
        <ServerTable<Movement>
          columns={columns}
          result={w}
          isLoading={false}
          isFetching={one.isFetching}
          error={null}
          sortBy={table.params.sort}
          sortOrder={table.params.order}
          onSort={table.sort}
          onPage={table.setPage}
          onPerPage={table.setPerPage}
          emptyTitle="No movements yet"
        />
      </Card>
      <p className={styles.footnote}>Primary times are Sydney time. Credits and transfers recorded here say who did it in the activity log.</p>
      {canAdjust ? (
        <>
          <AddCreditDialog wallet={w} open={dialog === 'credit'} onClose={() => setDialog(null)} />
          <TransferOutDialog wallet={w} open={dialog === 'transfer'} onClose={() => setDialog(null)} />
        </>
      ) : null}
    </>
  );
}
