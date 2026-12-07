/**
 * Places a calendar beside its trigger and keeps its edges inside the viewport.
 *
 * @param anchor - The trigger's viewport bounds.
 * @param calendar - The rendered calendar whose size is used for placement.
 * @returns The top and left coordinates for a fixed popover.
 */
export function calendarPosition(anchor: DOMRect, calendar: HTMLElement) {
  const margin = 8;
  const gap = 6;
  const lastTop = window.innerHeight - calendar.offsetHeight - margin;
  const below = anchor.bottom + gap;
  const preferredTop = below <= lastTop ? below : anchor.top - calendar.offsetHeight - gap;
  return {
    top: Math.max(margin, Math.min(preferredTop, lastTop)),
    left: Math.max(margin, Math.min(anchor.left, window.innerWidth - calendar.offsetWidth - margin)),
  };
}
