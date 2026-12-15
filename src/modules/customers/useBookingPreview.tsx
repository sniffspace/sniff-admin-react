import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { formatNumber } from '@/lib/format';
import type { VisitRole } from './api';
import { UpcomingBookings, type Target } from './UpcomingBookings';
import css from './UserDirectory.module.css';

/**
 * Shares one preview between all rows so moving across a table never fans out reads.
 * @param enabled - Whether the administrator has booking access.
 * @returns A count renderer and the single active popover.
 */
export function useBookingPreview(enabled: boolean) {
  const [target, setTarget] = useState<Target | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dialogId = useId();
  const cancel = useCallback(() => clearTimeout(timeout.current), []);
  const close = useCallback(() => { cancel(); setTarget(null); }, [cancel]);
  const leave = () => {
    cancel();
    timeout.current = setTimeout(() => {
      if (!document.getElementById(dialogId)?.contains(document.activeElement)) close();
    }, 210);
  };
  useEffect(() => cancel, [cancel]);
  const count = (value: number | undefined, id: number, name: string, role: VisitRole, spaceId?: number) => {
    if (value == null) return '—';
    const label = value === 1 ? 'booking' : 'bookings';
    const inside = <><strong>{formatNumber(value)}</strong>{role === 'host' && <> <small>space {label}</small></>}</>;
    if (!enabled || value === 0) return <span className={css.count}>{inside}</span>;
    const current = target?.id === id && target.role === role && target.spaceId === spaceId;
    return (
      <button type="button" className={css.count} aria-haspopup="dialog" aria-expanded={current}
        aria-controls={current ? dialogId : undefined}
        aria-label={`${formatNumber(value)} ${role === 'host' ? 'space' : 'guest'} ${label} for ${name}. Show upcoming bookings`}
        onMouseEnter={event => {
          cancel();
          const anchor = event.currentTarget;
          if (!current) timeout.current = setTimeout(() => {
            if (anchor.isConnected) setTarget({ id, role, spaceId, anchor, name });
          }, 140);
        }}
        onMouseLeave={leave}
        onClick={event => {
          cancel();
          if (current && target.focus) close();
          else setTarget({ id, role, spaceId, name, anchor: event.currentTarget, focus: true });
        }}>
        {inside}
      </button>
    );
  };

  const popup = enabled && target && (
    <UpcomingBookings key={`${target.role}-${target.id}-${target.spaceId}`} target={target}
      dialogId={dialogId} close={close} onEnter={cancel} onLeave={leave} />
  );
  return { count, popup, close };
}
