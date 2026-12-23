import { SpaceTime } from '@/components/common/SpaceTime';
import { Timestamp } from '@/components/common/Timestamp';
import { formatLedgerDescription } from '@/lib/format';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, PageHead } from '@/components/ui';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { formatMoney } from '@/lib/format';
import { financeApi } from './api';
import type { BankingMovement } from './api';
import styles from './BankingExplorerPage.module.css';

function SourceRows({ title, rows }: { title: string; rows: BankingMovement[] }) {
  return <Card title={title}>
    {rows.length ? <ul className={styles.rows}>{rows.map((row) => <li key={`${row.source}-${row.id}`}>
      <span><strong>{formatLedgerDescription(row.description || '') || (row.type === 'credit' ? 'Credit' : 'Debit')}</strong><small>{row.source}{row.paid === null ? '' : row.paid ? ' · marked paid' : ' · not marked paid'}</small>{row.occurred_at && <small><Timestamp value={row.occurred_at} /> (Sydney time)</small>}<SpaceTime text={row.occurred_space_time} /></span>
      <span className={styles.money}>{row.type === 'debit' ? '−' : '+'}{formatMoney(row.amount_cents)}<small>Balance after {formatMoney(row.balance_after_cents)}</small></span>
    </li>)}</ul> : <p className={styles.muted}>No source rows are linked to this booking.</p>}
  </Card>;
}

export default function BankingExplorerPage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const [entered, setEntered] = useState(bookingId || '');
  const [checkProvider, setCheckProvider] = useState(false);
  /* What is wrong with the row ID that was typed, shown under the field (owner, 23 Dec 2026). */
  const [searchError, setSearchError] = useState('');
  const validId = Boolean(bookingId && /^[1-9]\d{0,9}$/.test(bookingId) && Number(bookingId) <= 2147483647);
  useEffect(() => { document.title = 'SniffBank banking explorer · SniffSpace Admin'; }, []);
  useEffect(() => { setEntered(bookingId || ''); setCheckProvider(false); setSearchError(''); }, [bookingId]);
  const trace = useQuery({
    queryKey: ['finance', 'banking', bookingId, checkProvider],
    queryFn: ({ signal }) => financeApi.bankingTrace(Number(bookingId), checkProvider, signal),
    enabled: validId,
    retry: false,
  });
  const data = trace.data;
  return <>
    <PageHead title="SniffBank banking explorer" subtitle="Trace stored booking amounts, wallet and host movements, and available provider fee evidence." crumbs={[{ label: 'Finance' }, { label: 'SniffBank banking explorer' }]} />
    <Card title="Find a booking">
      <form className={styles.search} noValidate onSubmit={(event) => {
        event.preventDefault();
        /* The button is always enabled: a wrong or empty row ID is explained under the field, never met with a dead button. */
        const problem = !entered ? 'Please enter a booking row ID.' : !/^[1-9]\d{0,9}$/.test(entered) || Number(entered) > 2147483647 ? 'Enter a booking row ID from 1 to 2147483647.' : '';
        setSearchError(problem);
        if (problem) document.getElementById('banking-booking-id')?.focus(); else navigate(`/finance/banking/${Number(entered)}`);
      }}>
        <label htmlFor="banking-booking-id">Booking row ID</label>
        <input id="banking-booking-id" inputMode="numeric" pattern="[0-9]*" maxLength={10} aria-invalid={searchError ? true : undefined} aria-describedby={searchError ? 'banking-booking-id-error' : undefined} value={entered} onChange={(event) => { setEntered(event.target.value.replace(/\D/g, '').slice(0, 10)); setSearchError(''); }} />
        <Button type="submit">Trace booking</Button>
        {searchError ? <p id="banking-booking-id-error" className={styles.searchError} role="alert">{searchError}</p> : null}
      </form>
      <p className={styles.muted}>Use the booking row ID from the Bookings page. Provider data is requested only when you choose Check provider.</p>
    </Card>
    {bookingId && !validId ? <p role="alert">Enter a valid booking row ID.</p> : null}
    {trace.isPending && validId ? <PawLoader layout="section" /> : null}
    {trace.isError ? <ErrorState error={trace.error} onRetry={() => void trace.refetch()} /> : null}
    {data ? <div className={styles.sections}>
      <Card title={`Booking #${data.booking.code}`}>
        <p className={styles.muted}>Stored booking facts ({data.booking.source}; currency {data.booking.currency || 'not recorded'}). These figures do not confirm that cash was captured.</p>
        <dl className={styles.facts}>
          <div><dt>Booking total</dt><dd>{formatMoney(data.booking.stored_total_cents)}</dd></div>
          <div><dt>Discount</dt><dd>{formatMoney(data.booking.discount_cents)}</dd></div>
          <div><dt>Guest service fee</dt><dd>{formatMoney(data.booking.service_fee_cents)}</dd></div>
          <div><dt>Stored commission</dt><dd>{formatMoney(data.booking.stored_commission_cents)}</dd></div>
          <div><dt>Stored wallet portion</dt><dd>{formatMoney(data.booking.stored_wallet_paid_cents)}</dd></div>
          <div><dt>Stored other payment</dt><dd>{formatMoney(data.booking.stored_other_paid_cents)}</dd></div>
        </dl>
        <Link to={`/bookings/${data.booking.id}`}>View booking</Link>
        {data.booking.guest_id ? <p><Link to={`/finance/ledger/${data.booking.guest_id}`}>View guest wallet statement</Link></p> : null}
        {data.booking.host_id ? <p><Link to={`/finance/transactions?host_id=${data.booking.host_id}`}>View host transactions</Link></p> : null}
      </Card>
      <SourceRows title="Guest wallet movements" rows={data.wallet_rows} />
      <SourceRows title="Host transaction movements" rows={data.host_rows} />
      <Card title="Payment provider">
        {data.provider.status === 'not_checked' ? <p className={styles.muted}>Provider evidence has not been checked.</p> : null}
        {data.provider.status === 'unavailable' ? <p role="status">{data.provider.reason || 'Provider evidence is unavailable.'}</p> : null}
        {data.provider.status === 'fee_found' ? <dl className={styles.facts}>
          <div><dt>Provider</dt><dd>{data.provider.provider}</dd></div>
          <div><dt>Reference</dt><dd>{data.provider.reference || 'Unavailable'}</dd></div>
          <div><dt>Actual fee reported</dt><dd>{data.provider.fee_cents === undefined ? 'Unavailable' : formatMoney(data.provider.fee_cents)}{data.provider.currency ? ` ${data.provider.currency}` : ' (currency not confirmed)'}</dd></div>
        </dl> : null}
        <Button type="button" onClick={() => setCheckProvider(true)} disabled={checkProvider || trace.isFetching}>{trace.isFetching && checkProvider ? 'Checking provider…' : 'Check provider'}</Button>
        <p className={styles.muted}>A fee lookup does not verify the full capture, payout or bank receipt.</p>
      </Card>
      <Card title="Settlement and accounting">
        <p role="status"><strong>Bank settlement unverified.</strong> {data.bank.reason}</p>
        <p className={styles.muted}>A posted double-entry journal is unavailable under the existing database schema.</p>
      </Card>
    </div> : null}
  </>;
}
