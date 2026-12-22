import { EmailLink, PhoneLink } from '@/components/common/Contact';
import { Timestamp } from '@/components/common/Timestamp';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CalendarClock, MapPin, PawPrint, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import type { Flag } from '@/types';
import { Badge, Button, Card, LinkButton, PageHead, StatCard } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { IdentityAccessBar } from '@/modules/identity';
import { customerKeys, customersApi, customerStatus, unreadableText } from './api';
import type { CustomerDetail, FlagColumn } from './api';
import { DeleteCustomerDialog } from './DeleteCustomerDialog';
import { CustomerSessions } from './CustomerSessions';
import { CustomerBank } from './CustomerBank';
import styles from './Customers.module.css';

/* Shown in this order; verification is the customer's own (as in the app) and read-only here. */
const VERIFY_ORDER: FlagColumn[] = ['emailverification', 'mobileverification', 'idverification', 'isgreenidverified'];
const TABS = [
  { key: 'overview', label: 'Overview', permission: null },
  /* Owner, 30 Nov 2026: the "Messages sent" tab is no longer shown on a customer. */
  { key: 'sessions', label: 'Sessions', permission: 'customers.sessions' },
  { key: 'bank', label: 'Bank details', permission: 'customers.bank' },
] as const;
type Tab = (typeof TABS)[number]['key'];
const TAB_KEYS: readonly string[] = TABS.map((t) => t.key);

const valueOf = (c: CustomerDetail, column: FlagColumn): Flag => (column === 'active' ? c.active : c.flags[column]);

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{value === '' || value === null || value === undefined ? <span className="text-muted">—</span> : value}</dd>
    </div>
  );
}

/**
 * A wallet balance with its sign: money SniffSpace owes the person is plain, money the person owes is shown with a
 * minus sign and marked as owed.
 *
 * @param props - The balance in cents.
 * @returns The amount.
 */
function WalletAmount({ cents }: { cents: number }) {
  return <span className={cents < 0 ? styles.walletOwed : undefined}>{(cents < 0 ? '−' : '') + formatMoney(Math.abs(cents))}</span>;
}

export default function CustomerDetailPage() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  const valid = Number.isInteger(id) && id > 0;
  const [searchParams, setSearchParams] = useSearchParams();
  const { can } = useAuth();
  const canEdit = can('customers.edit');
  const canDelete = can('customers.delete');
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Flag | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);

  const record = useQuery({ queryKey: customerKeys.one(id), queryFn: ({ signal }) => customersApi.one(id, signal), enabled: valid });

  /* Bank details are for hosts: only "Host" or "Both" accounts show that tab. */
  const isHost = record.data?.customer.account_type === 'space' || record.data?.customer.account_type === 'both';
  const allowedTabs = TABS.filter((t) => (!t.permission || can(t.permission)) && (t.key !== 'bank' || isHost));
  const askedTab = searchParams.get('tab') ?? 'overview';
  const tab: Tab = TAB_KEYS.includes(askedTab) && allowedTabs.some((t) => t.key === askedTab) ? (askedTab as Tab) : 'overview';

  const c = record.data?.customer;
  const name = c ? [c.firstname, c.lastname].filter(Boolean).join(' ') || `Customer ${c.id}` : 'Customer';
  useEffect(() => {
    document.title = `${name} · Users · SniffSpace Admin`;
  }, [name]);

  const done = () => {
    void queryClient.invalidateQueries({ queryKey: customerKeys.all });
  };
  const save = useMutation({ mutationFn: (next: Flag) => customersApi.setActive(id, next), onSuccess: done });
  const restore = useMutation({ mutationFn: () => customersApi.restore(id), onSuccess: done });

  if (!valid) return <ErrorState error={new Error('That customer does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!record.data || !c) return <PawLoader label="Loading the customer…" />;

  const { counts, flag_meta: meta, notice, wallets } = record.data;
  const locked = !canEdit || c.deleted;
  const real = (value: string | null) => (value === null ? <span className="text-muted">{unreadableText(c.identity)}</span> : value);

  const confirmSwitch = async () => {
    if (!pending) return;
    try {
      await save.mutateAsync(pending);
      toast.success(pending === '1' ? `${name} is active again.` : `${name} has been deactivated.`);
    } catch (error) {
      toast.error('The change was not saved', messageOf(error));
    }
    setPending(null);
  };
  const setTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'overview') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  return (
    <>
      <PageHead
        title={name}
        crumbs={[{ label: 'Operations' }, { label: 'Users', to: '/customers' }, { label: name }]}
        subtitle={`Customer ${c.id} · ${c.account_label} · signs in with ${c.sign_in}`}
        aside={
          <span className={styles.headBadges}>
            <Badge tone={customerStatus(c).tone} dot>{customerStatus(c).label}</Badge>
            {c.verified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Not fully verified</Badge>}
            {c.user_type === 'business' ? <Badge tone="info">Business</Badge> : null}
          </span>
        }
        actions={
          <>
            {canEdit && !c.deleted ? (
              <LinkButton to={`/customers/${c.id}/edit`} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>
                Edit
              </LinkButton>
            ) : null}
            {canDelete && c.deleted ? (
              <Button variant="secondary" icon={<RotateCcw size={16} aria-hidden="true" />} onClick={() => setRestoreOpen(true)}>
                Restore
              </Button>
            ) : null}
            {canDelete ? (
              <Button variant="dangerQuiet" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setDeleteOpen(true)}>
                {c.deleted ? 'Remove now' : 'Delete'}
              </Button>
            ) : null}
          </>
        }
      />

      {c.deleted ? (
        <p className={styles.deletedBanner} role="status">
          This account is deleted{c.deletion_permanent_at ? ` and is due to be removed for good on ${formatDateTime(c.deletion_permanent_at)}` : ''}. The person cannot
          sign in. {canDelete ? 'Use Restore to bring it back before then.' : ''}
        </p>
      ) : null}
      {notice ? (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      ) : null}

      <IdentityAccessBar />

      <div className={styles.tabs} role="tablist" aria-label="Customer sections">
        {allowedTabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'sessions' ? (
        <Card>
          <CustomerSessions customerId={c.id} name={name} />
        </Card>
      ) : tab === 'bank' ? (
        <Card>
          <CustomerBank customerId={c.id} />
        </Card>
      ) : (
        <div className={styles.layout}>
          <div className={styles.stack}>
            <Card
              title="Profile"
              description={
                c.identity === 'masked'
                  ? 'Email, mobile, surname and gender are masked until you enter your access code.'
                  : 'Email, mobile, surname and gender come from the sign-in service (real values).'
              }
            >
              <dl className={styles.facts}>
                <Fact label="First name" value={c.firstname} />
                <Fact label="Surname" value={real(c.lastname)} />
                <Fact label="Email" value={c.email === null ? real(c.email) : <EmailLink value={c.email} />} />
                <Fact label="Mobile" value={c.mobile === null ? real(c.mobile) : <PhoneLink value={c.mobile} />} />
                <Fact label="Gender" value={c.gender === null ? real(null) : c.gender} />
                <Fact label="Suburb" value={c.suburb} />
                <Fact label="State" value={c.state} />
                <Fact label="Postcode" value={c.postcode} />
                {c.user_type === 'business' ? (
                  <>
                    <Fact label="Business name" value={c.business_name} />
                    <Fact label="ABN" value={c.abn} />
                  </>
                ) : null}
                <Fact label="Joined" value={<Timestamp value={c.created_date} wall />} />
                <Fact label="Last sign-in" value={c.last_login_time ? <Timestamp value={c.last_login_time} wall /> : 'Never'} />
                <Fact label="Profile completed" value={c.profile_completed ? (c.profile_completed_at ? <Timestamp value={c.profile_completed_at} wall /> : 'Yes') : 'No'} />
                <Fact
                  label="Newsletter"
                  value={
                    <>
                      {c.newsletter ? 'Subscribed' : 'Not subscribed'}
                      <small className={styles.factNote}>Changed by the customer in the app</small>
                    </>
                  }
                />
                <Fact label="Email code at sign-in" value={c.is_2fa_enable === '1' ? 'On' : 'Off'} />
              </dl>
            </Card>

            <Card title="Activity">
              <div className={styles.counts}>
                <StatCard label="Dogs" value={formatNumber(counts.dogs.total)} note={`${formatNumber(counts.dogs.active)} active`} icon={<PawPrint size={18} />} tone="brand" />
                <StatCard label="Spaces" value={formatNumber(counts.spaces.total)} note={`${formatNumber(counts.spaces.live)} live`} icon={<MapPin size={18} />} tone="brand" />
                <StatCard label="Visits completed" value={formatNumber(counts.bookings_as_guest.completed)} icon={<CalendarCheck size={18} />} tone="success" />
                <StatCard label="Visits upcoming" value={formatNumber(counts.bookings_as_guest.upcoming)} icon={<CalendarClock size={18} />} tone="info" />
                <StatCard label="Hosted, completed" value={formatNumber(counts.bookings_as_host.completed)} icon={<CalendarCheck size={18} />} tone="success" />
                <StatCard label="Hosted, upcoming" value={formatNumber(counts.bookings_as_host.upcoming)} icon={<CalendarClock size={18} />} tone="info" />
              </div>
            </Card>
          </div>

          <div className={styles.stack}>
          {wallets ? (
            <Card title="Wallets" aria-label="Wallets" description="The balance now, as the old admin showed it. A minus sign means the person owes SniffSpace.">
              <dl className={styles.wallets}>
                {wallets.guest_cents !== null ? (
                  <div>
                    <dt>Guest wallet</dt>
                    <dd><WalletAmount cents={wallets.guest_cents} /></dd>
                  </div>
                ) : null}
                {wallets.host_cents !== null ? (
                  <div>
                    <dt>Host wallet</dt>
                    <dd><WalletAmount cents={wallets.host_cents} /></dd>
                  </div>
                ) : null}
              </dl>
              {(wallets.guest_cents ?? 0) < 0 || (wallets.host_cents ?? 0) < 0 ? <p className={styles.verifyNote}>Owed to SniffSpace: the amount shown with a minus sign.</p> : null}
            </Card>
          ) : null}
          <Card title="Status and verification" description={c.deleted ? 'A deleted account cannot be changed.' : canEdit ? 'Switching the account asks first and is recorded.' : 'Your role can view this only.'}>
            <ul className={styles.switches}>
              <li className={styles.switchRow}>
                <span className={styles.switchLabel}>
                  <span id="sw-active">{meta.active.label}</span>
                  <span>{c.active === '1' ? meta.active.on : meta.active.off}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={c.active === '1'}
                  aria-labelledby="sw-active"
                  className={styles.toggle}
                  disabled={locked || save.isPending}
                  onClick={() => setPending(c.active === '1' ? '0' : '1')}
                />
              </li>
              {VERIFY_ORDER.map((column) => {
                const m = meta[column];
                const on = valueOf(c, column) === '1';
                return (
                  <li key={column} className={styles.switchRow}>
                    <span className={styles.switchLabel}>
                      <span>{m.label}</span>
                    </span>
                    {on ? <Badge tone="success">{m.on}</Badge> : <Badge tone="warning">{m.off}</Badge>}
                  </li>
                );
              })}
            </ul>
            <p className={styles.verifyNote}>
              Verification is done by the customer in the app, as in the new system: email when they sign up, mobile, ID and address when they save their personal
              details. “Verified” means all four.
            </p>
          </Card>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        tone={pending === '0' ? 'danger' : 'default'}
        title={pending === '0' ? 'Deactivate this customer?' : 'Activate this customer?'}
        message={
          pending === '0'
            ? `${name} is signed out of the app and cannot sign in until reactivated. Their bookings are not changed. Nothing is sent to them.`
            : `${name} will be able to sign in to the app again. Nothing is sent to them.`
        }
        confirmLabel={pending === '0' ? 'Deactivate' : 'Activate'}
        busy={save.isPending}
        onCancel={() => setPending(null)}
        onConfirm={confirmSwitch}
      />
      <ConfirmDialog
        open={restoreOpen}
        title="Restore this account?"
        message={`${name} will be able to sign in to the app again, with their dogs, spaces and bookings as they were. Nothing is sent to them.`}
        confirmLabel="Restore"
        busy={restore.isPending}
        onCancel={() => setRestoreOpen(false)}
        onConfirm={async () => {
          try {
            await restore.mutateAsync();
            toast.success(`${name} is restored.`);
          } catch (error) {
            toast.error('Not restored', messageOf(error));
          }
          setRestoreOpen(false);
        }}
      />
      <DeleteCustomerDialog open={deleteOpen} customerId={c.id} name={name} onClose={() => setDeleteOpen(false)} />
    </>
  );
}
