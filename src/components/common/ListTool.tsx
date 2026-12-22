import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { listToolSlot } from './listToolSlot';

/**
 * A button that acts on the whole list, such as Export CSV. It is drawn in the list's toolbar row, beside
 * the column control, so the page heading stays one short line and the list starts higher (client request,
 * 22 Dec 2026). A page with no list toolbar on screen keeps the button where it is written.
 *
 * @param {{ children: ReactNode }} props - The button or buttons.
 * @returns {JSX.Element} The buttons, in the list toolbar when there is one.
 */
export function ListTool({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(listToolSlot.subscribe, listToolSlot.get, () => null);
  return slot ? createPortal(children, slot) : <>{children}</>;
}
