import { PawLoader } from '@/components/common/PawLoader';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { ErrorState } from '@/components/common/States';
import { formatMoney } from '@/lib/format';
import { ApiError, messageOf } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import { BookingPriceSummary } from './BookingPriceSummary';
import { bookingsApi, bookingKeys } from './api';
import type { CreditTarget, LedgerSide, RefundBookingBody, RefundQuote } from './api';
import { Wallet, Landmark, ArrowRight } from 'lucide-react';
import styles from './RefundBooking.module.css';

type Side = 'guest' | 'host';
type Draft = { amount: string; direction: 'c' | 'd'; description: string };
const sides = ['guest', 'host'] as const;
const title = { guest: 'Guest wallet', host: 'Host earnings' };

function RefundForm({ quote, id, close, setBusy, onDebit }: { quote: RefundQuote; id: number; close: () => void; setBusy: (value: boolean) => void; onDebit: (t: CreditTarget) => void }) {
  const client = useQueryClient();
  const lock = useRef(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [reason, setReason] = useState('');
  const [review, setReview] = useState<RefundBookingBody | null>(null);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const save = useMutation({ mutationFn: (body: RefundBookingBody) => bookingsApi.recordRefund(id, body) });
  const draft = (b: RefundQuote['bookings'][number], side: Side): Draft => drafts[b.id + side] ?? {
    amount: (b.id === id && !b[side].recorded ? b[side].amount / 100 : 0).toFixed(2),
    direction: side === 'guest' ? 'c' : 'd', description: b[side].description,
  };
  const prepare = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const entries: RefundBookingBody['entries'] = {};
    for (const b of quote.bookings) {
      const entry: { guest?: LedgerSide; host?: LedgerSide } = {};
      for (const side of sides) {
        const value = draft(b, side);
        if (b[side].recorded || !value.amount.trim()) continue;
        if (!/^\d{1,9}(\.\d{1,2})?$/.test(value.amount)) { setError('Enter a dollar amount with up to two decimal places.'); return; }
        const cents = Math.round(Number(value.amount) * 100);
        if (!cents) continue;
        if (!value.description.trim() || /[<>]/.test(value.description)) { setError('Enter a ledger description without angle brackets.'); return; }
        if (side === 'guest' && value.direction === 'd' && cents > b.guest.balance) { setError('The guest wallet has insufficient funds for this debit.'); return; }
        entry[side] = { last_row_id: b[side].last_row_id, amount_cents: cents, direction: value.direction, description: value.description.trim() };
      }
      if (entry.guest || entry.host) entries[b.id] = entry;
    }
    if (!Object.keys(entries).length) { setError('Enter an amount for the guest wallet or host earnings.'); return; }
    if (!reason.trim() || /[<>]/.test(reason)) { setError('Enter a reason without angle brackets.'); return; }
    setReview({ entries, reason: reason.trim() });
  };
  const post = async () => {
    if (!review || lock.current) return;
    lock.current = true; setBusy(true); setError(''); setFieldError('');
    try {
      const saved = await save.mutateAsync(review);
      await Promise.all([bookingKeys.all, ['transactions'], ['finance'], ['dashboard']].map(queryKey => client.invalidateQueries({ queryKey })));
      const receipt = saved.bookings.flatMap(b => sides.flatMap(side => {
        const entry = b[side];
        return entry ? ['#' + b.code + ' ' + title[side] + ' ' + (entry.type === 'c' ? '+' : '\u2212') + formatMoney(entry.amount_cents)] : [];
      }));
      toast.success('Refund recorded', receipt.join(' \u00b7 '));
      close();
    } catch (err) {
      const body = err instanceof ApiError ? err.body as { data?: { booking_id?: number; side?: string; field?: string } } : null;
      const detail = body?.data;
      if (detail) setFieldError(detail.field || (detail.booking_id && detail.side ? 'entries.' + detail.booking_id + '.' + detail.side + '.amount_cents' : ''));
      setError(messageOf(err)); setReview(null);
      if (err instanceof ApiError && err.status === 409) await client.invalidateQueries({ queryKey: ['bookings', 'refund-quote', id] });
    }
    finally { lock.current = false; setBusy(false); }
  };
  const balances = new Map<string, number>();
  const changes = new Map<string, {before:number; after:number}>();
  if (review) {
    for (const booking of quote.bookings) {
      for (const side of sides) {
        const entry = review.entries[booking.id]?.[side];
        if (!entry) continue;
        const owner = side + ':' + (booking[side].account_id ?? booking.id);
        const before = balances.get(owner) ?? booking[side].balance;
        const after = before + (entry.direction === 'c' ? entry.amount_cents : -entry.amount_cents);
        changes.set(booking.id + side, {before,after});
        balances.set(owner,after);
      }
    }
  }
  return <>{error ? <p role="alert">{error}</p> : null}{review ? <div className={styles.form}>
    {quote.bookings.filter(b => review.entries[b.id]).map(b => <section key={b.id} className={styles.review}><h3>Booking #{b.code}</h3>
      {sides.map(side => { const entry = review.entries[b.id]?.[side]; const movement = changes.get(b.id + side); return entry && movement ? <div key={side} className={styles.reviewRow}><strong>{title[side]} · {entry.direction === 'c' ? 'Credit' : 'Debit'} {formatMoney(entry.amount_cents)}</strong><p>{entry.description}</p><p className={styles.hint}>Balance {formatMoney(movement.before)} → {formatMoney(movement.after)}</p></div> : null; })}
    </section>)}<p>Reason · {review.reason}</p>
    <div className={styles.footer}><Button variant="secondary" disabled={save.isPending} onClick={() => setReview(null)}>Back to edit</Button> <Button variant="primary" loading={save.isPending} onClick={post}>Confirm refund</Button></div>
  </div> : <form onSubmit={prepare} className={styles.form}>
    {quote.bookings.map(b => <section key={b.id} className={styles.booking}><header className={styles.summary}><h3>{b.id === id ? 'Booking' : 'Linked booking'} #{b.code}</h3>
      </header>
      <section className={styles.priceSummary}>
        <h3>Price Summary</h3>
        <BookingPriceSummary panel={b.price_summary} />
        <dl className={styles.refundDue}>
          <div><dt>Remaining guest refund</dt><dd>{formatMoney(b.guest.amount)}</dd></div>
          <div><dt>Remaining host debit</dt><dd>{formatMoney(b.host.amount)}</dd></div>
        </dl>
      </section>
      <div className={styles.accounts}>{sides.map(side => {
        const value = draft(b, side);
        const change = (patch: Partial<Draft>) => setDrafts(prev => ({ ...prev, [b.id + side]: { ...value, ...patch } }));
        return <fieldset key={side} className={styles.account}><legend>{side === 'guest' ? <Wallet size={17} aria-hidden="true" /> : <Landmark size={17} aria-hidden="true" />}{title[side]}</legend>
          <p className={styles.balance}>Current balance <strong>{formatMoney(b[side].balance)}</strong></p>
          {Boolean(b[side].posted_cents) && <p className={styles.hint}>{side === 'guest' ? 'Already credited' : 'Already deducted'} {formatMoney(b[side].posted_cents!)}</p>}
          {b[side].credits?.map((credit, index, credits) => <Button key={credit.id} variant="secondary" size="sm" onClick={() => onDebit({ side, row: credit.id, bookingId: b.id })}>Debit {formatMoney(credit.amount_cents)} credit{credits.length > 1 ? ` (${index + 1} of ${credits.length})` : ''}</Button>)}
          {b[side].recorded ? <p>Already recorded for this booking.</p> : <>
            <div className={styles.fields}><Field label="Entry type">{({ id: inputId }) => <select id={inputId} className={selectClassName} value={value.direction} onChange={e => change({ direction: e.target.value as Draft['direction'] })}><option value="c">Credit</option><option value="d" disabled={side === 'guest' && Boolean(b.guest.credits?.length)}>Debit</option></select>}</Field>
            <Field label="Amount ($)" error={fieldError === 'entries.' + b.id + '.' + side + '.amount_cents' ? error : undefined}>{({ id: inputId }) => <input id={inputId} className={inputClassName} inputMode="decimal" maxLength={12} value={value.amount} onChange={e => change({ amount: e.target.value })} />}</Field>
            </div><Field label="Ledger description">{({ id: inputId }) => <input id={inputId} className={inputClassName} value={value.description} maxLength={255} onChange={e => change({ description: e.target.value })} />}</Field>
          </>}
        </fieldset>;
      })}</div></section>)}
    <Field label="Reason" required>{({ id: inputId }) => <textarea id={inputId} className={textareaClassName} required maxLength={255} rows={2} value={reason} onChange={e => setReason(e.target.value)} />}</Field>
    <div className={styles.footer}><Button variant="secondary" onClick={close}>Close</Button><Button variant="primary" type="submit" iconRight={<ArrowRight size={16} />}>Review refund</Button></div>
  </form>}</>;
}

/** Opens the manual guest and host adjustments for a paid booking. */
export function RefundBookingDialog({ open, bookingId, code, onClose, onDebit }: { open: boolean; bookingId: number; code: string; onClose: () => void; onDebit: (target: CreditTarget) => void }) {
  const [busy, setBusy] = useState(false);
  const quote = useQuery({ queryKey: ['bookings', 'refund-quote', bookingId], queryFn: ({ signal }) => bookingsApi.refundQuote(bookingId, signal), enabled: open, staleTime: 0 });
  if (!open) return null;
  return <Modal open size="lg" busy={busy} description="Each adjustment creates a separate ledger entry." title={'Refund booking #' + code} onClose={onClose}>
    {quote.error ? <ErrorState compact error={quote.error} onRetry={() => void quote.refetch()} /> : quote.data ? <RefundForm key={bookingId} id={bookingId} quote={quote.data} close={onClose} setBusy={setBusy} onDebit={onDebit} /> : <PawLoader layout="section" label="Loading wallet and earnings balances…" />}
  </Modal>;
}
