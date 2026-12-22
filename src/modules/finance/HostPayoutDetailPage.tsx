import { PawLoader } from '@/components/common/PawLoader';
import { EmailLink, PhoneLink } from '@/components/common/Contact';
import { Timestamp } from '@/components/common/Timestamp';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, FileText, Landmark, RefreshCw } from 'lucide-react';
import { Button, Card, PageHead } from '@/components/ui';
import { IdentityAccessBar, useAccessCode, useIdentityAccess } from '@/modules/identity';
import { ErrorState } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { upperFirst, formatDateTime, formatDay, formatMoney, formatWallClock } from '@/lib/format';
import styles from '../bookings/Bookings.module.css';
import { SHOW_REMAKE_INVOICE, financeApi, financeKeys } from './api';
import { BankBox, MarkPaidDialog } from './PayoutDialogs';
import { BankUpdatedMark, MaskedBank } from './MaskedBank';
import pay from './HostPayoutDetail.module.css';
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

/** How many of a host's spaces are named before the rest is offered. */
const SPACES_SHOWN = 6;

/**
 * A host's spaces: the first few, and the rest on request, so a host with dozens does not push the page down.
 *
 * @param {object} props - The component's props.
 * @param {string} props.text - The spaces' names, separated by ", ".
 * @returns {JSX.Element} The names, with a button when there are more than fit.
 */
function SpaceNames({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const names = text.split(', ').filter(Boolean);
  if (names.length <= SPACES_SHOWN) return <>{text || '—'}</>;
  return (
    <>
      {(all ? names : names.slice(0, SPACES_SHOWN)).join(', ')}
      {all ? ' ' : '… '}
      <button type="button" className={pay.more} aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? 'Show fewer spaces' : `Show all ${names.length} spaces`}
      </button>
    </>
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
  const access = useIdentityAccess();
  const code = useAccessCode(access.onUnlocked);

  const one = useQuery({ queryKey: financeKeys.payout(hostId, month, year), queryFn: ({ signal }) => financeApi.payout(hostId, month, year, signal) });
  const remake = useMutation({ mutationFn: () => financeApi.remakeInvoice(hostId, month, year) });
  useEffect(() => {
    document.title = `${one.data ? `${one.data.host.name} · ${one.data.month.label}` : 'Host payout'} · SniffSpace Admin`;
  }, [one.data]);

  if (one.isPending) return <PawLoader label="Loading the host payout…" />;
  if (one.error) return <ErrorState error={one.error} onRetry={() => void one.refetch()} />;
  const d = one.data;
  const label = d.month.label;

  /* The code first, then the account: one press does both. */
  /* The real account follows the access code: once the window opens, the card below shows it by itself. */
  const showBank = () => code.ask(() => undefined);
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
  /* While "Real details are shown", the bank account is the real one too - a masked copy beside real names only confuses
     (owner, 22 Dec 2026). It needs the right to pay hosts, as the server's bank route does; each reading is logged there. */
  const realBank = access.revealed && can('finance.payout') && d.host.bank.on_file;
  /* What the month's rows come to: credits less debits. */
  const total = d.rows.reduce((sum, r) => sum + (r.type === 'debit' ? -r.amount_cents : r.amount_cents), 0);

  return (
    <>
      <PageHead
        title={`${d.host.name} · ${label}`}
        subtitle={open ? `${formatMoney(d.to_pay.to_pay_cents)} to pay for ${label}.` : d.paid.credit_rows + d.paid.debit_rows ? `${label} is paid.` : `Nothing for ${label}.`}
        crumbs={[
          { label: 'Finance' },
          fromCompleted
            ? { label: 'Host payments', to: `/finance/payouts/completed?month=${month}&year=${year}` }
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
      {open && !d.host.bank.on_file && d.to_pay.to_pay_cents ? (
        <p className={styles.notice} role="status">
          This host has no bank account on file, so the month cannot be marked as paid until a payout account is added.
        </p>
      ) : null}
      <div className={pay.layout}>
        <Card title={`${label} (${d.rows.length} row${d.rows.length === 1 ? '' : 's'})`} flush>
          {d.rows.length ? (
            <div className={pay.tableWrap}>
              <table className={pay.rows} aria-label={`${label} rows`}>
                <thead>
                  <tr>
                    <th scope="col">Booking</th>
                    <th scope="col">Entry</th>
                    <th scope="col">Visit</th>
                    <th scope="col">Written</th>
                    <th scope="col">Paid</th>
                    <th scope="col" className={pay.amount}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.id}>
                      <td className={pay.when}>{r.booking.id ? <Link to={`/bookings/${r.booking.id}`}>#{r.booking.code}</Link> : `#${r.booking.code}`}</td>
                      <td className={pay.entry}>{r.description}</td>
                      <td className={pay.when}>{formatDay(r.booking_date)}</td>
                      <td className={pay.when}>{formatDateTime(r.created_at)}</td>
                      <td className={pay.when}>{r.paid ? (r.paid_at ? formatWallClock(r.paid_at) : 'Paid') : 'Not paid yet'}</td>
                      <td className={`${pay.amount} ${r.type === 'debit' ? styles.debit : styles.credit}`}>
                        {r.type === 'debit' ? '−' : '+'}
                        {formatMoney(r.amount_cents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5}>Total</td>
                    <td className={pay.amount}>
                      {total < 0 ? '−' : ''}
                      {formatMoney(Math.abs(total))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <p className={pay.empty}>No rows for this month.</p>
          )}
        </Card>
        <div className={pay.aside}>
          <Card flush aria-label="Totals">
            <div className={pay.figures}>
              <div className={pay.figure}>
                <span>To pay</span>
                <strong>{formatMoney(d.to_pay.to_pay_cents)}</strong>
                <span>
                  {formatMoney(d.to_pay.credits_cents)} credits − {formatMoney(d.to_pay.debits_cents)} debits
                </span>
              </div>
              <div className={pay.figure}>
                <span>Paid</span>
                <strong>{formatMoney(d.paid.amount_cents)}</strong>
                <span>
                  {d.paid.credit_rows + d.paid.debit_rows} row{d.paid.credit_rows + d.paid.debit_rows === 1 ? '' : 's'} settled
                </span>
              </div>
            </div>
          </Card>
          <Card title="Bank account">
            <div className={pay.bankCard}>
              {realBank ? (
                <>
                  <BankUpdatedMark bank={d.host.bank} />
                  <BankBox hostId={hostId} />
                </>
              ) : (
                <MaskedBank bank={d.host.bank} when />
              )}
              <div className={pay.bankActions}>
                {!realBank && can('finance.payout') && d.host.bank.on_file ? (
                  <Button variant="secondary" icon={<Landmark size={16} aria-hidden="true" />} onClick={showBank} loading={code.asking}>
                    Show bank details
                  </Button>
                ) : null}
                {can('customers.view') && can('customers.bank') && can('customers.edit') ? <Link to={`/customers/${d.host.id}?tab=bank`}>Manage bank details</Link> : null}
              </div>
            </div>
          </Card>
          <Card title="Invoice">
            <dl className={styles.facts}>
              <Fact label="File">{d.invoice.name}</Fact>
              <Fact label="Generated">{d.invoice.exists ? (d.invoice.made_at ? <Timestamp value={d.invoice.made_at} /> : 'Yes') : '—'}</Fact>
            </dl>
            <div className={styles.cardActions}>
              {d.invoice.exists ? (
                <Button variant="secondary" icon={<FileText size={16} aria-hidden="true" />} onClick={() => void openInvoice(hostId, month, year)}>
                  View invoice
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
            <dl className={styles.factsGrid}>
              <Fact label="Name">
                <Link to={`/customers/${d.host.id}`}>{upperFirst(d.host.name)}</Link>
              </Fact>
              <Fact label="Account number">{d.host.account_no || '—'}</Fact>
              <Fact label="Email"><EmailLink value={d.host.email} /></Fact>
              <Fact label="Mobile"><PhoneLink value={d.host.mobile} /></Fact>
              <div className={`${styles.fact} ${pay.spaces}`}>
                <dt>Spaces</dt>
                <dd><SpaceNames text={d.host.spaces} /></dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
      {code.dialog}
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
