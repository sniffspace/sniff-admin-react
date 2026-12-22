import { useState } from 'react';

/**
 * Remembers which one entry of a list is open, and keeps to that entry when the list changes round it.
 *
 * @param count - How many entries the list holds when it is first shown. A list of one starts open.
 * @param initial - Position requested by a title edit button on the canvas.
 * @returns The open entry, and what to say when entries are opened, moved or removed.
 */
export function useOpenItem(count: number, initial = -1) {
  const [open, setOpen] = useState<number | null>(initial >= 0 && initial < count ? initial : count === 1 ? 0 : null);
  return {
    open,
    show: setOpen,
    toggle: (at: number) => setOpen((now) => (now === at ? null : at)),
    moved: (from: number, by: -1 | 1) => setOpen((now) => (now === from ? from + by : now === from + by ? from : now)),
    removed: (at: number) => setOpen((now) => (now === null || now === at ? null : now > at ? now - 1 : now)),
  };
}
