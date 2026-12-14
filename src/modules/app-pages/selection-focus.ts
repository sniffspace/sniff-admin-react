import { createContext } from 'react';

/** Keeps keyboard focus on the customer page while an editor types directly into its canvas. */
export const CanvasSelectionContext = createContext(false);
