import { ScrollCue } from './ScrollCue';
import { useScrollIndicator } from '@/hooks/useScrollIndicator';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
 * a local control takes over once it is reachable.
 *
 * @returns {JSX.Element | null} The control, or nothing when the page does not scroll.
 */
export function PageCue() {
  const dock = useRef<HTMLDivElement>(null);
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null);
  const restoreFocus = useRef(false);
  const { direction, indicatorRef, measureIndicator } = useScrollIndicator(SLACK);

  useLayoutEffect(() => {
    if (toolbar && restoreFocus.current) {
      toolbar.querySelector('button')?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
    const page = document.documentElement;
    let observedBar: Element | null = null;
    const measure = () => {
      const overflow = page.scrollHeight - page.clientHeight;
      const main = document.querySelector('main');
      const scope = main?.querySelector('[data-scroll-scope]');
      const waiting = scope && !scope.querySelector('[data-scroll-surface], [role="alert"]');
      // A short table and a list below the fold cannot navigate the surrounding page.
      const local = Array.from(main?.querySelectorAll<HTMLButtonElement>('[data-scroll-control="local"]') ?? []).find(control => {
        if (control.closest('[data-secondary-scroll]')) return false;
        const box = control.getBoundingClientRect();
        const middle = box.top + box.height / 2;
        if (!box.height || middle < 0 || middle >= window.innerHeight) return false;
        const hit = document.elementFromPoint?.(box.left + box.width / 2, middle);
        return !hit || control.contains(hit) || Boolean(dock.current?.contains(hit));
      });
      if (local && (toolbar ?? dock.current)?.contains(document.activeElement) && document.activeElement?.matches(':focus-visible')) {
        local.focus({ preventScroll: true });
      }
      measureIndicator(window.scrollY, overflow, !waiting && !local);
      if (!dock.current || toolbar || waiting || local) return;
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
      const obscuresField = coversControl(centre, baseline.top - lift, baseline.height);
      const obstructed = obscuresField || Boolean(bar && baseline.top - lift < 4);
      if (obstructed) {
        // Stay in the toolbar for this screen so the arrow does not jump between fields on every scroll.
        const slot = document.getElementById('page-cue-slot');
        if (slot) {
          restoreFocus.current = dock.current.contains(document.activeElement);
          setToolbar(slot);
          return;
        }
      }
      dock.current.style.setProperty('--credit-clearance', -lift + 'px');
      dock.current.toggleAttribute('data-surface-overlap', overlapsList || obstructed);
    };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    const main = document.querySelector('main');
    const changes = new MutationObserver(records => {
      // Filtered rows can remove the local arrow without changing the outer page height.
      if (records.some(record => (record.target as Element).hasAttribute?.('data-list-dock') ||
        [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element &&
          (node.matches('[data-scroll-scope], [data-scroll-surface]') || node.querySelector('[data-scroll-surface]'))))) measure();
    });
    if (main) changes.observe(main, { childList: true, subtree: true });
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      changes.disconnect();
      observer?.disconnect();
    };
  }, [measureIndicator, direction, toolbar]);

  const move = useCallback(() => {
    const smooth = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    if (direction === 'up') {
      window.scrollTo({ top: 0, behavior: smooth as ScrollBehavior });
      return;
    }
    window.scrollBy({ top: Math.max(44, window.innerHeight - 96), behavior: smooth as ScrollBehavior });
  }, [direction]);

  if (!direction) return null;
  const cue = <ScrollCue scope="page" direction={direction} indicatorRef={indicatorRef} onClick={move}
    controls="main" downLabel="Scroll down the page" upLabel="Back to top of page" />;
  return toolbar ? createPortal(cue, toolbar) : <div ref={dock} className={styles.dock}>{cue}</div>;
}
