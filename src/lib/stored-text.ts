/*
 * BUG-2448, the admin's copy of the rule the app keeps in sniff-react/lib/stored-text.ts (and the API in
 * sniff-node/src/helpers/storedText.helper.js). The old site writes HTML into text both stacks share, so a
 * stored free-text value shown as text is cleaned first. A tag is never rendered as markup: the value is data.
 */
const BREAK_TAG = /<\s*br\s*\/?\s*>/gi;
/* A closing paragraph or list item ends a line in the old editor's text, as a <br> does. */
const BLOCK_END = /<\s*\/\s*(?:p|div|li|h[1-6])\s*>/gi;
const ANY_TAG = /<[^>]*>/g;
const ENTITIES: Array<[RegExp, string]> = [
  [/&nbsp;/gi, ' '],
  [/&amp;/gi, '&'],
  [/&lt;/gi, '<'],
  [/&gt;/gi, '>'],
  [/&quot;/gi, '"'],
  [/&#0*39;/g, "'"],
  [/&apos;/gi, "'"],
];

/**
 * Turns a stored value that may hold the old site's HTML into plain text for display.
 *
 * @param {unknown} value - The stored value (text, a number, null or undefined).
 * @param {{ singleLine?: boolean }} [options] - `singleLine` joins the lines, for a one-line cell.
 * @returns {string} The text without tags: line breaks kept, entities decoded, spacing tidied.
 */
export function toDisplayText(value: unknown, options?: { singleLine?: boolean }): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (!text) return '';
  text = text.replace(BREAK_TAG, '\n').replace(BLOCK_END, '\n').replace(ANY_TAG, ' ');
  for (const [pattern, replacement] of ENTITIES) text = text.replace(pattern, replacement);
  text = text
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .replace(/ +([.,;:!?)])/g, '$1')
    .trim();
  return options?.singleLine ? text.replace(/\n+/g, ' ').trim() : text;
}
