/**
 * The place in a list's toolbar where the page's list buttons (Export CSV) are drawn. The toolbar
 * (FilterPanel) claims it while it is on screen; ListTool draws into it.
 */
let current: HTMLElement | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

export const listToolSlot = {
  /**
   * @returns {HTMLElement | null} The toolbar's slot, or null when no list toolbar is on screen.
   */
  get: (): HTMLElement | null => current,
  /**
   * @param {HTMLElement} element - The slot of the toolbar that has just come on screen.
   * @returns {void}
   */
  claim(element: HTMLElement): void {
    current = element;
    tell();
  },
  /**
   * @param {HTMLElement} element - The slot of the toolbar that is leaving the screen.
   * @returns {void}
   */
  release(element: HTMLElement): void {
    if (current !== element) return;
    current = null;
    tell();
  },
  /**
   * @param {() => void} listener - Called whenever the slot changes.
   * @returns {() => void} Stops the listening.
   */
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
