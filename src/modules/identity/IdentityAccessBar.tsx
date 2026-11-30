import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Clock, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { identityApi, isCodeRequired } from './api';
import type { CodeRequired } from './api';
import { IdentityAccessDialog } from './IdentityAccessDialog';
import { useIdentityAccess } from './useIdentityAccess';
import styles from './IdentityAccess.module.css';

/**
 * The line at the top of any screen that is hiding real contact details, with
 * the button that asks for the access code — and, once the window is open, the
 * way to hide them again.
 *
 * CHANGE-2832 (owner): it reads exactly the same on every screen, so an admin
 * learns it once; the code is asked for ONCE and then every record is open for
 * the 30 minutes; and pressing the button asks the server first (the paw loader
 * shows while it does) — the popup appears only when a code really is needed.
 * If the window is already open, nothing is sent and the values simply appear.
 *
 * Owner, 26 Nov 2026: lists, exports and pickers stay masked even after the code,
 * as in myAdmin, so the bar sits on a record's own page (and in the payout
 * dialogs), never on a list.
 */
export function IdentityAccessBar() {
  const access = useIdentityAccess();
  const [challenge, setChallenge] = useState<CodeRequired | null>(null);

  const start = useMutation({
    mutationFn: identityApi.start,
    onSuccess: (result) => {
      if (isCodeRequired(result)) {
        setChallenge(result);
        return;
      }
      /* Already open for this session - nothing was sent, exactly as the old admin behaves. */
      access.onUnlocked(result);
      toast.success('Real details are shown', `For the next ${result.reveal_minutes} minutes, on each record's own page.`);
    },
    onError: (error) => toast.error('Could not ask for your code', messageOf(error)),
  });

  /* Until the first answer arrives, neither state is known - say nothing. */
  if (access.loading) return null;

  return (
    <>
      <section className={styles.bar} aria-label="Access to real customer details">
        <span className={styles.barIcon} aria-hidden="true">
          {access.revealed ? <Eye size={18} /> : <ShieldCheck size={18} />}
        </span>
        <p className={styles.barText}>
          <span className={styles.barTitle}>{access.revealed ? 'Real details are shown' : 'Real details are hidden'}</span>
          {access.revealed
            ? 'Email addresses, mobile numbers, surnames and bank details are shown in full on each record’s own page. Lists and exports stay masked, as in myAdmin. The clock starts again each time a record is opened, and stops when you sign out.'
            : 'Email addresses, mobile numbers, surnames and bank details are masked. Enter your access code once to see them on each record’s own page for 30 minutes. Lists and exports always stay masked, as in myAdmin.'}
        </p>
        <div className={styles.barActions}>
          {access.revealed ? (
            <span
              className={`${styles.clock} ${access.secondsLeft <= 60 ? styles.clockLow : ''}`}
              role="timer"
              aria-live="off"
              aria-label={`Real details hide again in ${access.countdown} minutes`}
            >
              <Clock size={15} aria-hidden="true" />
              <span className={styles.clockTime}>{access.countdown}</span>
            </span>
          ) : null}
          {access.revealed ? (
            <Button variant="secondary" icon={<EyeOff size={16} aria-hidden="true" />} onClick={access.hide} loading={access.hiding}>
              Hide again
            </Button>
          ) : (
            <Button variant="primary" icon={<Eye size={16} aria-hidden="true" />} onClick={() => start.mutate()} loading={start.isPending}>
              Show real details
            </Button>
          )}
        </div>
      </section>

      <IdentityAccessDialog challenge={challenge} onClose={() => setChallenge(null)} onUnlocked={access.onUnlocked} />
    </>
  );
}
