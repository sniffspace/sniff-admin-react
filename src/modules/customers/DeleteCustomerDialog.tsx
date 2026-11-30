import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CircleCheck, Info } from 'lucide-react';
import type { Id } from '@/types';
import { Button } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { PawLoader } from '@/components/common/PawLoader';
import { ErrorState } from '@/components/common/States';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatDay, formatSiteDay, formatNumber } from '@/lib/format';
import { customerKeys, customersApi } from './api';
import type { DeleteMode, DeletionPreview } from './api';
import styles from './Customers.module.css';

export interface DeleteCustomerDialogProps {
  open: boolean;
  customerId: Id;
  name: string;
  onClose: () => void;
  /** After a successful delete (the page refreshes the record). */
  onDeleted?: () => void;
}

const WORD = 'DELETE';
const plural = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;
const addDays = (days: number) => formatSiteDay(new Date(Date.now() + days * 86400000));

function Blockers({ preview }: { preview: DeletionPreview }) {
  const { bookings, wallet_cents: wallet } = preview.blockers;
  return (
    <div className={styles.blockers} role="alert">
      <p className={styles.blockersTitle}>
        <Ban size={18} aria-hidden="true" /> This account cannot be deleted yet
      </p>
      {bookings.length ? (
        <>
          <p>
            It has {plural(bookings.length, 'upcoming booking')}. Cancel {bookings.length === 1 ? 'it' : 'them'} in Bookings (or wait until{' '}
            {bookings.length === 1 ? 'it is' : 'they are'} completed), then come back.
          </p>
          <ul className={styles.blockerList}>
            {bookings.map((b) => (
              <li key={b.booking_id}>
                Booking #{b.booking_id} · {formatDay(b.date)}
                {b.checkin_time ? ` at ${b.checkin_time} (space time)` : ''} · {b.space_name || 'a space'} · as the {b.role}
                {b.other_party ? ` (with ${b.other_party})` : ''}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {wallet > 0 ? <p>As a host they have an unpaid wallet balance of ${(wallet / 100).toFixed(2)}. Pay it out in Finance first.</p> : null}
    </div>
  );
}

/**
 * Deleting a customer the app's own way, with every consequence spelt out.
 * Two speeds: keep the data for the grace days (restorable), or hand the account
 * to the app's next clean-up now. Typing DELETE confirms, as everywhere in the admin.
 */
export function DeleteCustomerDialog({ open, customerId, name, onClose, onDeleted }: DeleteCustomerDialogProps) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<DeleteMode>('grace');
  const [typed, setTyped] = useState('');

  const preview = useQuery({
    queryKey: customerKeys.deletion(customerId),
    queryFn: ({ signal }) => customersApi.deletion(customerId, signal),
    enabled: open,
    staleTime: 0,
  });

  useEffect(() => {
    if (!open) return;
    setTyped('');
    setMode('grace');
  }, [open]);
  useEffect(() => {
    if (preview.data?.state === 'scheduled') setMode('now');
  }, [preview.data?.state]);

  const remove = useMutation({
    mutationFn: () => customersApi.remove(customerId, mode),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: customerKeys.all }),
  });

  const p = preview.data;
  const scheduled = p?.state === 'scheduled';
  const matches = typed.trim() === WORD;

  const confirm = async () => {
    try {
      const result = await remove.mutateAsync();
      toast.success(
        `${name} is deleted`,
        mode === 'now' ? 'Signed out now. The app’s next clean-up run removes the data for good.' : `Signed out now. You can restore the account until ${formatDay(result.removal_day)}.`,
      );
      onClose();
      onDeleted?.();
    } catch (error) {
      toast.error('The account was not deleted', messageOf(error));
      void preview.refetch();
    }
  };

  return (
    <Modal
      open={open}
      title={scheduled ? `Remove ${name} for good now?` : `Delete ${name}?`}
      description="Read what happens before you confirm."
      onClose={onClose}
      busy={remove.isPending}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={remove.isPending}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void confirm()} loading={remove.isPending} disabled={!p || !p.can_delete || !matches}>
            {mode === 'now' ? 'Delete now' : `Delete (restorable for ${p ? p.grace_days : 7} days)`}
          </Button>
        </>
      }
    >
      {preview.error ? <ErrorState error={preview.error} onRetry={() => void preview.refetch()} /> : null}
      {!p && !preview.error ? <PawLoader layout="section" label="Checking bookings and wallet…" /> : null}
      {p && p.state === 'purged' ? <p className={styles.notice}>This account has already been removed for good.</p> : null}
      {p && p.state !== 'purged' ? (
        <div className={styles.deleteBody}>
          {!p.can_delete ? <Blockers preview={p} /> : null}

          {scheduled ? (
            <p className={styles.notice}>
              This account is already deleted and is due to be removed for good on {formatDay(p.removal_day)}. You can bring that forward to now, or close this and use
              Restore instead.
            </p>
          ) : (
            <fieldset className={styles.modes}>
              <legend>How should it be deleted?</legend>
              <label htmlFor="delete-mode-grace" className={`${styles.mode} ${mode === 'grace' ? styles.modeOn : ''}`}>
                <input id="delete-mode-grace" type="radio" name="delete-mode" value="grace" checked={mode === 'grace'} onChange={() => setMode('grace')} />
                <span>
                  <strong>Delete, keep the data for {plural(p.grace_days, 'day')}</strong> (recommended)
                  <span>The same as when a customer deletes their own account in the app. Until {addDays(p.grace_days)} you can restore it here.</span>
                </span>
              </label>
              <label htmlFor="delete-mode-now" className={`${styles.mode} ${mode === 'now' ? styles.modeOn : ''}`}>
                <input id="delete-mode-now" type="radio" name="delete-mode" value="now" checked={mode === 'now'} onChange={() => setMode('now')} />
                <span>
                  <strong>Delete now</strong> (no waiting days)
                  <span>The app’s next clean-up run (usually within a day) removes the data, and after that it cannot be restored.</span>
                </span>
              </label>
            </fieldset>
          )}

          <div className={styles.steps}>
            <p className={styles.stepsTitle}>
              <Info size={16} aria-hidden="true" /> What happens
            </p>
            <ol>
              <li>Straight away: they are signed out of the app on every device and cannot sign in again.</li>
              <li>
                {mode === 'now'
                  ? 'At the next clean-up run: their name, email and photo are cleared, and their'
                  : `After ${plural(p.grace_days, 'day')}: their name, email and photo are cleared, and their`}{' '}
                {plural(p.will_remove.dogs, 'dog')}, {plural(p.will_remove.spaces, 'space')}, saved devices and bank details are removed.
              </li>
              <li>Their bookings, payments and reviews stay, so the records and other people’s history stay complete.</li>
              <li>The admin sends nothing: no email, text or push. Their reminder messages about the deletion are switched off.</li>
              <li>When the app’s clean-up removes the data, the app itself emails them that the account was deleted.</li>
            </ol>
          </div>

          {p.can_delete ? (
            <label className={styles.typeConfirm}>
              Type <strong>{WORD}</strong> (in capitals) to confirm
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} aria-invalid={typed !== '' && !matches} />
              {matches ? (
                <span className={styles.typeOk}>
                  <CircleCheck size={14} aria-hidden="true" /> Ready
                </span>
              ) : null}
            </label>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
