import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { Button, Field, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatMoney, moneyTyping } from '@/lib/format';
import danger from '@/components/common/DangerDialog.module.css';
import { REFUND_METHODS, bookingKeys, bookingsApi, toCents } from './api';
import type { RefundMethod } from './api';

const NO_ANGLE = /[<>]/;

/** The refund being acted on: which booking, and how much is recorded to send. */
export interface RefundTarget {
  bookingId: number;
  code: string;
  amountCents: number;
  guestName?: string;
  paidBy?: string;
}

const useRefresh = () => {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: bookingKeys.all });
};

/**
 * Records that the team has really paid a refund back. Only then does the guest's
 * ledger get live's two rows (the credit, then the transfer out) - or the credit
 * alone for a Sniffspace credit.
 */
export function MarkRefundSentDialog({ target, onClose }: { target: RefundTarget | null; onClose: () => void }) {
  const refresh = useRefresh();
  const [method, setMethod] = useState<RefundMethod>('bank');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!target) return;
    setMethod('bank');
    setAmount((target.amountCents / 100).toFixed(2));
    setReference('');
    setNote('');
    setTried(false);
  }, [target]);
  const save = useMutation({ mutationFn: (body: Parameters<typeof bookingsApi.refundSent>[1]) => bookingsApi.refundSent(target!.bookingId, body) });
  if (!target) return null;

  const cents = toCents(amount);
  const amountError = cents === null ? 'Enter the amount sent in dollars, like 25.00.' : cents < 1 ? 'The amount sent must be at least $0.01.' : cents > target.amountCents ? `It cannot be more than the refund recorded: ${formatMoney(target.amountCents)}.` : null;
  const referenceError =
    method !== 'credit' && !reference.trim() ? 'Enter the payment reference (the bank, card or PayPal reference), so the payment can be found again.' : reference.trim().length > 50 ? 'The reference can be up to 50 characters.' : NO_ANGLE.test(reference) ? 'The reference can’t contain < or >.' : null;
  const noteError = note.trim().length > 500 ? 'The note can be up to 500 characters.' : NO_ANGLE.test(note) ? 'The note can’t contain < or >.' : null;
  const chosen = REFUND_METHODS.find((m) => m.value === method)!;

  const submit = async () => {
    setTried(true);
    if (amountError || referenceError || noteError || cents === null) return;
    try {
      await save.mutateAsync({ method, amount_cents: cents, reference: reference.trim(), note: note.trim() });
      toast.success(`Refund for #${target.code} marked as sent`, `${formatMoney(cents)} by ${chosen.label.toLowerCase()}. The guest’s wallet history now shows it.`);
      refresh();
      onClose();
    } catch (error) {
      toast.error('The refund was not marked as sent', messageOf(error));
      refresh();
    }
  };

  return (
    <Modal
      open
      title={`Mark the refund for #${target.code} as sent`}
      description={`Do this after the money has really gone back to ${target.guestName || 'the guest'}.`}
      onClose={onClose}
      busy={save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Not yet
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={save.isPending}>
            Mark as sent
          </Button>
        </>
      }
    >
      <div className={danger.body}>
        <Field label="How was it sent?" required hint={chosen.hint}>
          {({ id, describedBy }) => (
            <select id={id} className={selectClassName} value={method} aria-describedby={describedBy} onChange={(e) => setMethod(e.target.value as RefundMethod)}>
              {REFUND_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Amount sent ($)" required hint={`Recorded to send: ${formatMoney(target.amountCents)}${target.paidBy ? ` · the guest paid by ${target.paidBy.toLowerCase()}` : ''}.`} error={tried ? amountError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => (
            <input id={id} className={inputClassName} inputMode="decimal" value={amount} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setAmount(moneyTyping(e.target.value))} />
          )}
        </Field>
        <Field label="Payment reference" required={method !== 'credit'} hint="The bank, card or PayPal reference (up to 50 characters)." error={tried ? referenceError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => (
            <input id={id} className={inputClassName} value={reference} maxLength={60} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setReference(e.target.value)} />
          )}
        </Field>
        <Field label="Note (optional)" hint={`${note.trim().length} of 500 characters.`} error={tried ? noteError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => (
            <textarea id={id} className={textareaClassName} rows={2} value={note} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setNote(e.target.value)} />
          )}
        </Field>
        <div className={danger.steps}>
          <p className={danger.stepsTitle}>
            <Info size={16} aria-hidden="true" /> What happens
          </p>
          <ol>
            <li>The guest’s wallet history gets “Credit - booking cancellation for ID {target.code}”.</li>
            <li>{chosen.ledger ? `Then “${chosen.ledger}”, so their balance ends where it was.` : 'Nothing else: the money stays in their wallet to spend on a booking.'}</li>
            <li>The refund moves to “Sent” with your name and the reference. This cannot be undone here.</li>
          </ol>
        </div>
      </div>
    </Modal>
  );
}

/** Nothing will be sent after all (the guest agreed, or it was settled elsewhere): the amount to send becomes $0, with the reason kept. */
export function CloseRefundDialog({ target, onClose }: { target: RefundTarget | null; onClose: () => void }) {
  const refresh = useRefresh();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => {
    setReason('');
    setTried(false);
  }, [target]);
  const save = useMutation({ mutationFn: (body: { reason: string }) => bookingsApi.refundClose(target!.bookingId, body) });
  if (!target) return null;
  const error = !reason.trim() ? 'Please enter a reason.' : reason.trim().length > 255 ? 'A reason can be up to 255 characters.' : NO_ANGLE.test(reason) ? 'A reason can’t contain < or >.' : null;

  const submit = async () => {
    setTried(true);
    if (error) return;
    try {
      await save.mutateAsync({ reason: reason.trim() });
      toast.success(`No refund for #${target.code}`, `${formatMoney(target.amountCents)} will not be sent. The reason is kept on the booking.`);
      refresh();
      onClose();
    } catch (e) {
      toast.error('The refund was not closed', messageOf(e));
      refresh();
    }
  };

  return (
    <Modal
      open
      title={`No refund for #${target.code}?`}
      description={`${formatMoney(target.amountCents)} is recorded to send. Close it only if nothing will be paid back.`}
      onClose={onClose}
      busy={save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Keep it to send
          </Button>
          <Button variant="danger" onClick={() => void submit()} loading={save.isPending}>
            Close without paying
          </Button>
        </>
      }
    >
      <Field label="Reason" required hint={`${reason.trim().length} of 255 characters. Kept on the booking.`} error={tried ? error ?? undefined : undefined}>
        {({ id, describedBy, invalid }) => (
          <textarea id={id} className={textareaClassName} rows={3} value={reason} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setReason(e.target.value)} />
        )}
      </Field>
    </Modal>
  );
}
