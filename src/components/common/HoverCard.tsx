import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './HoverCard.module.css';

export interface HoverCardProps {
  /** What opens the card: the time, or the information icon. */
  children: ReactNode;
  /** What the card says. Worked out only while it is open. */
  content: ReactNode;
  /** Draws the trigger as an icon or inline text. */
  as?: 'text' | 'button';
  /** What the trigger is called, for a screen reader (needed for the button form). */
  label?: string;
  className?: string;
  cardClassName?: string;
}

interface Placement {
  top: number;
  left: number;
}

const GAP = 6;
const EDGE = 8;
/* Stands in for the card's size until it has been drawn once and measured. */
const GUESS = { width: 320, height: 240 };

/**
 * Where the card fits around what opened it: under it when there is room, over it
 * when there is not, and always inside the window - whatever the screen size, and
 * whatever the card is sitting inside (owner, 4 Dec 2026: it must never be cut off).
 *
 * @param {DOMRect} rect - Where the trigger is on screen.
 * @param {{width: number, height: number}} size - The card's own size.
 * @returns {Placement} The card's fixed position.
 */
export const placeCard = (rect: DOMRect, size: { width: number; height: number }): Placement => {
  const room = { width: window.innerWidth, height: window.innerHeight };
  const below = rect.bottom + GAP;
  const above = rect.top - size.height - GAP;
  const top = below + size.height + EDGE <= room.height || above < EDGE ? below : above;
  /* Centred on the trigger where it fits, pushed in at either edge, never off the side. */
  const wanted = rect.left + rect.width / 2 - size.width / 2;
  const left = Math.max(EDGE, Math.min(wanted, room.width - size.width - EDGE));
  return { top: Math.max(EDGE, Math.min(top, Math.max(EDGE, room.height - size.height - EDGE))), left };
};

/**
 * One hovering card for the whole admin: it opens on hover, on keyboard focus and
 * on a tap, closes on Escape, on a click away, and when the page moves under it,
 * and it is drawn in a portal so a table's own scrolling can never clip it.
 *
 * @param {HoverCardProps} props - The trigger, what the card says and how the trigger is drawn.
 * @returns {JSX.Element} The trigger, and the card while it is open.
 */
export function HoverCard({ children, content, as = 'text', label, className, cardClassName }: HoverCardProps) {
  const id = useId();
  const [place, setPlace] = useState<Placement | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const pinned = useRef(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const card = useRef<HTMLDivElement>(null);
  const open = place !== null;

  const cancelLeave = useCallback(() => clearTimeout(leaveTimer.current), []);
  const show = () => {
    cancelLeave();
    const rect = anchor.current?.getBoundingClientRect();
    if (rect) setPlace(placeCard(rect, card.current?.getBoundingClientRect() ?? GUESS));
  };
  const hide = useCallback(() => {
    cancelLeave();
    pinned.current = false;
    setPlace(null);
  }, [cancelLeave]);
  const leave = () => {
    cancelLeave();
    if (!pinned.current) leaveTimer.current = setTimeout(hide, 180);
  };
  useEffect(() => () => clearTimeout(leaveTimer.current), []);

  /* Once it is really on the page it is measured, so the card lands where it actually fits. */
  useLayoutEffect(() => {
    if (!open || !card.current || !anchor.current) return;
    const trigger = anchor.current;
    const panel = card.current;
    const position = () => {
      const box = panel.getBoundingClientRect();
      const next = placeCard(trigger.getBoundingClientRect(), box);
      setPlace(current => current && Math.abs(current.top - next.top) < 1 && Math.abs(current.left - next.left) < 1 ? current : next);
    };
    position();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(position) : null;
    observer?.observe(panel);
    observer?.observe(trigger);
    return () => observer?.disconnect();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        hide();
      }
    };
    const onAway = (e: Event) => {
      if (!anchor.current?.contains(e.target as Node) && !card.current?.contains(e.target as Node)) hide();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onAway);
    /* A page that scrolls under an open card would leave it stranded. */
    const origin = anchor.current?.getBoundingClientRect();
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && card.current?.contains(e.target)) return;
      const current = anchor.current?.getBoundingClientRect();
      if (origin && current && Math.abs(current.x - origin.x) < 1 && Math.abs(current.y - origin.y) < 1) return;
      hide();
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onAway);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', hide);
    };
  }, [open, hide]);

  const shared = {
    className: [styles.trigger, as === 'button' ? styles.iconTrigger : styles.textTrigger, className ?? ''].filter(Boolean).join(' '),
    'aria-describedby': open ? id : undefined,
    onMouseEnter: show,
    onMouseLeave: leave,
    onFocus: show,
    onBlur: hide,
  };

  return (
    <>
      <button {...shared} ref={anchor} type="button" aria-label={label}
        onClick={() => { if (pinned.current) hide(); else { pinned.current = true; show(); } }}>
        {children}
      </button>
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              id={id}
              role="tooltip"
              ref={card}
              onMouseEnter={cancelLeave}
              onMouseLeave={leave}
              className={[styles.card, cardClassName ?? ''].filter(Boolean).join(' ')}
              style={{ top: place.top, left: place.left }}
            >
              {content}
            </div>,
            anchor.current?.closest('[aria-modal="true"]') ?? document.body,
          )
        : null}
    </>
  );
}
