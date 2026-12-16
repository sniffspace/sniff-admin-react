import { ScrollCue } from './ScrollCue';
import { useScrollIndicator } from '@/hooks/useScrollIndicator';
import { useCallback, useEffect, useRef } from 'react';
import styles from './PageCue.module.css';

/** How much overflow counts as "there is more": below this it is rounding, not content. */
const SLACK = 3;

/**
 * Locates a sticky or fixed action bar beneath the centre of the page control.
 *
 * @param x - Horizontal centre of the control before adjustment.
 * @param y - Vertical centre of the control before adjustment.
 * @returns The overlapping form bar, if one is pinned to the bottom edge.
 */
function pinnedActions(x: number, y: number) {
  for (const element of document.elementsFromPoint?.(x, y) ?? []) {
    if (!element.closest('main')) continue;
    const style = getComputedStyle(element);
    if ((style.position === 'sticky' || style.position === 'fixed') && style.bottom !== 'auto'
      && element.querySelector('button, a[href], input[type="submit"]')) return element;
  }
  return null;
}

/**
 * Checks the raised arrow's footprint for a control or its clickable label.
 *
 * @param x - Horizontal centre of the page arrow.
 * @param top - Top edge after allowing for pinned actions.
 * @param height - Arrow target height in CSS pixels.
 * @returns Whether the arrow would intercept a tap on a form control.
 */
function coversControl(x: number, top: number, height: number) {
  // The centre can fall in a narrow gutter while both sides cover adjacent fields.
  const edge = height / 2 - 4;
  const offsets = [0, -edge, edge];
  return offsets.some(dx => offsets.some(dy => document.elementsFromPoint?.(x + dx, top + height / 2 + dy)
    .some(element => element.matches('main :is(button, a[href], input, select, textarea, label, [data-cue-clear], [contenteditable="true"])'))));
}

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
    let observedBar: Element | null = null;
    const measure = () => {
      const overflow = page.scrollHeight - page.clientHeight;
      const ownsScroll = document.querySelector('main [data-scroll-scope], main [data-scroll-surface]:not([data-secondary-scroll])');
      measureIndicator(window.scrollY, overflow, !ownsScroll);
      if (!dock.current) return;
      const baseline = dock.current.getBoundingClientRect();
      const edge = document.querySelector('main [data-map-credits]')?.getBoundingClientRect();
      const centre = baseline.left + baseline.width / 2;
      // The provider keeps its attribution along the lower edge of the map.
      const mapLift = edge && centre > edge.left && centre < edge.right && edge.bottom > baseline.top - 4
        ? Math.max(0, baseline.bottom - edge.bottom + 32) : 0;
      const bar = pinnedActions(centre, baseline.top + baseline.height / 2);
      /* A validation message or a longer action label can wrap without resizing the page. */
      if (bar !== observedBar) {
        if (observedBar) observer?.unobserve?.(observedBar);
        if (bar) observer?.observe(bar);
        observedBar = bar;
      }
      const lift = Math.max(mapLift, bar ? baseline.bottom - bar.getBoundingClientRect().top + 8 : 0);
      const overlapsList = Array.from(document.querySelectorAll('main [data-secondary-scroll]')).some(surface => {
        const area = surface.getBoundingClientRect();
        const radius = baseline.height / 2;
        return centre + radius > area.left && centre - radius < area.right
          && baseline.bottom - lift > area.top && baseline.top - lift < area.bottom;
      });
      // Moving fields may pass underneath a raised arrow. Preserve the user's keyboard focus.
      const obscuresField = !ownsScroll && !dock.current.contains(document.activeElement)
        && coversControl(centre, baseline.top - lift, baseline.height);
      dock.current.style.setProperty('--credit-clearance', -lift + 'px');
      dock.current.toggleAttribute('data-surface-overlap', overlapsList || Boolean(obscuresField || (bar && baseline.top - lift < 4)));
    };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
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
