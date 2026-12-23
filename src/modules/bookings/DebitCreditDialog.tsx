import { PawLoader } from '@/components/common/PawLoader';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft } from 'lucide-react';
import { Button, Field, inputClassName, textareaClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { ErrorState } from '@/components/common/States';
import { toast } from '@/hooks/useToast';
import { formatLedgerDescription, formatMoney } from '@/lib/format';
import { fieldOf, messageOf } from '@/lib/http';
import { bookingsApi } from './api';
import type { CreditTarget, DebitQuote } from './api';
import styles from './Bookings.module.css';

function DebitForm({ quote, id, target, close, setBusy }: { quote: DebitQuote; id: number; target: CreditTarget; close: () => void; setBusy: (busy: boolean) => void }) {
  const [amount, setAmount] = useState((quote.max_cents / 100).toFixed(2));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  /* Each validation message stands under its own field, every problem at once, never the browser's own bubble
     (owner, 23 Dec 2026). */
  const [errors, setErrors] = useState<{ amount?: string; reason?: string }>({});
  const [problemTick, setProblemTick] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  /* After a refused debit the first field with a message takes the focus. */
  useEffect(() => { if (problemTick) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); }, [problemTick]);
  const locked = useRef(false);
  const client = useQueryClient();
  const cents = /^\d{1,9}(?:\.\d{1,2})?$/.test(amount) ? Math.round(Number(amount) * 100) : 0;
  const save = useMutation({ mutationFn: () => bookingsApi.debitCredit(id, target, { amount_cents: cents, expected_remaining_cents: quote.remaining_cents, expected_balance_cents: quote.balance_cents, reason: reason.trim() }) });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (locked.current) return;
    const problems: { amount?: string; reason?: string } = {};
    if (!cents || cents > quote.max_cents) problems.amount = 'Enter a debit from $0.01 to ' + formatMoney(quote.max_cents) + '.';
    if (!reason.trim()) problems.reason = 'Please enter a ledger description.';
    else if (/[<>]/.test(reason)) problems.reason = 'Enter a ledger description without angle brackets.';
    setErrors(problems);
    if (problems.amount || problems.reason) { setProblemTick(tick => tick + 1); return; }
    locked.current = true; setBusy(true); setError('');
    try {
      const result = await save.mutateAsync();
      await Promise.all([['bookings'], ['finance'], ['transactions'], ['dashboard']].map(queryKey => client.invalidateQueries({ queryKey })));
      toast.success('Debit recorded', formatMoney(result.amount_cents) + ' debited. New balance ' + formatMoney(result.balance_cents) + '.'); close();
    } catch (cause) {
      /* A refusal that names one of the two fields stands under it; any other is shown in the popup. */
      const field = fieldOf(cause);
      if (field === 'amount_cents' || field === 'reason') { setErrors({ [field === 'reason' ? 'reason' : 'amount']: messageOf(cause) }); setProblemTick(tick => tick + 1); }
      else setError(messageOf(cause));
      await client.invalidateQueries({ queryKey: ['bookings', 'debit', id, target.side, target.row] }); }
    finally { setBusy(false); locked.current = false; }
  };
  return <form ref={formRef} onSubmit={submit} noValidate className={styles.debitForm}>
    <div className={styles.creditSource}><ArrowDownLeft size={22} aria-hidden="true"/><div><strong>Original credit · {formatMoney(quote.credit_cents)}</strong><small>{formatLedgerDescription(quote.description)}</small></div></div>
    <dl className={styles.facts}><div><dt>Previously debited</dt><dd>{formatMoney(quote.debited_cents)}</dd></div>
      <div><dt>Available to debit</dt><dd>{formatMoney(quote.max_cents)}</dd></div><div><dt>Current balance</dt><dd>{formatMoney(quote.balance_cents)}</dd></div></dl>
    {quote.max_cents > 0 ? <>
      <Field label="Debit amount ($)" required error={errors.amount}>{({ id: inputId, describedBy, invalid }) => <input id={inputId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} inputMode="decimal" required maxLength={12} value={amount} onChange={e => { setAmount(e.target.value); setErrors(prev => ({ ...prev, amount: undefined })); }} />}</Field>
      <Field label="Ledger description" required error={errors.reason}>{({ id: inputId, describedBy, invalid }) => <textarea id={inputId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={textareaClassName} required rows={2} maxLength={255} value={reason} onChange={e => { setReason(e.target.value); setErrors(prev => ({ ...prev, reason: undefined })); }} />}</Field>
      {error ? <p role="alert">{error}</p> : null}
      {cents > 0 && cents <= quote.max_cents ? <p>Balance after debit <strong>{formatMoney(quote.balance_cents - cents)}</strong></p> : null}
      <Button type="submit" loading={save.isPending}>Confirm debit</Button>
    </> : <p>{quote.remaining_cents === 0 ? 'This credit has been fully debited.' : 'There is no balance available to debit.'}</p>}
  </form>;
}

/** Confirms a debit against the selected credit and its latest available balance. */
export function DebitCreditDialog({ id, target, close }: { id: number; target: CreditTarget; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const quote = useQuery({ queryKey: ['bookings', 'debit', id, target.side, target.row], queryFn: ({ signal }) => bookingsApi.creditQuote(id, target, signal), staleTime: 0 });
  return <Modal open busy={busy} onClose={close} title={'Debit ' + (target.side === 'guest' ? 'guest wallet' : 'host earnings')}>
    {quote.error ? <ErrorState compact error={quote.error} onRetry={() => void quote.refetch()} /> : quote.data ? <DebitForm id={id} target={target} quote={quote.data} close={close} setBusy={setBusy} /> : <PawLoader layout="section" label="Loading the credit and balance…" />}
  </Modal>;
}
