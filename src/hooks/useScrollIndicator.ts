import { useCallback, useRef, useState } from 'react';

type Direction = 'down' | 'up' | null;

/**
 * Tracks a scroll surface and paints its button without re-rendering the records on each scroll.
 *
 * @param slack - The number of pixels allowed for browser rounding at the bottom.
 * @returns The button ref, its current action and a measurement callback.
 */
export function useScrollIndicator(slack = 2) {
  const [direction, setDirection] = useState<Direction>(null);
  const last = useRef<{ direction: Direction; fill: number }>({ direction: null, fill: 0 });
  const button = useRef<HTMLButtonElement | null>(null);

  const indicatorRef = useCallback((element: HTMLButtonElement | null) => {
    button.current = element;
    element?.style.setProperty('--scroll-fill', last.current.fill + '%');
  }, []);

  const measureIndicator = useCallback((top: number, overflow: number, visible = true) => {
    const hasContent = visible && overflow > slack;
    const atEnd = hasContent && top >= overflow - slack;
    const next = hasContent ? (atEnd ? 'up' : 'down') : null;
    const fill = hasContent ? (atEnd ? 100 : Math.min(99, Math.round(100 * Math.max(0, top) / overflow))) : 0;
    if (fill !== last.current.fill) {
      last.current.fill = fill;
      button.current?.style.setProperty('--scroll-fill', fill + '%');
    }
    if (next !== last.current.direction) {
      last.current.direction = next;
      setDirection(next);
    }
  }, [slack]);

  return { direction, indicatorRef, measureIndicator };
}
