const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isText = (value: unknown) => value === undefined || typeof value === 'string';

/**
 * Finds the single piece of text that differs between two versions of a document.
 * An emptied field loses its key, so a missing value counts as empty text.
 *
 * @param before - The document before the change.
 * @param after - The document after the change. Untouched branches are the same objects, so they cost nothing.
 * @param path - Where the two values sit in the document.
 * @returns The path of the edited text, or null when anything else changed.
 */
export function typedPath(before: unknown, after: unknown, path = ''): string | null {
  if (before === after) return null;
  if (isText(before) && isText(after)) return path;
  if (!isRecord(before) || !isRecord(after) || Array.isArray(before) !== Array.isArray(after)) return null;
  if (Array.isArray(before) && before.length !== (after as unknown as unknown[]).length) return null;
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(key => before[key] !== after[key]);
  const [key] = changed;
  return changed.length === 1 && key !== undefined ? typedPath(before[key], after[key], path + '.' + key) : null;
}
