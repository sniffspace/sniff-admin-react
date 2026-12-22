/**
 * Whose turn it is to draw the access strip in the top bar. A page may hold the strip more than once; the
 * top bar shows it once, drawn by the first one on screen, and the next takes over when that one leaves.
 */
const queue: object[] = [];
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

export const topBarTurn = {
  /**
   * @param {object} token - The strip that has come on screen.
   * @returns {void}
   */
  join(token: object): void {
    queue.push(token);
    tell();
  },
  /**
   * @param {object} token - The strip that is leaving the screen.
   * @returns {void}
   */
  leave(token: object): void {
    const at = queue.indexOf(token);
    if (at < 0) return;
    queue.splice(at, 1);
    tell();
  },
  /**
   * @returns {object | null} The strip that draws in the top bar now.
   */
  first: (): object | null => queue[0] ?? null,
  /**
   * @param {() => void} listener - Called whenever the turn changes.
   * @returns {() => void} Stops the listening.
   */
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
