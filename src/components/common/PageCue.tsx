import { ScrollCue } from './ScrollCue';
import { useScrollIndicator } from '@/hooks/useScrollIndicator';
import { useCallback, useEffect, useRef } from 'react';
import styles from './PageCue.module.css';

/** How much overflow counts as "there is more": below this it is rounding, not content. */
const SLACK = 3;

/**
 * The page's own scroll control (owner, 4 Dec 2026: the same smart cue on every
 * screen, the dashboard and the record pages included). One arrow: it points down
 * while there is more of the page below, and turns into "back to the top" once the
 * bottom is reached. It stays out of the way of a list's or a panel's own control -
 * a screen with a list owns its scroll controls even while the list is below the fold.
 *
 * @returns {JSX.Element | null} The control, or nothing when the page does not scroll.
 */
export function PageCue() {
  const dock = useRef<HTMLDivElement>(null);
  const { direction, indicatorRef, measureIndicator } = useScrollIndicator(SLACK);

  useEffect(() => {
    const page = document.documentElement;
    const measure = () => {
      const overflow = page.scrollHeight - page.clientHeight;
      const ownsScroll = document.querySelector('main [data-scroll-scope], main [data-scroll-surface]:not([data-secondary-scroll])');
      measureIndicator(window.scrollY, overflow, !ownsScroll);
      if (!dock.current) return;
      const baseline = dock.current.getBoundingClientRect();
      const edge = document.querySelector('main [data-map-credits]')?.getBoundingClientRect();
      const centre = baseline.left + baseline.width / 2;
      // The provider keeps its attribution along the lower edge of the map.
      const lift = edge && centre > edge.left && centre < edge.right && edge.bottom > baseline.top - 4
        ? Math.max(0, baseline.bottom - edge.bottom + 32) : 0;
      dock.current.style.setProperty('--credit-clearance', -lift + 'px');
      const overlapsList = Array.from(document.querySelectorAll('main [data-secondary-scroll]')).some(surface => {
        const area = surface.getBoundingClientRect();
        const radius = baseline.height / 2;
        return centre + radius > area.left && centre - radius < area.right
          && baseline.bottom - lift > area.top && baseline.top - lift < area.bottom;
      });
      dock.current.toggleAttribute('data-surface-overlap', overlapsList);
    };
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    /* The page grows and shrinks as data arrives, so the control is measured again when it does. */
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [measureIndicator, direction]);

  const move = useCallback(() => {
    const smooth = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    if (direction === 'up') {
      window.scrollTo({ top: 0, behavior: smooth as ScrollBehavior });
      return;
    }
    window.scrollBy({ top: Math.max(44, window.innerHeight - 96), behavior: smooth as ScrollBehavior });
  }, [direction]);

  if (!direction) return null;
  return (
    <div ref={dock} className={styles.dock}>
      <ScrollCue scope="page" direction={direction} indicatorRef={indicatorRef} onClick={move}
        controls="main" downLabel="Scroll down the page" upLabel="Back to top of page" />
    </div>
  );
}
