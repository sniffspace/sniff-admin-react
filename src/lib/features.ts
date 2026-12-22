/** The words that switch a build setting on. */
const ON = new Set(['1', 'true', 'on', 'yes']);

/**
 * Whether a date opens the "Time conversion" card (the same moment on the admin's own clock, in every
 * Australian state and territory, and in UTC). Off unless the build is given VITE_TIME_CONVERSION=true
 * (owner, 22 Dec 2026): with it off a date is plain text and the card's request is never made.
 *
 * @param {unknown} [value] - The setting's value; the build's own unless one is given.
 * @returns {boolean} True when the card is switched on.
 */
export const timeConversionEnabled = (value: unknown = import.meta.env.VITE_TIME_CONVERSION): boolean => ON.has(String(value ?? '').trim().toLowerCase());
