import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { Button, Field, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatDay, formatMoney, toCents } from '@/lib/format';
import danger from '@/components/common/DangerDialog.module.css';
import fin from './Finance.module.css';
import { CREDIT_LINE, FEE_LINE, TRANSFER_METHODS, creditForBooking, financeApi, financeKeys } from './api';
import type { FeeMode, GuestWallet, TransferMethod } from './api';

const NO_ANGLE = /[<>]/;
const MAX_ENTRY_CENTS = 100000;

const useRefresh = () => {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: financeKeys.all });
};
const textError = (value: string, label: string, max: number, required = false) =>
  required && !value.trim() ? `Please enter ${label.toLowerCase()}.` : value.trim().length > max ? `${label} can be up to ${max} characters.` : NO_ANGLE.test(value) ? `${label} can’t contain < or >.` : null;

/** Adds a Sniffspace credit (money the guest can spend on a booking). Only live's own words reach the guest. */
export function AddCreditDialog({ wallet, open, onClose }: { wallet: GuestWallet; open: boolean; onClose: () => void }) {
  const refresh = useRefresh();
  const [kind, setKind] = useState<'sniffspace' | 'booking'>('sniffspace');
  const [bookingId, setBookingId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!open) return;
    setKind('sniffspace');
    setBookingId('');
    setAmount('');
    setNote('');
    setTried(false);
  }, [open]);
  const save = useMutation({ mutationFn: (body: Parameters<typeof financeApi.credit>[1]) => financeApi.credit(wallet.guest.id, body) });
  if (!open) return null;
  const booking = wallet.cancelled_bookings.find((b) => String(b.id) === bookingId);
  const cents = toCents(amount);
  const amountError = cents === null ? 'Enter the amount in dollars, like 25.00.' : cents < 1 ? 'The amount must be at least $0.01.' : cents > MAX_ENTRY_CENTS ? `One credit can be up to ${formatMoney(MAX_ENTRY_CENTS)}.` : null;
  const bookingError = kind === 'booking' && !booking ? 'Choose the cancelled booking the credit is for.' : null;
  const noteError = textError(note, 'A note', 500, true);
  const line = kind === 'booking' && booking ? creditForBooking(booking.code) : kind === 'booking' ? creditForBooking('…') : CREDIT_LINE;

  const submit = async () => {
    setTried(true);
    if (amountError || bookingError || noteError || cents === null) return;
    try {
      const r = await save.mutateAsync({ kind, ...(kind === 'booking' && booking ? { booking_id: booking.id } : {}), amount_cents: cents, note: note.trim(), last_row_id: wallet.last_row_id });
      toast.success(`${formatMoney(r.amount_cents)} added`, `${wallet.guest.name}’s balance is now ${formatMoney(r.balance_cents)}.`);
      refresh();
      onClose();
    } catch (error) {
      toast.error('The credit was not added', messageOf(error));
      refresh();
    }
  };

  return (
    <Modal
      open
      title={`Add a credit for ${wallet.guest.name}`}
      description={`Balance now: ${formatMoney(wallet.balance_cents)}. A credit is money they can spend on a booking.`}
      onClose={onClose}
      busy={save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={save.isPending}>
            Add the credit
          </Button>
        </>
      }
    >
      <div className={danger.body}>
        <fieldset className={fin.choices}>
          <legend>What is it for?</legend>
          <label className={fin.choice}>
            <input type="radio" name="credit-kind" checked={kind === 'sniffspace'} onChange={() => setKind('sniffspace')} />
            <span>
              A credit from Sniffspace
              <small>The guest reads “{CREDIT_LINE}”.</small>
            </span>
          </label>
          <label className={fin.choice}>
            <input type="radio" name="credit-kind" checked={kind === 'booking'} onChange={() => setKind('booking')} disabled={!wallet.cancelled_bookings.length} />
            <span>
              A cancelled booking
              <small>{wallet.cancelled_bookings.length ? 'The guest reads which booking it is for.' : 'This guest has no cancelled bookings.'}</small>
            </span>
          </label>
        </fieldset>
        {kind === 'booking' ? (
          <Field label="Cancelled booking" required error={tried ? bookingError ?? undefined : undefined}>
            {({ id, describedBy, invalid }) => (
              <select id={id} className={selectClassName} value={bookingId} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setBookingId(e.target.value)}>
                <option value="">Choose a booking</option>
                {wallet.cancelled_bookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    #{b.code} · {formatDay(b.date)} · {b.space_name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
        <Field label="Amount ($)" required error={tried ? amountError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => <input id={id} className={inputClassName} inputMode="decimal" value={amount} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label="Why (for the team)" required hint={`Kept in the activity log - never shown to the guest. ${note.trim().length} of 500.`} error={tried ? noteError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => <textarea id={id} className={textareaClassName} rows={2} value={note} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <p className={fin.preview}>
          The guest’s history will read: <strong>{line}</strong> {cents ? `+${formatMoney(cents)}` : ''}
        </p>
      </div>
    </Modal>
  );
}

/**
 * Records money the team has sent out of a wallet by hand (bank, PayPal or a card
 * refund), with the payment provider's own fee for the booking's payment when
 * there is one.
 */
export function TransferOutDialog({ wallet, open, onClose }: { wallet: GuestWallet; open: boolean; onClose: () => void }) {
  const refresh = useRefresh();
  const [method, setMethod] = useState<TransferMethod>('bank');
  const [amount, setAmount] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [feeMode, setFeeMode] = useState<FeeMode>('none');
  const [feeTyped, setFeeTyped] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!open) return;
    setMethod('bank');
    setAmount(wallet.balance_cents > 0 ? (wallet.balance_cents / 100).toFixed(2) : '');
    setBookingId('');
    setFeeMode('none');
    setFeeTyped('');
    setReference('');
    setNote('');
    setTried(false);
  }, [open, wallet.balance_cents]);
  const cents = toCents(amount);
  const booking = wallet.cancelled_bookings.find((b) => String(b.id) === bookingId);
  const fee = useQuery({
    queryKey: financeKeys.fee(wallet.guest.id, booking ? booking.id : 0, cents ?? 0),
    queryFn: ({ signal }) => financeApi.fee(wallet.guest.id, booking!.id, cents ?? 0, signal),
    enabled: open && feeMode === 'provider' && Boolean(booking) && cents !== null && cents > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const save = useMutation({ mutationFn: (body: Parameters<typeof financeApi.transfer>[1]) => financeApi.transfer(wallet.guest.id, body) });
  if (!open) return null;

  const feeCents = feeMode === 'provider' ? (fee.data?.found ? fee.data.share_cents ?? 0 : null) : feeMode === 'manual' ? toCents(feeTyped) : 0;
  const amountError =
    cents === null ? 'Enter the amount in dollars, like 25.00.' : cents < 1 ? 'The amount must be at least $0.01.' : cents > Math.max(wallet.balance_cents, 0) ? `It cannot be more than the balance, ${formatMoney(Math.max(wallet.balance_cents, 0))}.` : null;
  const feeError =
    feeMode === 'provider'
      ? !booking
        ? 'Choose the booking whose payment the fee comes from.'
        : fee.isFetching
          ? 'Asking the payment provider…'
          : fee.data && !fee.data.found
            ? 'The provider’s fee is not available - enter it by hand or choose no fee.'
            : fee.error
              ? messageOf(fee.error)
              : null
      : feeMode === 'manual'
        ? feeCents === null || feeCents < 1
          ? 'Enter the fee in dollars, like 1.35.'
          : cents !== null && feeCents >= cents
            ? 'The fee must be less than the amount.'
            : null
        : null;
  const referenceError = textError(reference, 'The payment reference', 50, true);
  const noteError = textError(note, 'A note', 500, feeMode === 'manual');
  const methodLine = TRANSFER_METHODS.find((m) => m.value === method)!;
  const sent = cents !== null && feeCents !== null ? cents - feeCents : null;

  const submit = async () => {
    setTried(true);
    if (amountError || feeError || referenceError || noteError || cents === null) return;
    try {
      const r = await save.mutateAsync({
        method,
        amount_cents: cents,
        fee_mode: feeMode,
        ...(feeMode === 'manual' && feeCents ? { fee_cents: feeCents } : {}),
        ...(booking ? { booking_id: booking.id } : {}),
        reference: reference.trim(),
        note: note.trim(),
        last_row_id: wallet.last_row_id,
      });
      toast.success(`${formatMoney(r.sent_cents)} recorded as sent`, `${r.fee_cents ? `With a ${formatMoney(r.fee_cents)} gateway fee. ` : ''}${wallet.guest.name}’s balance is now ${formatMoney(r.balance_cents)}.`);
      refresh();
      onClose();
    } catch (error) {
      toast.error('The transfer was not recorded', messageOf(error));
      refresh();
    }
  };

  return (
    <Modal
      open
      size="lg"
      title={`Record money sent to ${wallet.guest.name}`}
      description={`Balance now: ${formatMoney(wallet.balance_cents)}. Send the money first (bank, PayPal or the card), then record it here.`}
      onClose={onClose}
      busy={save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={save.isPending}>
            Record the transfer
          </Button>
        </>
      }
    >
      <div className={danger.body}>
        <Field label="How was it sent?" required>
          {({ id, describedBy }) => (
            <select id={id} className={selectClassName} value={method} aria-describedby={describedBy} onChange={(e) => setMethod(e.target.value as TransferMethod)}>
              {TRANSFER_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Amount leaving the wallet ($)" required hint="The fee, if any, is taken from this amount; the rest is what the guest receives." error={tried ? amountError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => <input id={id} className={inputClassName} inputMode="decimal" value={amount} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label="The booking it relates to" hint="Needed for the provider’s fee; also written on the wallet lines.">
          {({ id, describedBy }) => (
            <select id={id} className={selectClassName} value={bookingId} aria-describedby={describedBy} onChange={(e) => setBookingId(e.target.value)}>
              <option value="">None</option>
              {wallet.cancelled_bookings.map((b) => (
                <option key={b.id} value={b.id}>
                  #{b.code} · {formatDay(b.date)} · {b.space_name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <fieldset className={fin.choices}>
          <legend>Payment gateway fee</legend>
          <label className={fin.choice}>
            <input type="radio" name="fee-mode" checked={feeMode === 'provider'} onChange={() => setFeeMode('provider')} />
            <span>
              What Stripe or PayPal charged
              <small>Read from the payment provider for the booking’s payment - its share for this amount.</small>
            </span>
          </label>
          <label className={fin.choice}>
            <input type="radio" name="fee-mode" checked={feeMode === 'manual'} onChange={() => setFeeMode('manual')} />
            <span>
              Enter the fee
              <small>From the provider’s statement; say where it comes from in the note.</small>
            </span>
          </label>
          <label className={fin.choice}>
            <input type="radio" name="fee-mode" checked={feeMode === 'none'} onChange={() => setFeeMode('none')} />
            <span>No fee</span>
          </label>
        </fieldset>
        {feeMode === 'provider' && booking ? (
          <div className={fin.feeBox} role="status">
            {fee.isFetching ? (
              <span>Asking the payment provider…</span>
            ) : fee.data?.found ? (
              <>
                <span>
                  {fee.data.provider_name} charged <strong>{formatMoney(fee.data.fee_cents ?? 0)}</strong> on the {formatMoney(fee.data.gross_cents ?? 0)} payment ({fee.data.reference}).
                </span>
                <span>
                  For {formatMoney(cents ?? 0)} returned: <strong>{formatMoney(fee.data.share_cents ?? 0)}</strong>.
                </span>
              </>
            ) : fee.data ? (
              <span>{fee.data.reason}</span>
            ) : fee.error ? (
              <span>{messageOf(fee.error)}</span>
            ) : null}
          </div>
        ) : null}
        {feeMode === 'manual' ? (
          <Field label="Fee ($)" required error={tried ? feeError ?? undefined : undefined}>
            {({ id, describedBy, invalid }) => <input id={id} className={inputClassName} inputMode="decimal" value={feeTyped} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setFeeTyped(e.target.value)} />}
          </Field>
        ) : tried && feeError ? (
          <p className={fin.error} role="alert">
            {feeError}
          </p>
        ) : null}
        <Field label="Payment reference" required hint="The bank, card or PayPal reference (up to 50 characters)." error={tried ? referenceError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => <input id={id} className={inputClassName} value={reference} maxLength={60} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setReference(e.target.value)} />}
        </Field>
        <Field label={feeMode === 'manual' ? 'Note' : 'Note (optional)'} required={feeMode === 'manual'} hint={`Kept in the activity log. ${note.trim().length} of 500.`} error={tried ? noteError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => <textarea id={id} className={textareaClassName} rows={2} value={note} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <div className={danger.steps}>
          <p className={danger.stepsTitle}>
            <Info size={16} aria-hidden="true" /> The guest’s history will read
          </p>
          <ol>
            {feeCents ? (
              <li>
                “{FEE_LINE}” −{formatMoney(feeCents)}
              </li>
            ) : null}
            <li>
              “{methodLine.ledger}” −{sent !== null && sent > 0 ? formatMoney(sent) : '…'}
            </li>
          </ol>
        </div>
      </div>
    </Modal>
  );
}
