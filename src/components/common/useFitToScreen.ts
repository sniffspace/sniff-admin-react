import { useLayoutEffect } from 'react';

/** Below this the rows would be a slit: the list keeps its usual height and the page scrolls instead. */
const SMALLEST_ROOM = 240;

/**
 * The height a list's rows may take so that the list ends exactly at the bottom of the screen.
 *
 * @param {object} screen - What was measured.
 * @param {number} screen.screenHeight - The height of the window.
 * @param {number} screen.screenWidth - The width of the window.
 * @param {number} screen.top - Where the rows start, measured from the top of the page.
 * @param {number} screen.below - The height of everything under the rows (page numbers, notes, the page's own edge).
 * @returns {number | null} The height in pixels, or null to keep the usual height (a phone, a very short
 *   window, or too little room left).
 */
export function roomForList({ screenHeight, screenWidth, top, below }: { screenHeight: number; screenWidth: number; top: number; below: number }): number | null {
  /* The same sizes at which the page-number bar stops sticking (ServerTable.module.css): there the page scrolls as a whole. */
  if (screenWidth <= 780 || screenHeight <= 570) return null;
  const room = Math.floor(screenHeight - top - below);
  return room >= SMALLEST_ROOM ? room : null;
}

/**
 * Keeps a list's rows exactly as tall as the room left on the screen, so the list fills the screen whatever
 * sits above it and the page needs no second scroll bar (owner, 22 Dec 2026). It measures again when the
 * window or any block of the page changes size.
 *
 * @param {HTMLElement | null} area - The element that scrolls the rows.
 * @returns {void}
 */
export function useFitToScreen(area: HTMLElement | null): void {
  useLayoutEffect(() => {
    const main = area?.closest('main');
    if (!area || !main || typeof ResizeObserver !== 'function') return undefined;
    let frame = 0;
    const fit = () => {
      frame = 0;
      const box = area.getBoundingClientRect();
      const end = main.lastElementChild?.getBoundingClientRect().bottom ?? box.bottom;
      const below = Math.max(0, end - box.bottom) + (parseFloat(getComputedStyle(main).paddingBottom) || 0);
      const room = roomForList({ screenHeight: window.innerHeight, screenWidth: window.innerWidth, top: box.top + window.scrollY, below });
      if (room === null) area.style.removeProperty('--fit-height');
      else area.style.setProperty('--fit-height', `${room}px`);
    };
    const later = () => { if (!frame) frame = requestAnimationFrame(fit); };
    const sizes = new ResizeObserver(later);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(main);
      for (const block of Array.from(main.children)) sizes.observe(block);
    };
    const blocks = new MutationObserver(() => { watch(); later(); });
    watch();
    blocks.observe(main, { childList: true });
    window.addEventListener('resize', later);
    fit();
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      blocks.disconnect();
      window.removeEventListener('resize', later);
      area.style.removeProperty('--fit-height');
    };
  }, [area]);
}
