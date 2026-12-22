import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Button, PageHead } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { EmptyState, ErrorState } from '@/components/common/States';
import placeholders from '@/components/common/States.module.css';
import { ScrollArea } from '@/components/common/ScrollArea';
import { formatMoney, formatNumber, SITE_ZONE } from '@/lib/format';
import { financeApi, financeKeys, MONTH_NAMES } from './api';
import type { BankJob, BankLedger, BankPeriod, BankSyncResult, FilteredPeriod } from './api';
import { ProviderBookings } from './ProviderBookings';
import styles from './SSBankPage.module.css';

/**
 * Reserves the responsive layout while the first ledger request is in progress.
 *
 * @param props - Whether the authorised toolbar will include the Sync button.
 * @returns Decorative placeholders and a single loading announcement.
 */
function BankSkeleton({ canSync }: { canSync: boolean }) {
  const count = Number(new Intl.DateTimeFormat('en-AU', { month: 'numeric', timeZone: SITE_ZONE }).format(new Date()));
  const cell = placeholders.skeletonCell;
  return (
    <div role="status" data-skeleton="ss-bank" className={styles.loading}>
      <span className="visually-hidden">Loading SS Bank</span>
      <div className={styles.hero} aria-hidden="true">
        <div className={styles.stack}>
          <span className={cell} /><span className={`${cell} ${styles.amount}`} /><span className={cell} />
          <div className={styles.pills}>{[1, 2, 3].map(i => <span key={i} className={cell} />)}</div>
        </div>
        <div>
          <span className={cell} />
          <div className={styles.formula}><div /><span /><div /><span /><div /></div>
        </div>
      </div>
      <div className={styles.sync} aria-hidden="true">
        <div className={styles.stack}><span className={cell} /><span className={cell} />{canSync && <span className={cell} />}</div>
        {canSync && <span className={cell} />}
      </div>
      <div className={styles.monthly} aria-hidden="true">
        <span className={cell} />
        <div className={styles.months}>{Array.from({ length: count }, (_, i) => <span key={i} className={cell} />)}</div>
        <div className={styles.metrics}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} className={styles.stack} data-bank-skeleton="metric">
              <span className={cell} /><span className={`${cell} ${styles.amount}`} /><span className={cell} />
            </div>
          ))}
        </div>
        <div className={styles.details}>
          <div className={styles.card} data-bank-skeleton="table">
            <span className={cell} />
            {Array.from({ length: 12 }, (_, i) => <span key={i} className={cell} />)}
            <div className={styles.note} />
          </div>
          <div className={styles.side}>
            <div className={styles.card}>
              <span className={cell} />
              <span className={cell} data-bank-skeleton="chart" />
              <div className={styles.providers}><div /><div /></div>
            </div>
            <div className={`${styles.card} ${styles.stack}`}>{[1, 2, 3, 4].map(i => <span key={i} className={cell} />)}</div>
          </div>
        </div>
      </div>
      <div aria-hidden="true" className={styles.card} data-bank-skeleton="table">
        <span className={cell} />
        {Array.from({ length: count + 2 }, (_, i) => <span key={i} className={cell} />)}
      </div>
    </div>
  );
}

/**
 * Names a server-supplied month without converting its date to the browser's time zone.
 *
 * @param month - Month number, starting with January at one.
 * @returns The abbreviated month.
 */
function monthName(month: number) {
  return MONTH_NAMES[month - 1]?.slice(0, 3);
}

/**
 * Displays the direction of the amount while preserving the server's cents.
 *
 * @param amount - Signed cents.
 * @param direction - How the ledger line affects the display.
 * @returns The amount with the appropriate sign.
 */
function money(amount: number, direction: 'signed' | 'debit' | 'plain' = 'signed') {
  const sign = amount < 0 || (amount > 0 && direction === 'debit') ? '−' : amount > 0 && direction === 'signed' ? '+' : '';
  return sign + formatMoney(Math.abs(amount));
}

/**
 * Gives only non-zero money movements a directional colour.
 *
 * @param cents - Amount in cents, or null for an unverified settlement.
 * @param debit - Whether positive values represent money going out.
 * @returns The text colour class for this amount.
 */
function amountTone(cents: number | null, debit = false) {
  if (!cents) return styles.neutral;
  return debit || cents < 0 ? styles.negative : styles.positive;
}

/**
 * Explains each missing provider figure and distinguishes a verified zero from a missing payment.
 *
 * @param value - The recorded amount in cents, if known.
 * @param available - Whether the server can read the settlement columns.
 * @param provider - The gateway coverage, or undefined for combined totals.
 * @param fee - Whether this is a fee deducted by the gateway.
 * @returns The recorded amount, partial coverage or the required next step.
 */
function settlement(value: number | null, available: boolean, provider?: BankPeriod['stripe'], fee = false) {
  if (provider?.bookings === 0) return formatMoney(0);
  if (value != null) {
    const result = money(value, fee ? 'debit' : 'plain');
    return fee && provider && provider.synced > 0 && provider.synced < provider.bookings
      ? `${result} (${formatNumber(provider.synced)}/${formatNumber(provider.bookings)})` : result;
  }
  if (!available || provider?.fee_status === 'setup') return 'Setup required';
  if (provider?.fee_status === 'review') return 'Review needed';
  if (provider?.fee_status === 'retry') return 'Retry pending';
  if (provider?.fee_status === 'skipped') return 'No matching payment';
  return 'Awaiting sync';
}

/**
 * Uses the unresolved provider state for a missing combined figure.
 *
 * @param row - Coverage for this period.
 * @param value - Combined server total for the verified receipts.
 * @param available - Whether the settlement columns are available.
 * @returns The recorded amount or the most urgent action still required.
 */
function combined(row: BankPeriod | FilteredPeriod, value: number | null, available: boolean) {
  if (!row.gateway_bookings || value != null) {
    const amount = settlement(value ?? 0, available);
    return row.synced > 0 && row.synced < row.gateway_bookings ? `${amount} (partial)` : amount;
  }
  const gateways = [row.stripe, row.paypal].filter(item => item.bookings);
  const unresolved = ['setup', 'review', 'retry', 'pending', 'skipped']
    .map(status => gateways.find(item => item.fee_status === status)).find(Boolean);
  return settlement(null, available, unresolved);
}

/**
 * Describes the scope of the provider figures without treating a pending booking as zero.
 *
 * @param row - Month or year-to-date settlement counts from the server.
 * @returns A short coverage description.
 */
function coverage(row: BankPeriod | FilteredPeriod) {
  if (!row.gateway_bookings) return 'No gateway bookings';
  const counts = `${formatNumber(row.synced)} of ${formatNumber(row.gateway_bookings)} gateway bookings synced`;
  return row.synced > 0 && row.synced < row.gateway_bookings ? `${counts} · Partial figures` : counts;
}

const PROGRESS = ['ss-bank-progress'] as const;

/**
 * Reads the state of the existing worker without starting another job.
 *
 * @param state - Last state reported by the server.
 * @returns Whether a scheduled task or manual run still owns the queue.
 */
function running(state?: BankJob['state']) {
  return state === 'running' || state === 'stopping' || state === 'external';
}

/**
 * Describes confirmed progress only. Pending amounts remain unknown.
 *
 * @param counts - Server counts covering the entire run.
 * @returns A short, accessible progress announcement.
 */
function syncMessage(counts: BankSyncResult | BankJob) {
  const { examined, synced, retry, review, skipped, stale } = counts;
  const state = 'state' in counts ? counts.state : counts.has_more ? 'paused' : 'complete';
  if (state === 'external') return 'A sync is running on another worker.';
  if (state === 'idle') return '';
  const numbers = [examined, synced, retry, review, skipped, stale];
  if (numbers.some(n => !Number.isSafeInteger(n) || n < 0) || examined !== synced + retry + review + skipped + stale) {
    return 'Progress could not be verified. Refresh to check the latest figures.';
  }
  const title = { paused: 'Sync paused.', stopping: 'Stopping after this batch.', running: 'Sync in progress.',
    failed: 'Sync interrupted. Check the latest figures.', complete: 'Sync finished.' }[state];
  if (!examined && state === 'complete') return 'No bookings were ready to sync.';
  const extra = ['to retry', 'for review', 'skipped', 'changed'].flatMap((label, i) =>
    numbers[i + 2] ? [`${formatNumber(numbers[i + 2])} ${label}`] : []);
  const note = 'reason' in counts && counts.reason === 'provider' ? ' The provider could not confirm payments. Try again later.'
    : state === 'paused' ? ' Select Sync to resume.' : '';
  return `${title} ${[formatNumber(examined) + ' checked', formatNumber(synced) + ' synced', ...extra].join(' · ')}.${note}`;
}

/**
 * Starts a single server job. Navigation stops status polling only.
 *
 * @param props - Database capabilities and the last recorded period.
 * @returns Authorised controls and progress near the Sync button.
 */
function BankSync({ data }: { data: BankLedger }) {
  const { can } = useAuth();
  const canSync = can('finance.view') && can('finance.adjust');
  const client = useQueryClient();
  const lock = useRef(false);
  const previous = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [legacy, setLegacy] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const background = data.sync_available && data.sync_background === true;
  const progress = useQuery({
    queryKey: PROGRESS, meta: { silent: true }, queryFn: ({ signal }) => financeApi.bankSyncStatus(signal),
    enabled: background, initialData: data.sync_job ?? undefined, staleTime: data.sync_job ? 4000 : 0,
    retry: (attempt, cause) => attempt === 0 && (!(cause instanceof ApiError) || !cause.status || cause.status >= 500),
    retryDelay: 700,
    refetchOnReconnect: 'always',
    refetchInterval: query => query.state.error ? false : running(query.state.data?.state) ? 5000 : false,
  });
  const job = background ? progress.data : undefined;
  const checkFailed = background && progress.isError;
  const checkMessage = progress.error instanceof ApiError && progress.error.status === 403
    ? 'You need finance access to view sync progress.'
    : progress.error instanceof ApiError && progress.error.status === 404
      ? 'The sync service needs an update. Contact your administrator.'
      : 'Sync progress is temporarily unavailable. Check again to see the latest figures.';
  const active = running(job?.state);
  const canStop = canSync && job?.state === 'running' && job.job_id;
  const message = job ? syncMessage(job) : legacy;

  const refresh = useCallback(() => Promise.all(
    [financeKeys.ssBank, ['provider-bookings'], ['dashboard'], ['dashboard-income']]
      .map(queryKey => client.invalidateQueries({ queryKey })),
  ), [client]);

  useEffect(() => {
    if (previous.current && !active && job) {
      void refresh();
      if (job.state === 'complete') toast.success('SS Bank sync finished', syncMessage(job));
    }
    previous.current = active;
  }, [job, active, refresh]);

  /**
   * Sends one explicit action and prevents overlapping clicks and older polls.
   *
   * @param stopId - Active job to stop, or undefined to start a job.
   * @returns A promise that settles after the server acknowledges the action.
   */
  async function submit(stopId?: string) {
    if (lock.current || !canSync || !data.sync_available || (background && !stopId && (checkFailed || !job || active))) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setLegacy('');
    try {
      if (background) {
        await client.cancelQueries({ queryKey: PROGRESS });
        const next = stopId ? await financeApi.stopBankSync(stopId) : await financeApi.startBankSync();
        client.setQueryData(PROGRESS, next);
        if (!active && !running(next.state)) await refresh();
      } else {
        // A rolling deployment may still have the original single-batch endpoint.
        const result = await financeApi.syncBank();
        const detail = syncMessage(result);
        if (detail.startsWith('Progress could')) setError(detail);
        else setLegacy(detail);
      }
    } catch (cause) {
      const detail = messageOf(cause);
      setError(detail);
      toast.error('SS Bank sync interrupted', detail);
      if (background) {
        const current = await progress.refetch();
        if (current.isSuccess && running(current.data.state)) setError('');
      }
    } finally {
      if (!background) await refresh();
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={styles.sync} aria-label="Payment provider sync">
      <div>
        <h2>Stripe and PayPal settlements</h2>
        {!data.sync_available && <p>Ask an administrator to apply the SS Bank database update, then run Sync to load payment fees.</p>}
        {data.sync_available && data.ytd.synced < data.ytd.gateway_bookings &&
          <p>Completed this year · {coverage(data.ytd)}{!canSync && '. Ask an authorised administrator to sync the remaining payments.'}</p>}
        {canSync && background && <p>Sync checks all dates in the background. You can leave this page.</p>}
        {busy && !background && <p role="status">Syncing up to {formatNumber(data.sync_limit)} bookings…</p>}
        {error || checkFailed ? <p role="alert">{error || checkMessage}</p>
          : !busy && message && <p role={job?.state === 'failed' ? 'alert' : 'status'}>{message}</p>}
      </div>
      {(canSync || checkFailed) && <div className={styles.syncActions}>
        {checkFailed ? <Button variant="secondary" loading={progress.isFetching} onClick={() => { setError(''); void progress.refetch(); }}>Check progress</Button>
          : <Button variant="primary" disabled={!data.sync_available || active || (background && progress.isPending)}
              loading={busy || active} icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => void submit()}>Sync</Button>}
        {active && !checkFailed && <Button variant="secondary" loading={refreshing} disabled={busy}
          onClick={() => { setRefreshing(true); void refresh().finally(() => setRefreshing(false)); }}>Refresh figures</Button>}
        {canStop && !checkFailed && <Button variant="secondary" disabled={busy} onClick={() => void submit(canStop)}>Stop after this batch</Button>}
      </div>}
    </section>
  );
}

/**
 * Keeps the running balance and year-to-date totals independent of the selected month.
 *
 * @param props - Server totals to date.
 * @returns The platform balance and calculation guide.
 */
function BankBalance({ ytd }: { ytd: BankPeriod }) {
  return (
    <section className={styles.hero} aria-label="Running balance">
      <div>
        <h2>Running balance</h2>
        <div className={styles.balance}>{money(ytd.balance_cents, 'plain')}</div>
        <div className={styles.sub}>All-time cumulative · recorded entries</div>
        <div className={styles.pills}>
          <span><small>Credits YTD</small>{money(ytd.credits_cents)}</span>
          <span><small>Debits YTD</small>{money(ytd.debits_cents, 'debit')}</span>
          <span><small>Net YTD</small>{money(ytd.net_cents)}</span>
        </div>
      </div>
      <div>
        <h2>What moves the bank each month</h2>
        <div className={styles.formula}>
          <div><small>{ytd.standard_rates ? 'SS 20% fee' : 'SS fee'}</small>per booking</div>
          <span>+</span>
          <div><small>Guest processing fee</small>{ytd.standard_rates ? '$1 per booking' : 'as recorded'}</div>
          <span>−</span>
          <div><small>Refunds / admin credits</small>as issued</div>
        </div>
      </div>
    </section>
  );
}

/**
 * Shows the selected month's four movements with their original signs.
 *
 * @param props - The selected month from the server.
 * @returns Fee, processing, debit and movement cards.
 */
function Highlights({ row }: { row: BankPeriod }) {
  const count = `${formatNumber(row.bookings)} ${row.bookings === 1 ? 'booking' : 'bookings'}`;
  const cards = [
    [row.standard_rates ? 'SS 20% fees in' : 'SS fees in', money(row.commission_cents), count],
    ['Guest processing fees in', money(row.processing_cents), row.standard_rates ? `$1 × ${count}` : count],
    ['Debits out', money(row.debits_cents, 'debit'), 'Refunds + admin credits'],
    ['Net movement', money(row.net_cents), row.net_cents < 0 ? 'Deducted from bank balance' : row.net_cents ? 'Added to bank balance' : 'No change'],
  ] as const;
  return (
    <div className={styles.metrics}>
      {cards.map(([label, value, note]) => (
        <div key={label} data-negative={label === 'Net movement' && row.net_cents < 0}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>
      ))}
    </div>
  );
}

/* One wording for every line that leaves the bank balance alone. The column used to say "Info only"
   on three rows, an em dash on two more and $0.00 on the rest, so the same fact was written three
   ways and nobody could tell them apart (owner, 21 Dec 2026). */
const NO_BANK_CHANGE = 'No change';

/**
 * Presents the recorded booking method for each line and distinguishes missing fees.
 *
 * @param props - The selected month and its heading.
 * @returns The monthly reconciliation and its accounting basis.
 */
function MonthlySummary({ row, name, available }: { row: BankPeriod | FilteredPeriod; name: string; available: boolean }) {
  const channels = row.other.bookings ? (['stripe', 'paypal', 'other'] as const) : (['stripe', 'paypal'] as const);
  const lines = [
    ['Gross sales', 'gross_cents', 'plain'],
    [row.standard_rates ? 'Host payouts (80%)' : 'Host payouts', 'host_cents', 'debit'],
    [row.standard_rates ? 'SniffSpace fee (20%)' : 'SniffSpace fee', 'commission_cents', 'plain'],
    [row.standard_rates ? 'Guest processing fee ($1/booking)' : 'Guest processing fee', 'processing_cents', 'plain'],
  ] as const;
  return (
    <section className={styles.card}>
      <h3 id="ss-bank-month" aria-live="polite">
        {name} · {'completed' in row ? 'selected payments' : row.month === 0 ? 'custom summary' : 'monthly summary'}
        <small>{'completed' in row ? `${formatNumber(row.completed)} of ${formatNumber(row.bookings)} completed`
          : `${formatNumber(row.bookings)} ${row.bookings === 1 ? 'booking' : 'bookings'} completed`}</small>
      </h3>
      <ScrollArea label="Monthly ledger figures" tabIndex={0}>
        <table aria-labelledby="ss-bank-month">
          <thead>
            <tr>
              <th scope="col">Line item</th><th scope="col">Stripe</th><th scope="col">PayPal</th>
              {row.other.bookings > 0 && <th scope="col">Other</th>}
              <th scope="col">Total</th>
              <th scope="col">Bank effect<span className="visually-hidden"> on the SniffSpace bank balance</span></th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Total payments received</th>
              <td>{settlement(row.stripe.paid_cents, available, row.stripe)}</td><td>{settlement(row.paypal.paid_cents, available, row.paypal)}</td>
              {row.other.bookings > 0 && <td>—</td>}
              <td className={styles.strong}>{combined(row, row.paid_cents, available)}</td><td className={styles.neutral}>{NO_BANK_CHANGE}</td>
            </tr>
            {lines.map(([label, field, sign]) => {
              const incoming = field === 'commission_cents' || field === 'processing_cents';
              const tone = incoming || field === 'host_cents' ? amountTone(row[field], !incoming) : styles.strong;
              return (
                <tr key={field}>
                  <th scope="row">{label}</th>
                  {channels.map(channel => <td key={channel}>{money(row[channel][field], sign)}</td>)}
                  <td className={tone}>{money(row[field], sign)}</td>
                  <td className={incoming ? tone : styles.neutral}>{incoming ? money(row[field]) : NO_BANK_CHANGE}</td>
                </tr>
              );
            })}
            {(['stripe', 'paypal'] as const).map(channel => {
              const fee = settlement(row[`${channel}_fees_cents`], available, row[channel], true);
              return (
                <tr key={channel}>
                  <th scope="row">{channel === 'stripe' ? 'Stripe' : 'PayPal'} fees</th>
                  {channels.map(key => <td key={key}>{key === channel ? fee : '—'}</td>)}
                  <td className={amountTone(row[`${channel}_fees_cents`], true)}>{fee}</td><td className={styles.neutral}>{NO_BANK_CHANGE}</td>
                </tr>
              );
            })}
            <tr data-highlight="net">
              <th scope="row">Net to SniffSpace</th>
              <td>{settlement(row.stripe.net_cents, available, row.stripe)}</td><td>{settlement(row.paypal.net_cents, available, row.paypal)}</td>
              {row.other.bookings > 0 && <td>—</td>}
              <td className={styles.strong}>{combined(row, row.provider_net_cents, available)}</td><td className={styles.neutral}>{NO_BANK_CHANGE}</td>
            </tr>
            {!('completed' in row) && ([['Refunds issued (SS credit)', row.refunds_cents], ['Admin credits issued', row.admin_credits_cents]] as const).map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {channels.map(channel => <td key={channel}>—</td>)}
                <td className={amountTone(value, true)}>{money(value, 'debit')}</td>
                <td className={amountTone(value, true)}>{money(value, 'debit')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {'completed' in row ? <tr className={amountTone(row.credits_cents)}>
              <th scope="row">Bank credits from completed visits</th><td colSpan={channels.length} />
              <td>{money(row.credits_cents)}</td><td>{money(row.credits_cents)}</td>
            </tr> : <tr className={amountTone(row.net_cents)}>
              <th scope="row">Net bank movement</th><td colSpan={channels.length} />
              <td>{money(row.net_cents)}</td><td>{money(row.net_cents)}</td>
            </tr>}
          </tfoot>
        </table>
      </ScrollArea>
      <div className={styles.note}>
        {'completed' in row ? <>
          <strong>Selected payments</strong> include receipts for all matching bookings. Only completed visits contribute to sales, host earnings and bank credits.
          Account-wide refunds and admin credits cannot be allocated to these payments. The running balance and year-to-date totals cover the whole account.
        </> : <>
          <strong>Bank effect</strong> is how much that line moves the SniffSpace bank balance. Only the SS fee,
          the guest processing fee, cancellation credits and admin credits move it, so every other line reads
          &ldquo;{NO_BANK_CHANGE}&rdquo;: guests&rsquo; payments are mostly the hosts&rsquo; money, and Stripe and PayPal take
          their fees before the money reaches SniffSpace. <strong>Bank movement</strong> = SS fees + guest processing fees
          − SniffSpace cancellation credits − admin credits. Gross sales exclude guest processing fees. Host payouts show
          earnings on completed bookings.
        </>} Only verified receipts contribute to payments received, provider fees and net receipts.
      </div>
    </section>
  );
}

type Gateway = 'stripe' | 'paypal';
const GATEWAYS = { stripe: 'Stripe', paypal: 'PayPal' } as const;

/**
 * Presents the verified payment share on a chart and equivalent keyboard controls.
 *
 * @param props - The current period and availability of settlement data.
 * @returns Provider details for the active slice, or an explicit empty state.
 */
function GatewaySplit({ row, available }: { row: BankPeriod | FilteredPeriod; available: boolean }) {
  const [active, setActive] = useState<Gateway | null>(null);
  const [pinned, setPinned] = useState<Gateway | null>(null);
  const selected = active ?? pinned;
  const share = row.stripe_share;
  const gateway = selected && row[selected];
  const chart = useRef<HTMLDivElement>(null);
  const percent = (key: Gateway) => {
    if (share == null) return '';
    const value = key === 'stripe' ? share : 100 - share;
    if (value > 0 && value < 0.1) return '<0.1%';
    if (value > 99.9 && value < 100) return '>99.9%';
    return value.toLocaleString('en-AU', { maximumFractionDigits: 1 }) + '%';
  };
  const dismiss = () => { setActive(null); setPinned(null); };
  const toggle = (key: Gateway) => { setActive(null); setPinned(pinned === key ? null : key); };
  useEffect(() => {
    if (!selected) return;
    const close = (event: PointerEvent) => { if (!chart.current?.contains(event.target as Node)) dismiss(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [selected]);
  return <div ref={chart}>
    {share == null ? <div className={styles.empty}>{row.gateway_bookings && !row.synced ? 'No synced payments' : 'No gateway payments'}</div> : (
      <div className={styles.plot} onMouseLeave={() => setActive(null)}>
        <svg className={styles.chart} viewBox="-2 -2 104 104" role="img"
          aria-label={`Stripe ${settlement(row.stripe.paid_cents, available, row.stripe)}, PayPal ${settlement(row.paypal.paid_cents, available, row.paypal)}`}>
          {(['paypal', 'stripe'] as const).map(key => {
            const size = key === 'stripe' ? share : 100 - share;
            return size > 0 && <circle key={key} cx="50" cy="50" r="42" fill="none" strokeWidth={selected === key ? 19 : 15}
              className={styles[key]} transform="rotate(-90 50 50)" pathLength="100" strokeDasharray={`${size} 100`}
              strokeDashoffset={key === 'stripe' ? 0 : -share} onMouseEnter={() => setActive(key)}
              onClick={() => toggle(key)} />;
          })}
        </svg>
        {selected && gateway ? <div className={styles.tip} role="tooltip" id="bank-gateway-tip">
          <strong>{GATEWAYS[selected]} · {percent(selected)}</strong>
          <span>Paid {settlement(gateway.paid_cents, available, gateway)}</span>
          <span>Fee {settlement(gateway.fee_cents, available, gateway, true)}</span>
          <b>Net {settlement(gateway.net_cents, available, gateway)}</b>
          <small>{formatNumber(gateway.synced)} of {formatNumber(gateway.bookings)} synced</small>
        </div> : <span className={styles.centre}>Verified paid<strong>{formatMoney(row.paid_cents)}</strong></span>}
      </div>
    )}
    <div className={styles.providers}>
      {(['stripe', 'paypal'] as const).map(key => (
        <button type="button" key={key} aria-pressed={pinned === key} aria-describedby={selected === key ? 'bank-gateway-tip' : undefined}
          disabled={share == null || !row[key].synced} data-active={selected === key}
          onMouseEnter={() => setActive(key)} onMouseLeave={() => setActive(null)}
          onFocus={() => setActive(key)} onBlur={dismiss} onClick={() => toggle(key)}>
          <small>{GATEWAYS[key]} {row[key].synced ? percent(key) : ''}</small>
          {row[key].bookings > 0 && !row[key].synced ? (
            <strong>{settlement(null, available, row[key])}</strong>
          ) : (
            <>
              <span>Paid <strong>{settlement(row[key].paid_cents, available, row[key])}</strong></span>
              <span>Fee <strong>{settlement(row[key].fee_cents, available, row[key], true)}</strong></span>
              <span>Net to SniffSpace <strong>{settlement(row[key].net_cents, available, row[key])}</strong></span>
            </>
          )}
          <small>{formatNumber(row[key].synced)} of {formatNumber(row[key].bookings)} synced</small>
        </button>
      ))}
    </div>
  </div>;
}

/**
 * Draws the recorded Stripe and PayPal share without loading another chart library.
 *
 * @param props - The selected period with the server-calculated share.
 * @returns The gateway chart, fee breakdown and debit detail.
 */
function Breakdown({ row, available }: { row: BankPeriod | FilteredPeriod; available: boolean }) {
  return (
    <div className={styles.side}>
      <section className={styles.card}>
        <h3>Payment gateway split</h3>
        <p className={styles.coverage}>{coverage(row)}</p>
        <GatewaySplit row={row} available={available} />
      </section>
      {!('completed' in row) && <section className={styles.card}>
        <h3>Debits detail</h3>
        <dl className={styles.debits}>
          <div><dt>Refunds (SS credit) · {formatNumber(row.refunds)}</dt><dd className={amountTone(row.refunds_cents, true)}>{money(row.refunds_cents, 'debit')}</dd></div>
          <div><dt>Admin credits · {formatNumber(row.admin_credits)}</dt><dd className={amountTone(row.admin_credits_cents, true)}>{money(row.admin_credits_cents, 'debit')}</dd></div>
          <div><dt>Total debits</dt><dd className={amountTone(row.debits_cents, true)}>{money(row.debits_cents, 'debit')}</dd></div>
        </dl>
      </section>}
    </div>
  );
}

/**
 * Displays a single server-calculated monthly or year-to-date row.
 *
 * @param props - Row and period label.
 * @returns The booking count, sales, fee and balance cells.
 */
function AnnualRow({ row, label, available }: { row: BankPeriod; label: string; available: boolean }) {
  return (
    <tr>
      <th scope="row">{label}</th><td>{formatNumber(row.bookings)}</td><td>{formatMoney(row.gross_cents)}</td>
      <td className={styles.neutral}>{money(row.host_cents, 'debit')}</td>
      <td className={amountTone(row.commission_cents)}>{money(row.commission_cents)}</td>
      <td className={amountTone(row.processing_cents)}>{money(row.processing_cents)}</td>
      <td>{combined(row, row.paid_cents, available)}</td>
      <td className={amountTone(row.stripe_fees_cents, true)}>{settlement(row.stripe_fees_cents, available, row.stripe, true)}</td>
      <td className={amountTone(row.paypal_fees_cents, true)}>{settlement(row.paypal_fees_cents, available, row.paypal, true)}</td>
      <td>{combined(row, row.provider_net_cents, available)}</td>
      <td className={amountTone(row.debits_cents, true)}>{money(row.debits_cents, 'debit')}</td>
      <td className={`${styles.strong} ${amountTone(row.net_cents)}`}>{money(row.net_cents)}</td>
      <td className={styles.strong}>{money(row.balance_cents, 'plain')}</td>
    </tr>
  );
}

/**
 * Keeps the YTD comparison visible when switching the monthly breakdown.
 *
 * @param props - All server-supplied calendar months and totals.
 * @returns Year-to-date ledger with a closing balance for every month.
 */
function AnnualSummary({ data }: { data: BankLedger }) {
  const headings = ['Month', 'Bookings', 'Gross', 'Host payout', 'SS fee', 'Guest proc. fees', 'Paid', 'Stripe fees', 'PayPal fees', 'Net to SniffSpace', 'Refunds / admin', 'Net movement', 'Closing balance'];
  return (
    <section className={styles.card}>
      <h2 id="ss-bank-year">Year-to-date summary · {data.year}<small>{data.months.length > 1 ? `Jan–${monthName(data.months.length)}` : 'Jan'}</small></h2>
      <ScrollArea label="Year-to-date figures" tabIndex={0}>
        <table className={styles.annual} aria-labelledby="ss-bank-year">
          <thead><tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
          <tbody>{data.months.map(row => <AnnualRow key={row.month} label={`${monthName(row.month)} ${data.year}`} row={row} available={data.sync_available} />)}</tbody>
          <tfoot><AnnualRow row={data.ytd} label="YTD total" available={data.sync_available} /></tfoot>
        </table>
      </ScrollArea>
    </section>
  );
}

/**
 * Keeps the account-wide ledger separate from a selected group of payment receipts.
 *
 * @param props - Either a complete month or the server's filtered payment breakdown.
 * @returns Metrics and fee lines for precisely the selected scope.
 */
function PeriodPanel({ row, name, available }: { row: BankPeriod | FilteredPeriod; name: string; available: boolean }) {
  return <>
    {'completed' in row ? <div className={styles.metrics}>
      <div><span>Amount paid</span><strong>{combined(row, row.paid_cents, available)}</strong><small>{formatNumber(row.bookings)} matching payments</small></div>
      <div><span>Provider fees</span><strong>{combined(row, row.fee_cents, available)}</strong><small>Stripe and PayPal</small></div>
      <div><span>Received by SniffSpace</span><strong>{combined(row, row.provider_net_cents, available)}</strong><small>After provider fees</small></div>
      <div><span>Bank credits</span><strong>{money(row.credits_cents)}</strong><small>{formatNumber(row.completed)} completed bookings</small></div>
    </div> : <Highlights row={row} />}
    <div className={styles.details}>
      <MonthlySummary row={row} name={name} available={available} />
      <Breakdown key={name} row={row} available={available} />
    </div>
  </>;
}

/**
 * Keeps payment search available when the full ledger exceeds its database deadline.
 *
 * @returns An explicit, separately bounded report without displaying stale balances.
 */
function PaymentSearchFallback() {
  const [open, setOpen] = useState(false);
  const now = new Intl.DateTimeFormat('en-AU', { month: 'numeric', year: 'numeric', timeZone: SITE_ZONE }).formatToParts();
  const year = Number(now.find(part => part.type === 'year')?.value);
  const month = Number(now.find(part => part.type === 'month')?.value);
  return open ? <ProviderBookings year={year} month={month}
    renderPeriod={(period, label) => period && <PeriodPanel row={period} name={label ?? 'Selected payments'} available />} />
    : <section className={styles.sync}>
        <div><h2>Booking payments</h2><p>Open this month’s payments or search for a booking without reloading the full ledger.</p></div>
        <Button variant="secondary" onClick={() => setOpen(true)}>Find booking payments</Button>
      </section>;
}

/**
 * Loads the SS Bank ledger once and switches between the supplied months locally.
 *
 * @returns The platform ledger or its loading, empty or error state.
 */
export default function SSBankPage() {
  const { can } = useAuth();
  const [overridden, setOverridden] = useState(false);
  const [selection, setSelection] = useState<{ key: string; version: number }>();
  const query = useQuery({ queryKey: financeKeys.ssBank, meta: { silent: true }, queryFn: ({ signal }) => financeApi.ssBank(signal), staleTime: 0, retry: false });
  const data = query.data;
  const row = data?.months.find(m => `${data.year}-${m.month}` === selection?.key) ?? data?.months.at(-1);
  const month = row && data ? `${monthName(row.month)} ${data.year}` : '';
  const showPayments = data?.sync_available && can('finance.view');
  useEffect(() => { document.title = 'SS Bank · SniffSpace Admin'; }, []);
  return (
    <>
    <PageHead title="SS Bank" subtitle="What SniffSpace earned, refunded and holds, month by month." crumbs={[{ label: 'Finance' }, { label: 'SS Bank' }]} />
    <div className={styles.bank}>
      {query.isPending ? (
        <BankSkeleton canSync={can('finance.view') && can('finance.adjust')} />
      ) : query.isError ? (
        <>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          {can('finance.view') && query.error instanceof ApiError && query.error.type === 'too_slow' && <PaymentSearchFallback />}
        </>
      ) : !data || !row ? (
        <EmptyState title="No ledger entries" />
      ) : (
        <>
          <BankBalance ytd={data.ytd} />
          <BankSync data={data} />
          <section className={styles.monthly}>
            <h2>Monthly ledger</h2>
            <div className={styles.months} role="group" aria-label="Ledger month">
              {data.months.map(m => (
                <button key={m.month} type="button" aria-pressed={!overridden && m.month === row.month} onClick={() => setSelection(prev => ({ key: `${data.year}-${m.month}`, version: (prev?.version ?? 0) + 1 }))}>
                  {monthName(m.month)} {data.year}
                </button>
              ))}
            </div>
            {showPayments && data.sync_background ? (
              <ProviderBookings month={row.month} year={data.year} selection={selection?.version}
                onOverride={setOverridden} beforePayments={<AnnualSummary data={data} />}
                renderPeriod={(period, label) => <PeriodPanel row={period ?? row} name={label ?? month} available={data.sync_available} />} />
            ) : <PeriodPanel row={row} name={month} available={data.sync_available} />}
          </section>
          {!(showPayments && data.sync_background) && <AnnualSummary data={data} />}
          {showPayments && !data.sync_background && <ProviderBookings month={row.month} year={data.year} />}
        </>
      )}
    </div>
    </>
  );
}
