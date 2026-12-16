import { PawLoader } from '@/components/common/PawLoader';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Info, TriangleAlert } from 'lucide-react';
import { Button, Field, inputClassName, textareaClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { IdentityAccessBar, identityKeys, useIdentityAccess } from '@/modules/identity';
import { formatMoney, formatWallClock } from '@/lib/format';
import danger from '@/components/common/DangerDialog.module.css';
import styles from '../bookings/Bookings.module.css';
import fin from './Finance.module.css';
import { financeApi, financeKeys } from './api';
import type { ManyPaidResult, PaidResult } from './api';

const NO_ANGLE = /[<>]/;
/* Owner, 26 Nov 2026: Mark as paid asks for the access code first - the invoice it makes needs the host's real name. */
const CODE_FIRST = 'Enter your access code first: the invoice needs the host’s real name.';

/** One host's month, as the list or the month page shows it. */
export interface PayoutTarget {
  hostId: number;
  name: string;
  month: number;
  year: number;
  label: string;
  amountCents: number;
  creditsCents: number;
  debitsCents: number;
  fingerprint: string;
  bankChangedAt?: string | null;
}

const useRefresh = () => {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: financeKeys.all });
};

const outcomeLines = (r: PaidResult) => [
  r.invoice.made ? `Invoice generated: ${r.invoice.name}.` : `The invoice could not be generated: ${r.invoice.reason}`,
  r.email.sent ? 'The host has been emailed.' : r.email.blocked ? 'No email was sent: sending is switched off on this server.' : r.email.skipped ? 'No email: nothing was transferred.' : 'The email could not be sent.',
];

/** The host's real bank details, to pay into. Loading them is recorded in the activity log. */
export function BankBox({ hostId }: { hostId: number }) {
  const queryClient = useQueryClient();
  const bank = useQuery({ queryKey: ['finance', 'bank', hostId], queryFn: () => financeApi.bank(hostId), staleTime: 60_000 });
  const locked = bank.error instanceof ApiError && bank.error.type === 'identity_locked';
  /* The server ended the window before this screen knew (it can restart): ask it, so the code is offered again. */
  useEffect(() => {
    if (locked) void queryClient.invalidateQueries({ queryKey: identityKeys.access });
  }, [locked, queryClient]);
  if (bank.isPending) return <PawLoader layout="section" label="Loading the bank account…" />;
  /* CHANGE-2820 - the access code has not been entered: offer it rather than an error. */
  if (locked) return <IdentityAccessBar />;
  if (bank.error) return <p className={styles.notice} role="status">{messageOf(bank.error)}</p>;
  const rows = bank.data.rows;
  if (!rows.length) return <p className={styles.notice} role="status">{bank.data.notice || 'No bank account on file.'}</p>;
  return (
    <ul className={fin.banks}>
      {rows.map((a) => (
        <li key={a.id} className={fin.bank}>
          <span className={fin.bankHead}>{a.is_default ? 'Default account' : 'Other account'}</span>
          {a.state === 'ok' ? (
            <dl className={fin.bankFacts}>
              <div>
                <dt>Account name</dt>
                <dd>{a.account_holder_name || '—'}</dd>
              </div>
              <div>
                <dt>Bank</dt>
                <dd>{a.bank_name || '—'}</dd>
              </div>
              <div>
                <dt>BSB</dt>
                <dd className={fin.mono}>{a.bsb_code || '—'}</dd>
              </div>
              <div>
                <dt>Account number</dt>
                <dd className={fin.mono}>{a.account_number || '—'}</dd>
              </div>
            </dl>
          ) : (
            <span className={styles.whoSub}>{a.state === 'missing' ? 'The details are missing in the sign-in service.' : 'The details could not be read.'}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * "Mark as paid" for one host's month. The team transfers the money by bank first;
 * this records it, makes the invoice and emails the host (behind the switch).
 */
export function MarkPaidDialog({ target, onClose }: { target: PayoutTarget | null; onClose: () => void }) {
  const refresh = useRefresh();
  const access = useIdentityAccess();
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [done, setDone] = useState(false);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    setReference('');
    setNote('');
    setDone(false);
    setTried(false);
  }, [target]);
  const save = useMutation({ mutationFn: (t: PayoutTarget) => financeApi.markPaid(t.hostId, { month: t.month, year: t.year, fingerprint: t.fingerprint, transferred: true, reference: reference.trim(), note: note.trim() }) });
  if (!target) return null;
  const nothing = target.amountCents === 0;
  const referenceError = reference.trim().length > 50 ? 'The reference can be up to 50 characters.' : NO_ANGLE.test(reference) ? 'The reference can’t contain < or >.' : null;
  const noteError = note.trim().length > 500 ? 'The note can be up to 500 characters.' : NO_ANGLE.test(note) ? 'The note can’t contain < or >.' : null;
  const confirmError = !done ? (nothing ? 'Tick the box to settle the month.' : 'Tick the box to confirm the money has been transferred.') : null;
  const codeError = access.revealed ? null : CODE_FIRST;

  const submit = async () => {
    setTried(true);
    if (referenceError || noteError || confirmError || codeError) return;
    try {
      const r = await save.mutateAsync(target);
      toast.success(nothing ? `${target.label} settled for ${target.name}` : `${formatMoney(r.amount_cents)} paid to ${target.name}`, outcomeLines(r).join(' '));
      refresh();
      onClose();
    } catch (error) {
      toast.error('It was not marked as paid', messageOf(error));
      refresh();
    }
  };

  return (
    <Modal
      open
      size="lg"
      title={nothing ? `Settle ${target.label} for ${target.name}` : `Mark ${formatMoney(target.amountCents)} as paid to ${target.name}`}
      description={nothing ? 'The debits are as large as the credits: nothing is transferred, the month is settled.' : `${target.label}: transfer the money by bank first, then record it here.`}
      onClose={onClose}
      busy={save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Not yet
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={save.isPending}>
            {nothing ? 'Settle the month' : 'Mark as paid'}
          </Button>
        </>
      }
    >
      <div className={danger.body}>
        {access.revealed ? null : <IdentityAccessBar />}
        <div className={fin.sumRow}>
          <span>
            Credits <strong>{formatMoney(target.creditsCents)}</strong>
          </span>
          <span>
            Debits <strong>{formatMoney(target.debitsCents)}</strong>
          </span>
          <span>
            To pay <strong>{formatMoney(target.amountCents)}</strong>
          </span>
        </div>
        {target.bankChangedAt ? (
          <p className={fin.warn} role="status">
            <TriangleAlert size={16} aria-hidden="true" /> The bank details were changed on {formatWallClock(target.bankChangedAt)}. Check them with the host before you pay.
          </p>
        ) : null}
        {nothing || !access.revealed ? null : <BankBox hostId={target.hostId} />}
        <Field label="Transfer reference (optional)" hint="The bank transfer's own reference, up to 50 characters. Kept in the activity log." error={tried ? referenceError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => <input id={id} className={inputClassName} value={reference} maxLength={60} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setReference(e.target.value)} />}
        </Field>
        <Field label="Note (optional)" hint={`${note.trim().length} of 500 characters.`} error={tried ? noteError ?? undefined : undefined}>
          {({ id, describedBy, invalid }) => <textarea id={id} className={textareaClassName} rows={2} value={note} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <label className={styles.checkRow}>
          <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} aria-invalid={tried && Boolean(confirmError)} />
          <span>{nothing ? `Settle ${target.label} with nothing to transfer.` : `I have transferred ${formatMoney(target.amountCents)} to this account.`}</span>
        </label>
        {tried && (confirmError || codeError) ? (
          <p className={fin.error} role="alert">
            {confirmError || codeError}
          </p>
        ) : null}
        <div className={danger.steps}>
          <p className={danger.stepsTitle}>
            <Info size={16} aria-hidden="true" /> What happens
          </p>
          <ol>
            <li>The month’s {target.label} rows are marked paid with today’s date.</li>
            {nothing ? <li>No payout line is written: there is nothing to transfer.</li> : <li>The host’s ledger gets “Sniffspace transferred balance to your bank account”, {formatMoney(target.amountCents)}.</li>}
            <li>The {target.label} invoice is generated (the old admin’s design, same file name).</li>
            {nothing ? null : <li>The host gets the payout email, unless sending is switched off on this server.</li>}
          </ol>
        </div>
      </div>
    </Modal>
  );
}

/** "Mark selected as paid": the same action for each chosen host, one after another; each stands alone. */
export function MarkManyPaidDialog({ targets, month, year, label, onClose, onDone }: { targets: PayoutTarget[] | null; month: number; year: number; label: string; onClose: () => void; onDone: () => void }) {
  const refresh = useRefresh();
  const access = useIdentityAccess();
  const [done, setDone] = useState(false);
  const [reference, setReference] = useState('');
  const [tried, setTried] = useState(false);
  const [result, setResult] = useState<ManyPaidResult | null>(null);
  useEffect(() => {
    setDone(false);
    setReference('');
    setTried(false);
    setResult(null);
  }, [targets]);
  const save = useMutation({
    mutationFn: (list: PayoutTarget[]) => financeApi.markPaidMany({ month, year, transferred: true, hosts: list.map((t) => ({ id: t.hostId, fingerprint: t.fingerprint })), reference: reference.trim(), note: '' }),
  });
  if (!targets) return null;
  const total = targets.reduce((n, t) => n + t.amountCents, 0);
  const referenceError = reference.trim().length > 50 ? 'The reference can be up to 50 characters.' : NO_ANGLE.test(reference) ? 'The reference can’t contain < or >.' : null;

  const submit = async () => {
    setTried(true);
    if (!done || referenceError || !access.revealed) return;
    try {
      const r = await save.mutateAsync(targets);
      setResult(r);
      refresh();
      onDone();
      if (r.not_changed === 0) {
        toast.success(`${r.paid} host${r.paid === 1 ? '' : 's'} marked as paid`, `${formatMoney(r.amount_cents)} for ${label}. Invoices are generated.`);
        onClose();
      }
    } catch (error) {
      toast.error('Nothing was marked as paid', messageOf(error));
      refresh();
    }
  };

  const nameOf = (id: number) => targets.find((t) => t.hostId === id)?.name || `Host ${id}`;
  return (
    <Modal
      open
      size="lg"
      title={result ? `${result.paid} of ${targets.length} hosts marked as paid` : `Mark ${targets.length} hosts as paid`}
      description={result ? 'The others were not changed - each one says why.' : `${label}: ${formatMoney(total)} in total. Transfer each amount by bank first.`}
      onClose={onClose}
      busy={save.isPending}
      footer={
        result ? (
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
              Not yet
            </Button>
            <Button variant="primary" onClick={() => void submit()} loading={save.isPending}>
              Mark {targets.length} as paid
            </Button>
          </>
        )
      }
    >
      <div className={danger.body}>
        {result || access.revealed ? null : <IdentityAccessBar />}
        <ul className={styles.ledger}>
          {targets.map((t) => {
            const r = result?.results.find((x) => x.host_id === t.hostId);
            return (
              <li key={t.hostId}>
                <span>
                  <strong>{t.name}</strong>
                  {r ? <span className={r.status === 'paid' ? fin.ok : fin.error}>{r.message}</span> : null}
                </span>
                <span className={styles.credit}>{formatMoney(t.amountCents)}</span>
              </li>
            );
          })}
        </ul>
        {result ? null : (
          <>
            <Field label="Transfer reference (optional)" hint="The same reference is kept for every host in the activity log." error={tried ? referenceError ?? undefined : undefined}>
              {({ id, describedBy, invalid }) => <input id={id} className={inputClassName} value={reference} maxLength={60} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setReference(e.target.value)} />}
            </Field>
            <label className={styles.checkRow}>
              <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} aria-invalid={tried && !done} />
              <span>I have transferred each of these amounts to the host’s account.</span>
            </label>
            {tried && !done ? (
              <p className={fin.error} role="alert">
                Tick the box to confirm the money has been transferred.
              </p>
            ) : tried && !access.revealed ? (
              <p className={fin.error} role="alert">
                {CODE_FIRST}
              </p>
            ) : null}
          </>
        )}
        {result && result.not_changed ? <p className={fin.muted}>Hosts not changed: {result.results.filter((r) => r.status !== 'paid').map((r) => nameOf(r.host_id)).join(', ')}.</p> : null}
      </div>
    </Modal>
  );
}
