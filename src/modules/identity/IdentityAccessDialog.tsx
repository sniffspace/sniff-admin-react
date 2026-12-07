import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { Button, Field, inputClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { identityApi } from './api';
import type { AccessState, CodeRequired } from './api';
import styles from './IdentityAccess.module.css';

export interface IdentityAccessDialogProps {
  /** The code the server has just sent; null = the popup is closed. */
  challenge: CodeRequired | null;
  onClose: () => void;
  /** The window is open: swap masked values for real ones. */
  onUnlocked: (state: AccessState) => void;
}

const CODE_LENGTH = 6;
const digitsOnly = (value: string) => value.replace(/[^0-9]/g, '').slice(0, CODE_LENGTH);
const seconds = (value: number) => `${Math.max(0, Math.round(value))} second${Math.round(value) === 1 ? '' : 's'}`;

/**
 * The old admin's access-code popup, rebuilt.
 *
 * It opens once the server has sent a code to the signed-in admin's own
 * address (the bar asks for it first, so the popup never waits on a request).
 * The code is good for 90 seconds; a new one can be asked for after 30.
 * Entering it correctly shows real details for the next half hour, on every
 * screen, until the admin signs out or hides them again.
 */
export function IdentityAccessDialog({ challenge: sent, onClose, onUnlocked }: IdentityAccessDialogProps) {
  const open = sent !== null;
  const [challenge, setChallenge] = useState<CodeRequired | null>(sent);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [expiresIn, setExpiresIn] = useState(0);
  const [resendIn, setResendIn] = useState(0);

  const verify = useMutation({
    mutationFn: (value: string) => identityApi.verify(challenge?.challenge_id ?? '', value),
    onSuccess: (state) => {
      toast.success('Real details are shown', `For the next ${state.reveal_minutes} minutes - in lists and filters too.`);
      onUnlocked(state);
      onClose();
    },
    onError: (e) => {
      setError(messageOf(e));
      setCode('');
    },
  });

  const resend = useMutation({
    mutationFn: () => identityApi.resend(challenge?.challenge_id ?? ''),
    onSuccess: (result) => {
      setChallenge(result);
      setCode('');
      setError('');
      setExpiresIn(result.expires_in_seconds);
      setResendIn(result.resend_after_seconds);
    },
    onError: (e) => setError(messageOf(e)),
  });

  /* A new code from the bar fills the popup; closing forgets everything. */
  useEffect(() => {
    setChallenge(sent);
    setCode('');
    setError('');
    setExpiresIn(sent ? sent.expires_in_seconds : 0);
    setResendIn(sent ? sent.resend_after_seconds : 0);
  }, [sent]);

  /* Two plain countdowns: how long this code lasts, and when a new one may be asked for. */
  useEffect(() => {
    if (!open || !challenge) return;
    const tick = window.setInterval(() => {
      setExpiresIn((value) => (value > 0 ? value - 1 : 0));
      setResendIn((value) => (value > 0 ? value - 1 : 0));
    }, 1000);
    return () => window.clearInterval(tick);
  }, [open, challenge]);

  const busy = verify.isPending || resend.isPending;
  const submit = () => {
    if (code.length !== CODE_LENGTH) {
      setError('Please enter the 6-digit code.');
      toast.error('Check the code', 'Please enter the 6-digit code.');
      return;
    }
    verify.mutate(code);
  };

  return (
    <Modal
      open={open}
      title="Enter your access code"
      description={challenge ? `We have emailed a ${CODE_LENGTH}-digit code to ${challenge.masked_email}.` : ''}
      onClose={onClose}
      busy={verify.isPending}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={verify.isPending}>
            Cancel
          </Button>
          <Button variant="primary" icon={<ShieldCheck size={16} aria-hidden="true" />} onClick={submit} loading={verify.isPending} disabled={!challenge}>
            Unlock details
          </Button>
        </>
      }
    >
      <p className={styles.reason}>One code shows real details everywhere for 30 minutes - records, lists and filters. Downloaded files stay masked.</p>

      {challenge && !challenge.sent ? (
        <p className={styles.blocked} role="status">
          Sending is switched off on this server, so no email was sent. Ask an administrator for the code, or turn sending on.
        </p>
      ) : null}

      <Field label="6-digit code" error={error || undefined}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            className={`${inputClassName} ${styles.code}`}
            value={code}
            onChange={(event) => {
              setCode(digitsOnly(event.target.value));
              if (error) setError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={CODE_LENGTH}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            disabled={!challenge || verify.isPending}
          />
        )}
      </Field>

      <p className={styles.timer} role="status">
        {expiresIn > 0 ? `This code expires in ${seconds(expiresIn)}.` : 'This code has expired. Ask for a new one.'}
      </p>

      <p className={styles.resend}>
        {resendIn > 0 ? (
          <span className="text-muted">You can ask for a new code in {seconds(resendIn)}.</span>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => resend.mutate()} loading={resend.isPending} disabled={!challenge || busy}>
            Send a new code
          </Button>
        )}
      </p>
    </Modal>
  );
}
