import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoneyLine } from './BookingPriceSummary';
import { PopupPriceSummary } from './PopupPriceSummary';
import type { CustomerPriceSummary } from './api';
import styles from './RefundBooking.module.css';
import { Button, Field, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatMoney, moneyTyping } from '@/lib/format';
import danger from '@/components/common/DangerDialog.module.css';
import { bookingKeys, bookingsApi, toCents } from './api';
import { hostShareHint } from './hostShareHint';

const NO_ANGLE = /[<>]/;
const OWN = '__own__';
const DESCRIPTION_MAX = 255;

/**
 * Credits the host for a booking and refunds the guest NOTHING - the mirror of a
 * refund with the host untouched, and the shape of the support requests that read
 * "add credit to the host, not to refund to Guest".
 *
 * The amount starts at the app's own host share (the total less the $1 guest fee and
 * the Sniffspace fee) and stays editable. The description offers live's own wordings
 * with the booking number already in them, and the box takes the admin's own words
 * for a request that dictates them. Nothing is sent to anybody.
 */
export function CreditHostDialog({ open, bookingId, code, onClose, onDebit, priceSummary }: { priceSummary?: CustomerPriceSummary; open: boolean; bookingId: number; code: string; onClose: () => void; onDebit?: (row: number) => void }) {
  const submitting = useRef(false);
  const queryClient = useQueryClient();
  const preview = useQuery({
    /* The popup shows this query's failure inline, with the server's own words and a Try
       again, so the global "Could not load data" toast would only hide the real reason. */
    meta: { silent: true },
    queryKey: bookingKeys.hostCredit(bookingId),
    queryFn: ({ signal }) => bookingsApi.hostCredit(bookingId, signal),
    enabled: open,
    staleTime: 0,
  });
  const [amount, setAmount] = useState('');
  const [choice, setChoice] = useState('');
  const [description, setDescription] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);

  const d = preview.data;
  useEffect(() => {
    if (!open || !d) return;
    setAmount((d.amount.proposed_cents / 100).toFixed(2));
    const first = d.descriptions[0];
    setChoice(first ? first.key : OWN);
    setDescription(first ? first.text : '');
    setNote('');
    setTried(false);
  }, [open, d]);

  const save = useMutation({ mutationFn: (body: Parameters<typeof bookingsApi.creditHost>[1]) => bookingsApi.creditHost(bookingId, body) });
  if (!open) return null;

  const cents = toCents(amount);
  const maxCents = d ? d.amount.max_cents : 0;
  const amountError =
    cents === null ? 'Enter the credit in dollars, like 18.00.' : cents < 1 ? 'The credit must be at least $0.01.' : d && cents > maxCents ? `It cannot be more than the booking’s total of ${formatMoney(maxCents)}.` : null;
  const descriptionError =
    !description.trim() ? 'Please say what this credit is for - it is written onto the host’s ledger.' : description.length > DESCRIPTION_MAX ? `The description can be up to ${DESCRIPTION_MAX} characters.` : NO_ANGLE.test(description) ? 'The description can’t contain < or >.' : null;
  const noteError = note.trim().length > 500 ? 'The note can be up to 500 characters.' : NO_ANGLE.test(note) ? 'The note can’t contain < or >.' : null;
  const already = d ? d.already_credited : null;

  const pick = (key: string) => {
    setChoice(key);
    const found = d && d.descriptions.find((x) => x.key === key);
    if (found) setDescription(found.text);
  };

  const submit = async () => {
    setTried(true);
    if (submitting.current || !d || already || amountError || descriptionError || noteError || cents === null) return;
    submitting.current = true;
    try {
      const r = await save.mutateAsync({ amount_cents: cents, description, last_row_id: d.host.last_row_id, note: note.trim() });
      toast.success(`${formatMoney(r.amount_cents)} credited to the host`, `Booking #${r.code}. The guest was not refunded and nothing was sent.`);
      for (const queryKey of [bookingKeys.all, ['finance'], ['transactions'], ['dashboard']]) void queryClient.invalidateQueries({ queryKey });
      onClose();
    } catch (error) {
      toast.error('The host was not credited', messageOf(error));
      void queryClient.invalidateQueries({ queryKey: bookingKeys.hostCredit(bookingId) });
    } finally {
      submitting.current = false;
    }
  };

  return (
    <Modal
      open
      title={`Credit the host for #${code}`}
      description="Record a credit towards the host’s next payout."
      size="lg"
      onClose={onClose}
      busy={save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={save.isPending} disabled={!d || Boolean(already)}>
            Credit the host
          </Button>
        </>
      }
    >
      <div className={danger.body}>
        {preview.isLoading ? <p>Working out what the host would be credited…</p> : null}
        {preview.isError ? <p role="alert">{messageOf(preview.error)}</p> : null}

        {d ? <div className={styles.work}><div className={styles.entries}>
        {already ? (
          <p role="alert">
            This host has already been credited {formatMoney(already.amount_cents)} for this booking. {onDebit ? <Button size="sm" variant="secondary" onClick={() => onDebit(already.row_id)}>Debit this credit</Button> : null}
          </p>
        ) : null}

        {!already ? (
          <>
            <Field
              label="Credit ($)"
              required
              hint={hostShareHint(d.amount)}
              error={tried ? amountError ?? undefined : undefined}
            >
              {({ id, describedBy, invalid }) => (
                <input id={id} className={inputClassName} inputMode="decimal" value={amount} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setAmount(moneyTyping(e.target.value))} />
              )}
            </Field>

            <Field label="Wording" hint="Choose a suggested description or enter your own.">
              {({ id, describedBy }) => (
                <select id={id} className={selectClassName} value={choice} aria-describedby={describedBy} onChange={(e) => pick(e.target.value)}>
                  {d.descriptions.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.text.trim()}
                    </option>
                  ))}
                  <option value={OWN}>Type my own…</option>
                </select>
              )}
            </Field>

            <Field label="Description" required hint={`${description.length} of ${DESCRIPTION_MAX} characters. This is what the host’s ledger shows.`} error={tried ? descriptionError ?? undefined : undefined}>
              {({ id, describedBy, invalid }) => (
                <textarea
                  id={id}
                  className={textareaClassName}
                  rows={2}
                  value={description}
                  maxLength={DESCRIPTION_MAX}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setChoice(OWN);
                  }}
                />
              )}
            </Field>

            <Field label="Note (optional)" hint={`${note.trim().length} of 500 characters. Kept in the activity log only.`} error={tried ? noteError ?? undefined : undefined}>
              {({ id, describedBy, invalid }) => (
                <textarea id={id} className={textareaClassName} rows={2} maxLength={500} value={note} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setNote(e.target.value)} />
              )}
            </Field>

            <div className={styles.movement} aria-live="polite">
              <MoneyLine label="Current host balance" cents={d.host.balance_cents} />
              {cents !== null && !amountError && <>
                <MoneyLine label="Host credit to post" cents={cents} />
                <MoneyLine label="Host balance after credit" cents={d.host.balance_cents + cents} strong />
              </>}
            </div>
          </>
        ) : null}
        </div><PopupPriceSummary panel={priceSummary} /></div> : null}
      </div>
    </Modal>
  );
}
