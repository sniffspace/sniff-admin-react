import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatNumber } from '@/lib/format';
import { messageOf } from '@/lib/http';
import { customerKeys, customersApi } from './api';
import type { VisitRole } from './api';
import css from './UserDirectory.module.css';

export interface Target {
  id: number;
  role: VisitRole;
  spaceId?: number;
  anchor: HTMLButtonElement;
  name: string;
  focus?: boolean;
}

interface PreviewProps {
  target: Target;
  dialogId: string;
  close: () => void;
  onEnter: () => void;
  onLeave: () => void;
}

/**
 * Shows only future visits for the selected user, role and optional space.
 * @param props - The selected count, focus target and pointer callbacks.
 * @returns A viewport-bound preview outside the scrollable table.
 */
export function UpcomingBookings({ target, dialogId, close, onEnter, onLeave }: PreviewProps) {
  const { anchor, id, role, spaceId, name, focus } = target;
  const [page, setPage] = useState(1);
  const panel = useRef<HTMLDivElement>(null);
  const visits = useQuery({
    queryKey: customerKeys.upcoming(id, role, page, spaceId),
    queryFn: ({ signal }) => customersApi.upcoming(id, role, page, spaceId, signal),
    staleTime: 10_000, gcTime: 30_000, retry: false,
  });
  const dismiss = useCallback(() => {
    close();
    anchor.focus({ preventScroll: true });
  }, [anchor, close]);

  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    const position = () => {
      if (!anchor.isConnected) return close();
      const rect = anchor.getBoundingClientRect();
      const w = element.offsetWidth;
      const h = element.offsetHeight;
      const upper = rect.top - h - 6;
      const lower = rect.bottom + 6;
      element.style.left = Math.max(8, Math.min(rect.left + (rect.width - w) / 2, window.innerWidth - w - 8)) + 'px';
      element.style.top = Math.max(8, lower + h < window.innerHeight - 8 ? lower : upper >= 8 ? upper : window.innerHeight - h - 8) + 'px';
    };
    position();
    if (focus) element.focus({ preventScroll: true });
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(position) : null;
    observer?.observe(element);
    // Touch browsers can dispatch a queued scroll after tapping an already stationary row.
    const openedAt = anchor.getBoundingClientRect();
    const outside = (event: Event) => {
      if (event.type === 'scroll') {
        const current = anchor.getBoundingClientRect();
        if (Math.abs(openedAt.x - current.x) < 1 && Math.abs(openedAt.y - current.y) < 1) return;
      }
      if (!element.contains(event.target as Node) && !anchor.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    window.addEventListener('resize', position);
    document.addEventListener('scroll', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [anchor, close, dismiss, focus]);

  const { data, isPending, error } = visits;
  return createPortal(
    <div ref={panel} role="dialog" tabIndex={-1} className={css.popup} id={dialogId} aria-labelledby={dialogId + '-title'}
      onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <div className={css.popupTitle}>
        <CalendarDays size={18} aria-hidden="true" />
        <strong id={dialogId + '-title'}>Upcoming bookings{data ? ` (${formatNumber(data.total)})` : ''}</strong>
        <button type="button" onClick={dismiss} aria-label="Close bookings"><X size={16} /></button>
      </div>
      <p>{name} · {role === 'host' ? 'Host space' : 'Guest'} · Space local time</p>
      <div aria-live="polite">
        {isPending ? <p role="status">Loading bookings…</p> : error ? (
          <div role="alert"><p>{messageOf(error)}</p>
            <button type="button" onClick={() => void visits.refetch()}>Try again</button>
          </div>
        ) : !data?.rows.length ? <p>No upcoming bookings.</p> : data.rows.map(visit => (
          <Link key={visit.id} className={css.visit} to={`/bookings/${visit.id}`}>
            <span><b>#{visit.booking_id || visit.id}</b> {visit.space_name || `Space ${visit.space_id}`}</span>
            <small>{visit.start_local} – {visit.end_local} {visit.time_zone}</small>
          </Link>
        ))}
      </div>
      {(page > 1 || (data?.total_pages ?? 1) > 1) && <div className={css.previewPages}>
        <button type="button" aria-label="Previous bookings" disabled={page === 1 || isPending}
          onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
        <span>Page {page}{data && ` of ${data.total_pages}`}</span>
        <button type="button" aria-label="Next bookings" disabled={!data || page >= data.total_pages}
          onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
      </div>}
    </div>,
    document.body,
  );
}
