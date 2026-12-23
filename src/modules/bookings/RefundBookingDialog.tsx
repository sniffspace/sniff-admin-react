import { PawLoader } from '@/components/common/PawLoader';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { ErrorState } from '@/components/common/States';
import { formatMoney } from '@/lib/format';
import { ApiError, messageOf } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import { PopupPriceSummary } from './PopupPriceSummary';
import { bookingsApi, bookingKeys } from './api';
import { hostDebitHint } from './hostShareHint';
import type { CreditTarget, LedgerSide, RefundBookingBody, RefundQuote } from './api';
import { Wallet, Landmark, ArrowRight, Gift } from 'lucide-react';
import styles from './RefundBooking.module.css';

type Side = 'guest' | 'host';
type Draft = { amount: string; direction: 'c' | 'd'; description: string };
const sides = ['guest', 'host'] as const;
const title = { guest: 'Guest wallet', host: 'Host earnings' };

/**
 * Names one field of the refund form the way the server names it in a refusal.
 *
 * @param bookingId - The booking the field belongs to.
 * @param part - The guest wallet, the host earnings or the gift card.
 * @param field - The amount (the default) or the ledger description.
 * @returns The field's key, such as "entries.100.guest.amount_cents".
 */
const fieldKey = (bookingId: number, part: Side | 'gift_card', field: 'amount_cents' | 'description' = 'amount_cents') => `entries.${bookingId}.${part}.${field}`;

function RefundForm({ quote, id, close, setBusy, onDebit }: { quote: RefundQuote; id: number; close: () => void; setBusy: (value: boolean) => void; onDebit: (t: CreditTarget) => void }) {
  const client = useQueryClient();
  const lock = useRef(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  /* What goes back onto each booking's gift card, by booking id; the card's own share is suggested on the opened booking. */
  const [cardDrafts, setCardDrafts] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [review, setReview] = useState<RefundBookingBody | null>(null);
  const [error, setError] = useState('');
  /* Each validation message, by the field it stands under: every problem at once, never the browser's own bubble
     (owner, 23 Dec 2026). */
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problemTick, setProblemTick] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  /* After a refused Review the first field with a message takes the focus. */
  useEffect(() => { if (problemTick) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); }, [problemTick]);
  /** Removes a field's message once the admin changes that field. */
  const clearError = (key: string) => setErrors(prev => { if (!(key in prev)) return prev; const next = { ...prev }; delete next[key]; return next; });
  const save = useMutation({ mutationFn: (body: RefundBookingBody) => bookingsApi.recordRefund(id, body) });
  const draft = (b: RefundQuote['bookings'][number], side: Side): Draft => drafts[b.id + side] ?? {
    amount: (b.id === id && !b[side].recorded ? b[side].amount / 100 : 0).toFixed(2),
    direction: side === 'guest' ? 'c' : 'd', description: b[side].description,
  };
  const cardDraft = (b: RefundQuote['bookings'][number]): string => cardDrafts[b.id] ?? (b.id === id && b.gift_card && !b.gift_card.missing ? b.gift_card.amount / 100 : 0).toFixed(2);
  /* The fields this form shows, named as the server names them in a refusal. */
  const fieldKeys = new Set<string>(['reason']);
  for (const b of quote.bookings) {
    for (const side of sides) if (!b[side].recorded) { fieldKeys.add(fieldKey(b.id, side)); fieldKeys.add(fieldKey(b.id, side, 'description')); }
    if (b.gift_card && !b.gift_card.missing) fieldKeys.add(fieldKey(b.id, 'gift_card'));
  }
  const prepare = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    /* Every problem is collected, so each field shows its own message at once. */
    const problems: Record<string, string> = {};
    const entries: RefundBookingBody['entries'] = {};
    for (const b of quote.bookings) {
      const entry: { guest?: LedgerSide; host?: LedgerSide; gift_card?: { amount_cents: number } } = {};
      for (const side of sides) {
        const value = draft(b, side);
        if (b[side].recorded || !value.amount.trim()) continue;
        if (!/^\d{1,9}(\.\d{1,2})?$/.test(value.amount)) { problems[fieldKey(b.id, side)] = 'Enter a dollar amount with up to two decimal places.'; continue; }
        const cents = Math.round(Number(value.amount) * 100);
        if (!cents) continue;
        if (!value.description.trim()) problems[fieldKey(b.id, side, 'description')] = 'Please enter a ledger description.';
        else if (/[<>]/.test(value.description)) problems[fieldKey(b.id, side, 'description')] = 'Enter a ledger description without angle brackets.';
        if (side === 'guest' && value.direction === 'd' && cents > b.guest.balance) problems[fieldKey(b.id, side)] = 'The guest wallet has insufficient funds for this debit.';
        entry[side] = { last_row_id: b[side].last_row_id, amount_cents: cents, direction: value.direction, description: value.description.trim() };
      }
      const card = b.gift_card;
      const cardValue = card && !card.missing ? cardDraft(b).trim() : '';
      if (card && cardValue) {
        const cents = /^\d{1,9}(\.\d{1,2})?$/.test(cardValue) ? Math.round(Number(cardValue) * 100) : null;
        if (cents === null) problems[fieldKey(b.id, 'gift_card')] = 'Enter a dollar amount with up to two decimal places.';
        else if (cents > card.amount) problems[fieldKey(b.id, 'gift_card')] = `Only ${formatMoney(card.amount)} can go back onto the gift card for booking #${b.code}.`;
        else if (cents) entry.gift_card = { amount_cents: cents };
      }
      if (entry.guest || entry.host || entry.gift_card) entries[b.id] = entry;
    }
    if (!Object.keys(problems).length && !Object.keys(entries).length) {
      /* Nothing was entered anywhere: the message stands under the first amount the admin can fill in. */
      const nothing = quote.bookings.some(b => b.gift_card && !b.gift_card.missing) ? 'Enter an amount for the guest wallet, host earnings or the gift card.' : 'Enter an amount for the guest wallet or host earnings.';
      const first = [...fieldKeys].find(key => key.endsWith('.amount_cents'));
      if (first) problems[first] = nothing; else setError(nothing);
    }
    if (!reason.trim()) problems.reason = 'Please enter a reason.';
    else if (/[<>]/.test(reason)) problems.reason = 'Enter a reason without angle brackets.';
    setErrors(problems);
    if (Object.keys(problems).length) { setProblemTick(tick => tick + 1); return; }
    if (!Object.keys(entries).length) return;
    setReview({ entries, reason: reason.trim() });
  };
  const post = async () => {
    if (!review || lock.current) return;
    lock.current = true; setBusy(true); setError(''); setErrors({});
    try {
      const saved = await save.mutateAsync(review);
      await Promise.all([bookingKeys.all, ['transactions'], ['finance'], ['dashboard']].map(queryKey => client.invalidateQueries({ queryKey })));
      const receipt = saved.bookings.flatMap(b => [...sides.flatMap(side => {
        const entry = b[side];
        return entry ? ['#' + b.code + ' ' + title[side] + ' ' + (entry.type === 'c' ? '+' : '\u2212') + formatMoney(entry.amount_cents)] : [];
      }), ...(b.gift_card ? ['#' + b.code + ' Gift card +' + formatMoney(b.gift_card.amount_cents)] : [])]);
      toast.success('Refund recorded', receipt.join(' \u00b7 '));
      close();
    } catch (err) {
      const body = err instanceof ApiError ? err.body as { data?: { booking_id?: number; side?: string; field?: string } } : null;
      const detail = body?.data;
      /* A refusal that names a field of this form stands under that field; any other is shown above the form. */
      const named = detail ? detail.field || (detail.booking_id && detail.side ? 'entries.' + detail.booking_id + '.' + detail.side + '.amount_cents' : '') : '';
      if (named && fieldKeys.has(named)) { setErrors({ [named]: messageOf(err) }); setProblemTick(tick => tick + 1); }
      else setError(messageOf(err));
      setReview(null);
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
  /* One reason for the whole refund. It sits under the wallets, in their column, so the price summary beside them
     leaves no gap (owner, 23 Dec 2026); with linked bookings it follows the last one, in the same column. */
  const single = quote.bookings.length === 1;
  const reasonField = <Field label="Reason" required error={errors.reason}>{({ id: inputId, describedBy, invalid }) => <textarea id={inputId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={textareaClassName} required maxLength={255} rows={2} value={reason} onChange={e => { setReason(e.target.value); clearError('reason'); }} />}</Field>;
  return <>{error ? <p role="alert">{error}</p> : null}{review ? <div className={styles.form}>
    {quote.bookings.filter(b => review.entries[b.id]).map(b => <section key={b.id} className={styles.review}><h3>Booking #{b.code}</h3>
      {sides.map(side => { const entry = review.entries[b.id]?.[side]; const movement = changes.get(b.id + side); return entry && movement ? <div key={side} className={styles.reviewRow}><strong>{title[side]} · {entry.direction === 'c' ? 'Credit' : 'Debit'} {formatMoney(entry.amount_cents)}</strong><p>{entry.description}</p><p className={styles.hint}>Balance {formatMoney(movement.before)} → {formatMoney(movement.after)}</p></div> : null; })}
      {(review.entries[b.id]?.gift_card?.amount_cents ?? 0) > 0 && b.gift_card ? <div className={styles.reviewRow}><strong>Gift card · Back onto the card {formatMoney(review.entries[b.id]?.gift_card?.amount_cents ?? 0)}</strong><p>The card shows {formatMoney(b.gift_card.used_cents)} used now, {formatMoney(b.gift_card.used_cents - (review.entries[b.id]?.gift_card?.amount_cents ?? 0))} after.</p></div> : null}
    </section>)}<p>Reason · {review.reason}</p>
    <div className={styles.footer}><Button variant="secondary" disabled={save.isPending} onClick={() => setReview(null)}>Back to edit</Button> <Button variant="primary" loading={save.isPending} onClick={post}>Confirm refund</Button></div>
  </div> : <form ref={formRef} onSubmit={prepare} noValidate className={styles.form}>
    {quote.bookings.map(b => <section key={b.id} className={styles.booking}><header className={styles.summary}><h3>{b.id === id ? 'Booking' : 'Linked booking'} #{b.code}</h3>
      </header>
      <div className={styles.work}>
      <div className={styles.entries}>
      <div className={styles.accounts}>{sides.map(side => {
        const value = draft(b, side);
        const hostHint = side === 'host' && b.id === id ? hostDebitHint(b.host) : null;
        const change = (patch: Partial<Draft>) => {
          setDrafts(prev => ({ ...prev, [b.id + side]: { ...value, ...patch } }));
          clearError(fieldKey(b.id, side, 'description' in patch ? 'description' : 'amount_cents'));
        };
        return <fieldset key={side} className={styles.account}><legend>{side === 'guest' ? <Wallet size={17} aria-hidden="true" /> : <Landmark size={17} aria-hidden="true" />}{title[side]}</legend>
          {/* What is still to record leads the box it belongs to, above the balance and every note (owner, 23 Dec 2026). */}
          <dl className={styles.due}><dt>{side === 'guest' ? 'Remaining guest refund' : 'Remaining host debit'}</dt><dd>{formatMoney(b[side].amount)}</dd></dl>
          <p className={styles.balance}>Current balance <strong>{formatMoney(b[side].balance)}</strong></p>
          {Boolean(b[side].posted_cents) && <p className={styles.hint}>{side === 'guest' ? 'Already credited' : 'Already deducted'} {formatMoney(b[side].posted_cents!)}</p>}
          {b[side].credits?.map((credit, index, credits) => <Button key={credit.id} variant="secondary" size="sm" onClick={() => onDebit({ side, row: credit.id, bookingId: b.id })}>Debit {formatMoney(credit.amount_cents)} credit{credits.length > 1 ? ` (${index + 1} of ${credits.length})` : ''}</Button>)}
          {b[side].note ? <p className={styles.hint}>{b[side].note}</p> : null}
          {b[side].recorded ? <p>Already recorded for this booking.</p> : <>
            <div className={styles.fields}><Field label="Entry type">{({ id: inputId }) => <select id={inputId} className={selectClassName} value={value.direction} onChange={e => change({ direction: e.target.value as Draft['direction'] })}><option value="c">Credit</option><option value="d" disabled={side === 'guest' && Boolean(b.guest.credits?.length)}>Debit</option></select>}</Field>
            <Field label="Amount ($)" error={errors[fieldKey(b.id, side)]}>{({ id: inputId, describedBy, invalid }) => <input id={inputId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} inputMode="decimal" maxLength={12} value={value.amount} onChange={e => change({ amount: e.target.value })} />}</Field>
            </div>
            {hostHint ? <p className={styles.hint}>{hostHint.text}</p> : null}
            {hostHint?.useShareCents ? <Button variant="secondary" size="sm" onClick={() => change({ amount: (hostHint.useShareCents! / 100).toFixed(2), direction: 'd' })}>Use the host’s share ({formatMoney(hostHint.useShareCents)})</Button> : null}
            <Field label="Ledger description" error={errors[fieldKey(b.id, side, 'description')]}>{({ id: inputId, describedBy, invalid }) => <input id={inputId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} value={value.description} maxLength={255} onChange={e => change({ description: e.target.value })} />}</Field>
          </>}
        </fieldset>;
      })}</div>
      {b.gift_card ? <fieldset className={styles.account}><legend><Gift size={17} aria-hidden="true" />Gift card</legend>
        <dl className={styles.due}><dt>Remaining gift card share</dt><dd>{formatMoney(b.gift_card.amount)}</dd></dl>
        {b.gift_card.missing ? <p>The gift card this booking used no longer exists, so its share cannot be put back here.</p> : <>
          <p className={styles.balance}>Paid by this card <strong>{formatMoney(b.gift_card.share_cents)}</strong></p>
          {b.gift_card.restored_cents > 0 && <p className={styles.hint}>Already back on the card {formatMoney(b.gift_card.restored_cents)}</p>}
          <p className={styles.hint}>This part goes back onto the card, never into the wallet. The card shows {formatMoney(b.gift_card.used_cents)} used.</p>
          <Field label="Back onto the card ($)" error={errors[fieldKey(b.id, 'gift_card')]}>{({ id: inputId, describedBy, invalid }) => <input id={inputId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} inputMode="decimal" maxLength={12} value={cardDraft(b)} onChange={e => { setCardDrafts(prev => ({ ...prev, [b.id]: e.target.value })); clearError(fieldKey(b.id, 'gift_card')); }} />}</Field>
        </>}
      </fieldset> : null}
      {single ? reasonField : null}
      </div>
      <PopupPriceSummary panel={b.price_summary} />
      </div></section>)}
    {single ? null : <div className={styles.work}><div className={styles.entries}>{reasonField}</div></div>}
    <div className={styles.footer}><Button variant="secondary" onClick={close}>Close</Button><Button variant="primary" type="submit" iconRight={<ArrowRight size={16} />}>Review refund</Button></div>
  </form>}</>;
}

/** Opens the manual guest and host adjustments for a paid booking. */
export function RefundBookingDialog({ open, bookingId, code, onClose, onDebit }: { open: boolean; bookingId: number; code: string; onClose: () => void; onDebit: (target: CreditTarget) => void }) {
  const [busy, setBusy] = useState(false);
  const quote = useQuery({ queryKey: ['bookings', 'refund-quote', bookingId], queryFn: ({ signal }) => bookingsApi.refundQuote(bookingId, signal), enabled: open, staleTime: 0 });
  if (!open) return null;
  return <Modal open size="xl" busy={busy} description="Each adjustment creates a separate ledger entry." title={'Refund booking #' + code} onClose={onClose}>
    {quote.error ? <ErrorState compact error={quote.error} onRetry={() => void quote.refetch()} /> : quote.data ? <RefundForm key={bookingId} id={bookingId} quote={quote.data} close={onClose} setBusy={setBusy} onDebit={onDebit} /> : <PawLoader layout="section" label="Loading wallet and earnings balances…" />}
  </Modal>;
}
