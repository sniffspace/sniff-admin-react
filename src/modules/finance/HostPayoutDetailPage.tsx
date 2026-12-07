import { PawLoader } from '@/components/common/PawLoader';
import { EmailLink, PhoneLink } from '@/components/common/Contact';
import { Timestamp } from '@/components/common/Timestamp';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, FileText, Landmark, RefreshCw } from 'lucide-react';
import { Badge, Button, Card, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ErrorState } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { upperFirst, formatDateTime, formatDay, formatMoney, formatWallClock } from '@/lib/format';
import styles from '../bookings/Bookings.module.css';
import fin from './Finance.module.css';
import { SHOW_REMAKE_INVOICE, financeApi, financeKeys } from './api';
import type { BankAccount } from './api';
import { MarkPaidDialog } from './PayoutDialogs';
import type { PayoutTarget } from './PayoutDialogs';
import { openInvoice } from './openInvoice';
import { readMonth } from './month';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** One host's month: what is to pay, what was paid, the rows, the invoice and the bank account. */
export default function HostPayoutDetailPage() {
  const hostId = Number(useParams().hostId) || 0;
  const [search] = useSearchParams();
  /* Opened from Host completed payments: the way back, and the menu item that stays lit, are that list's. */
  const fromCompleted = useLocation().pathname.startsWith('/finance/payouts/completed/');
  const { month, year } = readMonth(search.get('month'), search.get('year'));
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [paying, setPaying] = useState<PayoutTarget | null>(null);
  const [bank, setBank] = useState<BankAccount[] | null>(null);
  const [bankBusy, setBankBusy] = useState(false);

  const one = useQuery({ queryKey: financeKeys.payout(hostId, month, year), queryFn: ({ signal }) => financeApi.payout(hostId, month, year, signal) });
  const remake = useMutation({ mutationFn: () => financeApi.remakeInvoice(hostId, month, year) });
  useEffect(() => {
    document.title = `${one.data ? `${one.data.host.name} · ${one.data.month.label}` : 'Host payout'} · SniffSpace Admin`;
  }, [one.data]);

  if (one.isPending) return <PawLoader label="Loading the host payout…" />;
  if (one.error) return <ErrorState error={one.error} onRetry={() => void one.refetch()} />;
  const d = one.data;
  const label = d.month.label;

  const showBank = async () => {
    setBankBusy(true);
    try {
      const r = await financeApi.bank(hostId);
      setBank(r.rows);
    } catch (error) {
      toast.error('The bank account could not be shown', messageOf(error));
    }
    setBankBusy(false);
  };
  const remakeInvoice = async () => {
    try {
      const made = await remake.mutateAsync();
      toast.success('Invoice generated', `${made.name} is ready.`);
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    } catch (error) {
      toast.error('The invoice was not generated', messageOf(error));
    }
  };
  const target: PayoutTarget = {
    hostId: d.host.id,
    name: d.host.name,
    month,
    year,
    label,
    amountCents: d.to_pay.to_pay_cents,
    creditsCents: d.to_pay.credits_cents,
    debitsCents: d.to_pay.debits_cents,
    fingerprint: d.to_pay.fingerprint,
    bankChangedAt: d.host.bank.changed_at,
  };
  const open = d.to_pay.credit_rows + d.to_pay.debit_rows;

  return (
    <>
      <PageHead
        title={`${d.host.name} · ${label}`}
        subtitle={open ? `${formatMoney(d.to_pay.to_pay_cents)} to pay for ${label}.` : d.paid.credit_rows + d.paid.debit_rows ? `${label} is paid.` : `Nothing for ${label}.`}
        crumbs={[
          { label: 'Finance' },
          fromCompleted
            ? { label: 'Host completed payments', to: `/finance/payouts/completed?month=${month}&year=${year}` }
            : { label: 'Host payouts', to: `/finance/payouts?month=${month}&year=${year}` },
          { label: d.host.name },
        ]}
        actions={
          can('finance.payout') && d.to_pay.can_pay ? (
            <Button variant="primary" icon={<CircleCheck size={16} aria-hidden="true" />} onClick={() => setPaying(target)}>
              {d.to_pay.to_pay_cents ? 'Mark as paid' : 'Settle the month'}
            </Button>
          ) : undefined
        }
      />
      <IdentityAccessBar />
      {d.notice ? (
        <p className={styles.notice} role="status">
          {d.notice}
        </p>
      ) : null}
      <div className={fin.cards}>
        <div className={fin.cardStat}>
          <span>To pay</span>
          <strong>{formatMoney(d.to_pay.to_pay_cents)}</strong>
          <span>
            {formatMoney(d.to_pay.credits_cents)} credits − {formatMoney(d.to_pay.debits_cents)} debits
          </span>
        </div>
        <div className={fin.cardStat}>
          <span>Paid</span>
          <strong>{formatMoney(d.paid.amount_cents)}</strong>
          <span>
            {d.paid.credit_rows + d.paid.debit_rows} row{d.paid.credit_rows + d.paid.debit_rows === 1 ? '' : 's'} settled
          </span>
        </div>
      </div>
      {open && !d.host.bank.on_file && d.to_pay.to_pay_cents ? (
        <p className={styles.notice} role="status">
          This host has no bank account on file, so the month cannot be marked as paid until a payout account is added.
        </p>
      ) : null}
      <div className={styles.layout}>
        <div className={styles.stack}>
          <Card title={`${label} (${d.rows.length} row${d.rows.length === 1 ? '' : 's'})`}>
            {d.rows.length ? (
              <ul className={styles.ledger}>
                {d.rows.map((r) => (
                  <li key={r.id}>
                    <span>
                      <span>{r.description}</span>
                      <span className={styles.whoSub}>
                        {r.booking.id ? <Link to={`/bookings/${r.booking.id}`}>#{r.booking.code}</Link> : `#${r.booking.code}`} · visit {formatDay(r.booking_date)} · written {formatDateTime(r.created_at)}
                      </span>
                      <span className={styles.whoSub}>{r.paid ? `Paid ${r.paid_at ? formatWallClock(r.paid_at) : ''}` : 'Not paid yet'}</span>
                    </span>
                    <span className={r.type === 'debit' ? styles.debit : styles.credit}>
                      {r.type === 'debit' ? '−' : '+'}
                      {formatMoney(r.amount_cents)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={fin.muted}>No rows for this month.</p>
            )}
          </Card>
        </div>
        <div className={styles.stack}>
          <Card title="Invoice">
            <dl className={styles.facts}>
              <Fact label="File">{d.invoice.name}</Fact>
              <Fact label="Generated">{d.invoice.exists ? (d.invoice.made_at ? <Timestamp value={d.invoice.made_at} /> : 'Yes') : '—'}</Fact>
            </dl>
            <div className={styles.cardActions}>
              {d.invoice.exists ? (
                <Button variant="secondary" icon={<FileText size={16} aria-hidden="true" />} onClick={() => void openInvoice(hostId, month, year)}>
                  View the invoice
                </Button>
              ) : null}
              {SHOW_REMAKE_INVOICE && can('finance.invoice') && d.paid.credit_rows + d.paid.debit_rows ? (
                <Button variant="secondary" icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => void remakeInvoice()} loading={remake.isPending}>
                  Make it again
                </Button>
              ) : null}
            </div>
          </Card>
          <Card title="Host">
            <dl className={styles.facts}>
              <Fact label="Name">
                <Link to={`/customers/${d.host.id}`}>{upperFirst(d.host.name)}</Link>
              </Fact>
              <Fact label="Account number">{d.host.account_no || '—'}</Fact>
              <Fact label="Email"><EmailLink value={d.host.email} /></Fact>
              <Fact label="Mobile"><PhoneLink value={d.host.mobile} /></Fact>
              <Fact label="Spaces">{d.host.spaces || '—'}</Fact>
              <Fact label="Bank account">
                {d.host.bank.on_file ? (
                  <Badge tone={d.host.bank.changed_recently ? 'warning' : 'success'} dot>
                    {d.host.bank.changed_recently ? `Changed ${d.host.bank.changed_at ? formatWallClock(d.host.bank.changed_at) : 'recently'}` : 'On file'}
                  </Badge>
                ) : (
                  <Badge tone="danger" dot>
                    Missing
                  </Badge>
                )}
              </Fact>
            </dl>
            {can('customers.view') && can('customers.bank') && can('customers.edit') ?
              <Link to={`/customers/${d.host.id}?tab=bank`}>Manage bank details</Link> : null}
            {bank ? (
              <ul className={fin.banks}>
                {bank.map((a) => (
                  <li key={a.id} className={fin.bank}>
                    <span className={fin.bankHead}>{a.is_default ? 'Default account' : 'Other account'}</span>
                    {a.state === 'ok' ? (
                      <dl className={fin.bankFacts}>
                        <div>
                          <dt>Account name</dt>
                          <dd>{a.account_holder_name || '—'}</dd>
                        </div>
                        <div>
                          <dt>Bank</dt>
                          <dd>{a.bank_name || '—'}</dd>
                        </div>
                        <div>
                          <dt>BSB</dt>
                          <dd className={fin.mono}>{a.bsb_code || '—'}</dd>
                        </div>
                        <div>
                          <dt>Account number</dt>
                          <dd className={fin.mono}>{a.account_number || '—'}</dd>
                        </div>
                      </dl>
                    ) : (
                      <span className={styles.whoSub}>The details could not be read.</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : can('finance.payout') && d.host.bank.on_file ? (
              <div className={styles.cardActions}>
                <Button variant="secondary" icon={<Landmark size={16} aria-hidden="true" />} onClick={() => void showBank()} loading={bankBusy}>
                  Show bank details
                </Button>
              </div>
            ) : null}
          </Card>
        </div>
      </div>
      {can('finance.payout') ? (
        <MarkPaidDialog
          target={paying}
          onClose={() => {
            setPaying(null);
            void queryClient.invalidateQueries({ queryKey: financeKeys.all });
          }}
        />
      ) : null}
    </>
  );
}
