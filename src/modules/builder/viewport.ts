import { useSyncExternalStore } from 'react';
import type { CanvasDevice } from './VisualCanvas';

const isNarrow = () => window.innerWidth <= 760;

/**
 * Listens for a window that changes size.
 *
 * @param changed - Called after each change.
 * @returns Stops listening.
 */
function watch(changed: () => void) {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
}

/**
 * Says whether the window has no room for the side panel beside the page.
 *
 * @returns True on a phone, and kept right while the window is resized.
 */
export const useNarrow = () => useSyncExternalStore(watch, isNarrow);

/**
 * Chooses the screen a page is first drawn for: a phone has no room for a computer's page.
 *
 * @returns "phone" on a narrow window, else "desktop".
 */
export const startingDevice = (): CanvasDevice => isNarrow() ? 'phone' : 'desktop';
