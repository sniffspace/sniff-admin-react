/**
 * Returns a stored address only when it is an ordinary web address (http or https).
 *
 * Addresses kept in the database can come from the old admin or a direct edit, so they are never trusted to
 * be links: a `javascript:` or `data:` address put in an `href` would run when someone clicks it.
 *
 * @param {unknown} value - The stored address.
 * @returns {string | null} The trimmed address when it is http or https, otherwise null.
 */
export function webAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^https?:\/\//i.test(text)) return null;
  try {
    const { protocol } = new URL(text);
    return protocol === 'http:' || protocol === 'https:' ? text : null;
  } catch {
    return null;
  }
}
