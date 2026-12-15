import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { calendarPosition } from '@/components/common/calendarPosition';
import { useMutation } from '@tanstack/react-query';
import { Info, Clock, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { identityApi, isCodeRequired } from './api';
import type { CodeRequired } from './api';
import { IdentityAccessDialog } from './IdentityAccessDialog';
import { useIdentityAccess } from './useIdentityAccess';
import styles from './IdentityAccess.module.css';

/** Shows the access explanation without changing the height of the status bar. */
function AccessInformation({ text }: { text: string }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const pinned = useRef(false);
  const leave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const cancelLeave = () => clearTimeout(leave.current);
  const show = () => { cancelLeave(); setOpen(true); };
  const close = useCallback(() => { clearTimeout(leave.current); pinned.current = false; setOpen(false); }, []);
  const onLeave = () => { cancelLeave(); if (!pinned.current) leave.current = setTimeout(() => setOpen(false), 180); };
  useEffect(() => () => clearTimeout(leave.current), []);
  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      if (!tip.current || !trigger.current) return;
      const coords = calendarPosition(trigger.current.getBoundingClientRect(), tip.current);
      Object.assign(tip.current.style, { top: coords.top + 'px', left: coords.left + 'px' });
    };
    const outside = (e: PointerEvent) => { if (!trigger.current?.contains(e.target as Node) && !tip.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    position();
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [open, close]);
  return <>
    <button type="button" className={styles.infoButton} ref={trigger} aria-label="About real details" aria-describedby={open ? id : undefined}
      onMouseEnter={show} onMouseLeave={onLeave} onFocus={show} onBlur={close}
      onClick={() => { if (pinned.current) close(); else { pinned.current = true; show(); } }}>
      <Info size={17} aria-hidden="true" />
    </button>
    {open && createPortal(<div role="tooltip" id={id} ref={tip} className={styles.accessTip} onMouseEnter={cancelLeave} onMouseLeave={onLeave}>{text}</div>, trigger.current?.closest('[aria-modal="true"]') ?? document.body)}
  </>;
}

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
 * Owner, 4 Dec 2026 (replacing the 26 Nov rule that kept lists masked): once the
 * code is entered real details show everywhere - each record's own page, every
 * list and every filter's picker - until the window ends; only downloaded files
 * (exports) stay masked, because a file cannot expire. The bar sits on a record's
 * own page (and in the payout dialogs), where the code is entered.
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
      toast.success('Real details are shown', `For the next ${result.reveal_minutes} minutes - in lists and filters too.`);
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
        <div className={styles.barText}>
          <span className={styles.barTitle}>{access.revealed ? 'Real details are shown' : 'Real details are hidden'}</span>
          <AccessInformation text={access.revealed
            ? 'Email addresses, mobile numbers, surnames, bank details and coupon and gift card codes are shown in full everywhere - on each record’s own page, in lists and in filters. Downloaded files (exports) stay masked. The clock starts again each time a record is opened, and stops when you sign out.'
            : 'Email addresses, mobile numbers, surnames, bank details and coupon and gift card codes are masked. Enter your access code once to see them in full everywhere - records, lists and filters - for 30 minutes. Downloaded files (exports) always stay masked.'} />
        </div>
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
            <Button aria-label="Hide again" variant="secondary" icon={<EyeOff size={16} aria-hidden="true" />} onClick={access.hide} loading={access.hiding}>
              <span className={styles.fullAction}>Hide again</span><span className={styles.shortAction} aria-hidden="true">Hide</span>
            </Button>
          ) : (
            <Button aria-label="Show real details" variant="secondary" icon={<Eye size={16} aria-hidden="true" />} onClick={() => start.mutate()} loading={start.isPending}>
              <span className={styles.fullAction}>Show real details</span><span className={styles.shortAction} aria-hidden="true">Show</span>
            </Button>
          )}
        </div>
      </section>

      <IdentityAccessDialog challenge={challenge} onClose={() => setChallenge(null)} onUnlocked={access.onUnlocked} />
    </>
  );
}
