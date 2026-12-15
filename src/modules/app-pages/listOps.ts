import type { AppPageBlock, AppPageEntry, AppPageListField, AppPageListValue, AppPagePoint } from './api';
import { cleanHtml } from './richHtml';

/* Pages builder - the lists of a page while they are being changed: cards, rows, steps, team members
   and the blocks of a legal text. Every entry carries an id of the builder's own, so the entry chosen
   stays chosen while it is moved; the id never leaves the browser. Nothing here changes the list it is
   given: each function returns a new one. */

/** A card, row, step or team member in the builder. */
export type LocalEntry = AppPageEntry & { _id: string };
/** A block of a legal text in the builder. */
export type LocalBlock = AppPageBlock & { _id: string };
/** A list in the builder: entries or blocks with ids, or the paragraphs of one piece of writing. */
export type LocalList = LocalEntry[] | LocalBlock[] | string[];
export type BlockKind = AppPageBlock['type'];

// Track the source for one list operation without persisting temporary IDs in a draft.
export const copySources = new WeakMap<object, string>();
let made = 0;
/** An id for an entry added in this session: never the id of an entry that was loaded. */
const newId = (): string => `new-${(made += 1)}`;

/**
 * A list from the server as the builder holds it: an entry's id is its place when the page was opened.
 *
 * @param {AppPageListField} field - The list.
 * @param {AppPageListValue} list - Its entries as the server sent them.
 * @returns {LocalList} The entries with ids; a list of paragraphs as it is.
 */
export function withIds(field: AppPageListField, list: AppPageListValue): LocalList {
  if (field.of === 'text') return (list as string[]).slice();
  return (list as (AppPageEntry | AppPageBlock)[]).map((entry, index) => ({ ...structuredClone(entry), _id: `${field.path}#${index}` })) as LocalEntry[] | LocalBlock[];
}

/**
 * A list as it is sent to the server: every entry without the builder's id.
 *
 * @param {LocalList} list - The list in the builder.
 * @returns {unknown[]} The same entries, ids removed.
 */
export function withoutIds(list: LocalList): unknown[] {
  return (list as (string | { _id: string })[]).map((entry) => {
    if (typeof entry === 'string') return entry;
    const { _id: _unused, ...rest } = entry;
    return rest;
  });
}

/**
 * A new, empty entry to put after another: its words are empty; its picture and icon are the other
 * entry's (the app needs one, and a new picture is shaped like it), and so is its place in the page file.
 *
 * @param {AppPageListField} field - The list.
 * @param {LocalEntry} source - The entry it is added after.
 * @returns {LocalEntry} The new entry.
 */
export function blankEntry(field: AppPageListField, source: LocalEntry): LocalEntry {
  const entry: LocalEntry = { _id: newId(), origin: source.origin };
  for (const spec of field.keys ?? []) {
    if (spec.kind === 'number') continue;
    if (spec.kind === 'choice') entry[spec.key] = 'auto';
    else if (spec.kind === 'paragraphs') entry[spec.key] = [];
    else if (spec.kind === 'picture' || spec.kind === 'icon') entry[spec.key] = source[spec.key] ?? '';
    else entry[spec.key] = '';
  }
  return entry;
}

/**
 * A copy of an entry or block with all its content, under a new id, sharing nothing with its source.
 *
 * @param {T} entry - The entry to copy.
 * @returns {T} The copy.
 */
export function copyOf<T extends { _id: string }>(entry: T): T {
  const copy = { ...structuredClone(entry), _id: newId() };
  copySources.set(copy, entry._id);
  return copy;
}

/**
 * Puts an entry right after another, or last when none is named.
 *
 * @param {T[]} list - The list.
 * @param {string | null} afterId - The id of the entry it follows.
 * @param {T} entry - The entry to add.
 * @returns {T[]} The new list.
 */
export function insertAfter<T extends { _id: string }>(list: T[], afterId: string | null, entry: T): T[] {
  const at = afterId === null ? -1 : list.findIndex((item) => item._id === afterId);
  if (at < 0) return [...list, entry];
  return [...list.slice(0, at + 1), entry, ...list.slice(at + 1)];
}

/**
 * Takes an entry out of a list.
 *
 * @param {T[]} list - The list.
 * @param {string} id - The entry's id.
 * @returns {T[]} The list without it.
 */
export function removeEntry<T extends { _id: string }>(list: T[], id: string): T[] {
  return list.filter((item) => item._id !== id);
}

/**
 * Moves an entry one place up (-1) or down (1). At either end, or with an unknown id, the same list
 * comes back.
 *
 * @param {T[]} list - The list.
 * @param {string} id - The entry's id.
 * @param {-1 | 1} by - The direction.
 * @returns {T[]} The reordered list, or the list given when nothing moves.
 */
export function moveEntry<T extends { _id: string }>(list: T[], id: string, by: -1 | 1): T[] {
  const from = list.findIndex((item) => item._id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const out = list.slice();
  [out[from], out[to]] = [out[to] as T, out[from] as T];
  return out;
}

/**
 * Changes one entry of a list.
 *
 * @param {T[]} list - The list.
 * @param {string} id - The entry's id.
 * @param {(entry: T) => T} change - Gives the changed entry.
 * @returns {T[]} The new list.
 */
export function updateEntry<T extends { _id: string }>(list: T[], id: string, change: (entry: T) => T): T[] {
  return list.map((item) => (item._id === id ? change(item) : item));
}

/** The words of some HTML on one line, as a reader sees them. */
export function wordsOf(html: string): string {
  const box = document.createElement('div');
  box.innerHTML = cleanHtml(html);
  for (const part of box.querySelectorAll('p, li, br, h2, h3, h4, blockquote')) part.after(' ');
  return (box.textContent ?? '').replace(/[\s\u00a0]+/g, ' ').trim();
}

/** Plain words as one paragraph of HTML. */
const paragraphOf = (text: string): string => {
  const box = document.createElement('p');
  box.textContent = text;
  return box.outerHTML;
};

/**
 * A new, empty block of a legal text.
 *
 * @param {BlockKind} kind - Heading, paragraph, bullet list or numbered list.
 * @returns {LocalBlock} The block.
 */
export function blankBlock(kind: BlockKind): LocalBlock {
  if (kind === 'heading') return { _id: newId(), type: 'heading', text: '' };
  if (kind === 'paragraph') return { _id: newId(), type: 'paragraph', html: '' };
  return { _id: newId(), type: kind, items: [{ html: '', children: [] }] };
}

/**
 * The same block as another kind, keeping its words: a heading keeps the words without formatting,
 * a paragraph becomes one point, a list's points and sub-points become paragraphs.
 *
 * @param {LocalBlock} block - The block.
 * @param {BlockKind} kind - The kind wanted.
 * @returns {LocalBlock} The changed block, or the block given when it is that kind already.
 */
export function convertBlock(block: LocalBlock, kind: BlockKind): LocalBlock {
  if (block.type === kind) return block;
  const id = block._id;
  const html = block.type === 'heading' ? (block.text.trim() ? paragraphOf(block.text.trim()) : '') : block.type === 'paragraph' ? block.html : block.items.map((item) => item.html + item.children.join('')).join('');
  if (kind === 'heading') return { _id: id, type: 'heading', text: block.type === 'heading' ? block.text : wordsOf(html) };
  if (kind === 'paragraph') return { _id: id, type: 'paragraph', html };
  if (block.type === 'bullets' || block.type === 'ordered_list') return { ...block, type: kind };
  return { _id: id, type: kind, items: [{ html, children: [] }] };
}

/**
 * A list's points as one list for the editor, sub-points nested under their point.
 *
 * @param {AppPagePoint[]} items - The points.
 * @param {boolean} ordered - True for a numbered list.
 * @returns {string} The list as HTML.
 */
export function pointsToHtml(items: AppPagePoint[], ordered: boolean): string {
  const tag = ordered ? 'ol' : 'ul';
  const points = items.map((item) => `<li>${item.html || '<p></p>'}${item.children.length ? `<ul>${item.children.map((child) => `<li>${child || '<p></p>'}</li>`).join('')}</ul>` : ''}</li>`);
  return `<${tag}>${points.join('')}</${tag}>`;
}

const isListElement = (node: Element): boolean => node.tagName === 'UL' || node.tagName === 'OL';
const hasWords = (node: Element): boolean => (node.textContent ?? '').replace(/\u00a0/g, ' ').trim() !== '';

/** A point's own words as paragraphs: what its <li> holds besides nested lists. */
function ownHtml(item: Element): string {
  let html = '';
  let loose = '';
  const flush = () => {
    if (loose.trim()) html += `<p>${loose.trim()}</p>`;
    loose = '';
  };
  for (const node of item.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) loose += (node as Text).data.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c] ?? c);
    else if (node instanceof Element && isListElement(node)) flush();
    else if (node instanceof Element && node.tagName === 'P') {
      flush();
      if (hasWords(node)) html += node.outerHTML;
    } else if (node instanceof Element) loose += node.outerHTML;
  }
  flush();
  return html;
}

/** Every point under a point, however deep, as sub-points in reading order (the app shows one level). */
function subPoints(item: Element, out: string[]): string[] {
  for (const nested of item.children) {
    if (!isListElement(nested)) continue;
    for (const child of nested.children) {
      if (child.tagName !== 'LI') continue;
      const html = ownHtml(child);
      if (html) out.push(html);
      subPoints(child, out);
    }
  }
  return out;
}

/**
 * Reads what the editor holds as a list's points: each point with its sub-points; writing outside a
 * list becomes a point; an empty point is dropped.
 *
 * @param {string} html - The editor's HTML.
 * @returns {AppPagePoint[]} The points.
 */
export function htmlToPoints(html: string): AppPagePoint[] {
  const box = document.createElement('div');
  box.innerHTML = cleanHtml(html);
  const points: AppPagePoint[] = [];
  for (const node of box.children) {
    if (!isListElement(node)) {
      if (hasWords(node)) points.push({ html: node.tagName === 'P' ? node.outerHTML : `<p>${node.innerHTML}</p>`, children: [] });
      continue;
    }
    for (const item of node.children) {
      if (item.tagName !== 'LI') continue;
      const own = ownHtml(item);
      const children = subPoints(item, []);
      if (own || children.length) points.push({ html: own, children });
    }
  }
  return points;
}

/**
 * Reads one piece of writing as its paragraphs, one entry each, without the empty ones.
 *
 * @param {string} html - The editor's HTML.
 * @returns {string[]} Each paragraph (or list, heading or quote) as its own HTML.
 */
export function htmlToParagraphs(html: string): string[] {
  const box = document.createElement('div');
  box.innerHTML = cleanHtml(html);
  return [...box.children].filter(hasWords).map((node) => node.outerHTML);
}
