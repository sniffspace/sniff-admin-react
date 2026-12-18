import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Field, textareaClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { InfoTip } from '@/components/common/InfoTip';
import { PawLoader } from '@/components/common/PawLoader';
import { ErrorState } from '@/components/common/States';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatDay, formatMoney } from '@/lib/format';
import danger from '@/components/common/DangerDialog.module.css';
import styles from './Bookings.module.css';
import { bookingKeys, bookingsApi } from './api';
import type { CancelSide, CancelSettlementMode } from './api';

const REASON_MAX = 255;
const NO_ANGLE = /[<>]/;
/** On whose behalf the booking is cancelled, and what that records. */
const SIDES: { value: CancelSide; label: string; rule: string }[] = [
  {
    value: 'guest',
    label: 'For the guest',
    rule: `The booking is cancelled as though the guest asked for it. Your name and reason are kept on the booking and in its history.`,
  },
  {
    value: 'host',
    label: 'For the host',
    rule: `The booking is cancelled as though the host asked for it. Your name and reason are kept on the booking and in its history.`,
  },
];

const SETTLEMENTS: { value: CancelSettlementMode; label: string; description: string }[] = [
  { value: 'host_debit_guest_credit', label: 'Debit host and credit guest', description: 'Deduct from host earnings and credit the guest wallet.' },
  { value: 'guest_credit', label: 'Credit guest only', description: 'Credit the guest wallet and keep host earnings as they are.' },
  { value: 'none', label: 'None', description: 'Cancel the booking. Record any adjustments manually later.' },
];

const visitTime = (t: string) => (t || '').trim();

/**
 * Brings a field the admin still has to fill into view and puts focus on it, so its message is seen even when the
 * popup is scrolled to its buttons (owner, 18 Dec 2026: the "On whose behalf" message was out of sight on a laptop).
 *
 * @param field - The first field that needs an answer.
 * @returns Nothing.
 */
function showField(field: HTMLElement) {
  const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  field.focus({ preventScroll: true });
  field.scrollIntoView?.({ block: 'center', behavior: still ? 'auto' : 'smooth' });
}

/** Confirms a booking cancellation and displays the guest wallet credit quoted by the server. */
export function CancelBookingDialog({ open, bookingId, code, onClose }: { open: boolean; bookingId: number; code: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const preview = useQuery({
    /* The popup shows this query's failure inline, with the server's own words and a Try
       again, so the global "Could not load data" toast would only hide the real reason. */
    meta: { silent: true },
    queryKey: bookingKeys.cancelOnly(bookingId),
    queryFn: ({ signal }) => bookingsApi.cancelBookingPreview(bookingId, signal),
    enabled: open,
    staleTime: 0,
  });
  const [side, setSide] = useState<CancelSide | null>(null);
  const [mode, setMode] = useState<CancelSettlementMode>('none');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!open) return;
    setSide(null);
    setMode('none');
    setReason('');
    setTried(false);
  }, [open, bookingId]);

  const submitting = useRef(false);
  const sideField = useRef<HTMLInputElement>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const run = useMutation({ mutationFn: (body: Parameters<typeof bookingsApi.cancelBookingOnly>[1]) => bookingsApi.cancelBookingOnly(bookingId, body) });
  if (!open) return null;

  const p = preview.data;
  const quote = mode === 'none' ? undefined : p?.settlement_quotes?.[mode];
  const ready = Boolean(p && !preview.isFetching && !preview.error && (mode === 'none' || quote));
  const chosenSide = SIDES.find((s) => s.value === side) ?? null;
  const sideError = tried && !side ? 'Choose who the booking is cancelled for.' : null;
  const reasonError = !reason.trim()
    ? 'Please enter a reason.'
    : reason.trim().length > REASON_MAX
      ? `A reason can be up to ${REASON_MAX} characters.`
      : NO_ANGLE.test(reason)
        ? 'A reason cannot contain < or >.'
        : null;

  const submit = async () => {
    setTried(true);
    if (submitting.current || !ready) return;
    if (!side || reasonError) {
      const missing = !side ? sideField.current : reasonField.current;
      if (missing) showField(missing);
      return;
    }
    submitting.current = true;
    try {
      const result = await run.mutateAsync({
        side, reason: reason.trim(), settlement_mode: mode, ...(quote ? { settlement_quote: quote } : {}),
      });
      const many = result.bookings.length > 1;
      toast.success(
        many ? `${result.bookings.length} bookings cancelled` : `Booking #${result.bookings[0]?.code ?? code} cancelled`,
        [result.settlement_note || (result.moved_money ? 'The ledger has been updated.' : 'Refunds, credits and debits can be recorded manually.'), result.email_note].filter(Boolean).join(' '),
      );
      for (const queryKey of [bookingKeys.all, ['dashboard'], ...(result.moved_money ? [['transactions'], ['finance'], ['dashboard-income']] : [])]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      onClose();
    } catch (error) {
      toast.error('The booking was not cancelled', messageOf(error));
      void preview.refetch();
    } finally {
      submitting.current = false;
    }
  };

  return (
    <Modal
      open
      title={`Cancel booking #${code}?`}
      description="Choose who requested the cancellation and review any wallet or earnings adjustments."
      onClose={onClose}
      busy={run.isPending}
      footer={
        <div className={styles.cancelActions}>
          <Button variant="secondary" onClick={onClose} disabled={run.isPending}>
            Keep the booking
          </Button>
          <Button variant="danger" onClick={() => void submit()} loading={run.isPending} disabled={!ready}>
            Cancel booking
          </Button>
        </div>
      }
    >
      <div className={danger.body}>
        <fieldset className={styles.sideChoice} aria-describedby={sideError ? 'cancel-only-side-error' : undefined}>
          <legend>
            On whose behalf?
            {chosenSide ? <InfoTip className={styles.cancelRequesterTip} label={`What cancelling ${chosenSide.label.toLowerCase()} records`} text={chosenSide.rule} /> : null}
          </legend>
          <div role="radiogroup" aria-label="On whose behalf" className={styles.sideToggle}>
            {SIDES.map((s, index) => (
              <label
                key={s.value}
                className={[styles.sideToggleOption, styles.cancelRequester, side === s.value ? styles.sideToggleOn : ''].filter(Boolean).join(' ')}
              >
                <input ref={index === 0 ? sideField : undefined} type="radio" name="cancel-requester" checked={side === s.value} onChange={() => setSide(s.value)} />
                {s.label}
              </label>
            ))}
          </div>
          {sideError ? (
            <p id="cancel-only-side-error" className={styles.fieldError} role="alert">
              {sideError}
            </p>
          ) : null}
        </fieldset>

        {preview.error ? <ErrorState error={preview.error} onRetry={() => void preview.refetch()} compact /> : null}
        {!p && !preview.error ? <PawLoader layout="section" label="Reading the booking…" /> : null}

        {p ? (
          <>
            <fieldset className={styles.settlementChoices} disabled={run.isPending}>
              <legend>Automatic settlement</legend>
              {SETTLEMENTS.map(({ value, label, description }) => (
                <label className={styles.settlementChoice} key={value}>
                  <input
                    type="radio"
                    name="cancel-settlement"
                    checked={mode === value}
                    disabled={value !== 'none' && !p.settlement_quotes?.[value]}
                    onChange={() => setMode(value)}
                    aria-label={label}
                    aria-describedby={'settlement-' + value}
                  />
                  <span><strong>{label}</strong><small id={'settlement-' + value}>{description}</small></span>
                </label>
              ))}
            </fieldset>
            <ul className={styles.cancelTargets}>
              {p.bookings.map((b) => (
                <li key={b.id}>
                  <div className={styles.targetHead}>
                    <strong>#{b.code}</strong>
                    {b.role === 'friend' ? <Badge tone="info">Friend’s booking</Badge> : null}
                    <Badge tone="neutral">{b.status_label}</Badge>
                    {b.completed ? <Badge tone="warning">Completed visit</Badge> : null}
                  </div>
                  <p className={styles.whoSub}>
                    Space time {formatDay(b.date)} · {visitTime(b.from)} – {visitTime(b.to)} · {b.guest_name || 'Unknown guest'} · {b.space_name}
                  </p>
                  {b.wallet_credit_cents === null && <p className={styles.settlementNote}>{b.guest_credit_note}</p>}
                  {b.host_debit_cents === null && b.host_debit_note !== b.guest_credit_note && <p className={styles.settlementNote}>{b.host_debit_note}</p>}
                  {mode !== 'none' && (
                    <dl className={styles.settlementAmounts}>
                      <div>
                        <dt>Guest wallet credit{b.guest_credit_note && <small className={styles.settlementNote}>{b.guest_credit_note}</small>}</dt>
                        <dd>{formatMoney(b.wallet_credit_cents)}</dd>
                      </div>
                      {(b.gift_card_cents ?? 0) > 0 || b.gift_card_note ? (
                        <div>
                          <dt>Back onto the gift card{b.gift_card_note && <small className={styles.settlementNote}>{b.gift_card_note}</small>}</dt>
                          <dd>{formatMoney(b.gift_card_cents ?? 0)}</dd>
                        </div>
                      ) : null}
                      {mode === 'host_debit_guest_credit' && (
                        <div>
                          <dt>Host earnings debit{b.host_debit_note && <small className={styles.settlementNote}>{b.host_debit_note}</small>}</dt>
                          <dd>{formatMoney(b.host_debit_cents)}</dd>
                        </div>
                      )}
                    </dl>
                  )}
                  {b.completed ? <p className={styles.whoSub}>This visit already completed, so its own history row becomes the cancellation.</p> : null}
                </li>
              ))}
            </ul>

            {p.emails_to?.length ? (
              <p className={styles.whoSub}>
                {p.emails_blocked
                  ? 'Sending is switched off, so the guest and the host will not be emailed.'
                  : 'The guest and the host will each be emailed that the booking is cancelled.'}
              </p>
            ) : null}

            <Field
              label="Reason"
              required
              hint={`${reason.trim().length} of ${REASON_MAX} characters. Kept on the booking and in the logs.`}
              error={tried || reason ? reasonError ?? undefined : undefined}
            >
              {({ id, describedBy, invalid }) => (
                <textarea
                  ref={reasonField}
                  id={id}
                  className={textareaClassName}
                  maxLength={REASON_MAX}
                  rows={2}
                  value={reason}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  onChange={(e) => setReason(e.target.value)}
                />
              )}
            </Field>

          </>
        ) : null}
      </div>
    </Modal>
  );
}
