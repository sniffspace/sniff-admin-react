import { createContext } from 'react';

export interface StudioDock {
  /** The place in the side panel where a tool opens. Null until the panel has been drawn. */
  host: HTMLElement | null;
  setHost: (node: HTMLElement | null) => void;
  /** Whether the admin hid the side panel to see more of the page. */
  hidden: boolean;
  setHidden: (hidden: boolean) => void;
}

/** Null outside the editing screen. */
export const StudioDockContext = createContext<StudioDock | null>(null);
