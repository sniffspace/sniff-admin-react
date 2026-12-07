import { useCallback, useLayoutEffect, useState, type RefObject } from 'react';
import { useScrollIndicator } from './useScrollIndicator';

/** Tracks remaining rows without moving the header or changing the size of the scroll area. */
export function useScrollHint<T extends HTMLElement = HTMLDivElement>(availableArea?: RefObject<HTMLElement | null>) {
  const [viewport, setViewport] = useState<T | null>(null);
  const { direction, indicatorRef, measureIndicator } = useScrollIndicator();
  useLayoutEffect(() => {
    if (!viewport) return;
    const measure = () => {
      const overflow = viewport.scrollHeight - viewport.clientHeight;
      /* An in-flow control must never create the very overflow that keeps it visible. */
      const fits = viewport.scrollHeight - (availableArea?.current?.clientHeight ?? viewport.clientHeight) <= 2;
      measureIndicator(viewport.scrollTop, overflow, !fits);
    };
    measure();
    viewport.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(viewport);
    if (availableArea?.current) observer?.observe(availableArea.current);
    if (viewport.firstElementChild) observer?.observe(viewport.firstElementChild);
    return () => {
      viewport.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [viewport, availableArea, measureIndicator]);
  const scroll = useCallback(() => {
    if (!viewport) return;
    /* Optional call: a browser (or a test environment) without matchMedia must still scroll. */
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (direction === 'up') {
      viewport.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
      return;
    }
    viewport.scrollBy({ top: Math.max(44, viewport.clientHeight - 56), behavior: reducedMotion ? 'instant' : 'smooth' });
  }, [viewport, direction]);
  return { viewport, scrollRef: setViewport, direction, indicatorRef, scroll };
}
