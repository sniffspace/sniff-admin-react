import type { AppPage, AppPageAnyField, AppPageEdit, AppPageField, AppPageListField, AppPageListKey, AppPageSection } from './api';
import { destinationProblem, youtubeId } from './editorUrls';
import { withIds, withoutIds } from './listOps';
import type { LocalBlock, LocalEntry, LocalList } from './listOps';
import { ALLOWED_URI, isEmptyHtml } from './richHtml';

/* Pages builder (owner, 8 Dec 2026: all of a page's content can be changed, not only its titles) - what
   the builder holds while a page is open, with no screen: the value of every word, picture, link, switch
   and list by its path; which part is chosen; what is sent as the draft; and the problems named before
   anything is sent, in the server's own words (the server checks everything again). */

/** The value of one part: words, a file name or an address; a switch; or a whole list. */
export type Value = string | boolean | LocalList;
export type Values = Record<string, Value>;
/** The message for each part with a problem, by the path the server names it with. */
export type Problems = Record<string, string>;

/** The part of the page chosen in the builder. */
export type Selection =
  /** The page itself: its own words and the note for the draft. */
  | { kind: 'page' }
  | { kind: 'section'; section: string }
  /** One word, picture or link address, or a list of paragraphs written as one piece. */
  | { kind: 'field'; section: string; path: string }
  /** One card, row, step, team member, or one block of a legal text. */
  | { kind: 'entry'; section: string; path: string; id: string; property?:string };

const lowerFirst = (label: string): string => label.charAt(0).toLowerCase() + label.slice(1);
/** "the title", for a message about a field. */
export const theLabel = (label: string): string => `the ${lowerFirst(label)}`;
export const isList = (field: AppPageAnyField): field is AppPageListField => field.kind === 'list';
export const isHtmlField = (field: AppPageField): boolean => field.format === 'html';
/** What the app shows now for a list: the page file's own when the server sent no other. */
export const listCurrent = (field: AppPageListField) => field.current ?? field.value;
/** What the builder starts a list from: the draft's, else what the app shows now. */
const listStart = (field: AppPageListField) => field.start ?? listCurrent(field);
/** What one entry of a list is called in a sentence ("card"), and the list itself ("cards"). */
export const oneOf = (field: AppPageListField): string => field.entry.toLowerCase();
export const manyOf = (field: AppPageListField): string => (field.label.split(' · ').pop() ?? field.label).toLowerCase();

/**
 * The address of a picture of the page, from the app's pictures folder and the picture's name.
 *
 * @param {string | null} base - Where the app's pictures are served from.
 * @param {unknown} name - The picture's file name.
 * @returns {string | null} The address, or null when it can't be known or the name climbs out of the folder.
 */
export function pictureSrc(base: string | null, name: unknown): string | null {
  if (typeof name !== 'string' || !name.trim() || name.includes('..')) return null;
  if (/^https:\/\//i.test(name)) return name;
  if (!base) return null;
  return base + name.split('/').map(encodeURIComponent).join('/');
}

/** Every value of the page by its path, taking each from `pick`. */
function valuesOf(page: AppPage, pick: 'start' | 'current'|'value'): Values {
  const values: Values = {};
  if(page.builder_layout) values['page/builder_layout'] = pick==='value'?'':page.builder_layout[pick];
  for (const field of page.page_fields ?? []) values[field.path] = field[pick];
  for (const section of page.sections) {
    values[section.switch.path] = section.switch[pick];
    for (const field of section.fields) values[field.path] = isList(field) ? withIds(field, pick === 'value'?field.value:pick === 'start' ? listStart(field) : listCurrent(field)) : field[pick];
  }
  return values;
}

/**
 * Where the builder starts: the draft's content when there is a draft, else what the app shows now.
 *
 * @param {AppPage} page - The page as the server sent it.
 * @returns {Values} Every part's starting value, by path.
 */
export const startOf = (page: AppPage): Values => valuesOf(page, 'start');

/**
 * What the app shows now, whatever the draft holds.
 *
 * @param {AppPage} page - The page as the server sent it.
 * @returns {Values} Every part's live value, by path.
 */
export const originalOf=(page:AppPage):Values=>valuesOf(page,'value');
export const currentOf = (page: AppPage): Values => valuesOf(page, 'current');

/**
 * Whether a part's value differs from another: lists entry by entry, in order, ids aside.
 *
 * @param {Value | undefined} a - One value.
 * @param {Value | undefined} b - The other.
 * @returns {boolean} True when they differ.
 */
export function isChanged(a: Value | undefined, b: Value | undefined): boolean {
  if (a === b) return false;
  if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify(withoutIds(a)) !== JSON.stringify(withoutIds(b));
  return true;
}

/** A section's parts and the page's own words, each with the section it belongs to (null for the page). */
function* partsOf(page: AppPage): Generator<{ section: AppPageSection | null; field: AppPageAnyField }> {
  for (const field of page.page_fields ?? []) yield { section: null, field };
  for (const section of page.sections) for (const field of section.fields) yield { section, field };
}

/**
 * Every change from the page file, in page order: what the draft is made of. A list is sent whole,
 * and only when it differs from the file's own; what is locked is never sent.
 *
 * @param {AppPage} page - The page.
 * @param {Values} values - The values in the builder.
 * @returns {AppPageEdit[]} The changes to send.
 */
export function editsOf(page: AppPage, values: Values): AppPageEdit[] {
  const edits: AppPageEdit[] = [];
  const design=values['page/builder_layout'];
  if (typeof design === 'string' && design) edits.push({path:'page/builder_layout',value:design});
  const fieldEdit = (field: AppPageAnyField, locked: boolean) => {
    const value = values[field.path];
    if (locked || field.locked || value === undefined) return;
    if (isList(field)) {
      if (!Array.isArray(value)) return;
      const list = withoutIds(value);
      if (JSON.stringify(list) !== JSON.stringify(field.value)) edits.push({ path: field.path, value: list });
    } else if (typeof value === 'string' && value !== field.value) edits.push({ path: field.path, value });
  };
  for (const field of page.page_fields ?? []) fieldEdit(field, false);
  for (const section of page.sections) {
    const toggle = values[section.switch.path];
    if (!section.locked && typeof toggle === 'boolean' && toggle !== section.switch.value) edits.push({ path: section.switch.path, value: toggle });
    for (const field of section.fields) fieldEdit(field, section.locked);
  }
  return edits;
}

const BAD_LINK = 'A link address must start with https://, http://, mailto:, tel: or / (a page of this site).';
const linkProblem = (value: string): string => (value.trim() && (/[\s<>"'`\\]/.test(value.trim()) || !ALLOWED_URI.test(value.trim())) ? BAD_LINK : '');

/** The problem with one word of a card, row or step, or ''. */
function keyProblem(spec: AppPageListKey, raw: unknown, one: string): string {
  const missing = `Please enter ${theLabel(spec.label)}, or delete the ${one}.`;
  if (spec.kind === 'paragraphs') {
    const parts = Array.isArray(raw) ? raw : [];
    if (!parts.length) return spec.required ? `Keep at least one paragraph, or delete the ${one}.` : '';
    return parts.length > (spec.max ?? 20) ? `There can be up to ${spec.max ?? 20} paragraphs.` : '';
  }
  const value = typeof raw === 'string' ? raw : '';
  if (spec.kind === 'link') {
    if (!value.trim() && spec.required) return missing;
    if (spec.key === 'youtube_url') return youtubeId(value) ? '' : 'Enter a valid YouTube video URL.';
    return spec.key === 'route' ? destinationProblem(value) : linkProblem(value);
  }
  if (spec.kind !== 'text') return '';
  const max = spec.max ?? 20000;
  if (spec.format === 'html') {
    if (isEmptyHtml(value)) return spec.required ? missing : '';
    return value.length > max ? `${spec.label} can be up to ${max.toLocaleString('en-AU')} characters, including its formatting.` : '';
  }
  const words = value.replace(/\r\n?/g, '\n').trim();
  if (!words) return spec.required ? missing : '';
  if (/[<>]/.test(words)) return `${spec.label} can't contain < or >.`;
  return words.length > max ? `${spec.label} can be up to ${max} characters.` : '';
}

/** The problems of one changed list, by the paths the server uses. */
function listProblems(field: AppPageListField, list: LocalList, found: Problems): void {
  const path = field.path;
  if (field.of === 'block') {
    const blocks = list as LocalBlock[];
    if (!blocks.length) found[path] = 'Keep at least one block in the text. To hide the text, switch its section off instead.';
    else if (field.max !== null && blocks.length > field.max) found[path] = `A text can have up to ${field.max.toLocaleString('en-AU')} blocks.`;
    blocks.forEach((block, index) => {
      const at = `${path}/${index}`;
      if (block.type === 'heading') {
        if (!block.text.trim()) found[at] = 'Please enter the heading, or delete the block.';
        else if (block.text.trim().length > 300) found[at] = 'A heading can be up to 300 characters.';
        else if (/[<>]/.test(block.text)) found[at] = "A heading can't contain < or >.";
      } else if (block.type === 'paragraph') {
        if (isEmptyHtml(block.html)) found[at] = 'Please enter the paragraph, or delete the block.';
      } else if (!block.items.length) found[at] = 'Keep at least one point in the list, or delete the list.';
      else if (block.items.length > 100) found[at] = 'A list can have up to 100 points.';
      else
        block.items.forEach((item, itemIndex) => {
          if (isEmptyHtml(item.html)) found[`${at}/items/${itemIndex}`] = 'Please enter the point, or delete it.';
          else if (item.children.length > 30) found[`${at}/items/${itemIndex}`] = 'A point can have up to 30 sub-points.';
        });
    });
    return;
  }
  const one = oneOf(field);
  const many = manyOf(field);
  if (list.length < field.min) {
    found[path] = `Keep at least one ${one}. To hide the ${many}, switch the section off instead.`;
    return;
  }
  if (field.max !== null && list.length > field.max) {
    found[path] = `There can be up to ${field.max} ${many}.`;
    return;
  }
  if (field.of === 'text') return;
  (list as LocalEntry[]).forEach((entry, index) => {
    for (const spec of field.keys ?? []) {
      const problem = keyProblem(spec, entry[spec.key], one);
      if (problem) found[`${path}/${index}/${spec.key}`] = problem;
    }
  });
}

/**
 * The problems the server would name, found before anything is sent. Only what was changed from the
 * page file is checked, as on the server.
 *
 * @param {AppPage} page - The page.
 * @param {Values} values - The values in the builder.
 * @returns {Problems} The message for each part with a problem, in page order.
 */
export function problemsOf(page: AppPage, values: Values): Problems {
  const found: Problems = {};
  for (const { section, field } of partsOf(page)) {
    const value = values[field.path];
    if (field.locked || section?.locked || value === undefined) continue;
    if (isList(field)) {
      if (Array.isArray(value) && JSON.stringify(withoutIds(value)) !== JSON.stringify(field.value)) listProblems(field, value, found);
      continue;
    }
    if (typeof value !== 'string' || value === field.value) continue;
    if (field.kind === 'link') {
      const problem = field.required && !value.trim() ? 'Please enter a destination.'
        : /\/(?:route|button_url)$/.test(field.path) ? destinationProblem(value) : linkProblem(value);
      if (problem) found[field.path] = problem;
      continue;
    }
    if (field.kind !== 'text') continue;
    if (page.wording_only) {
      const pattern = /\{\{?[^{}]+\}\}?/g;
      const expected = (String(field.value).match(pattern) ?? []).sort().join(' ');
      if (expected !== (value.match(pattern) ?? []).sort().join(' ') || /[{}]/.test(value.replace(pattern, ''))) {
        found[field.path] = expected ? 'Keep the original placeholders ' + expected + '.' : 'Remove the extra brackets.';
        continue;
      }
      if (/[<>]/.test(value) || (!field.allow_line_breaks && /[\r\n]/.test(value))) {
        found[field.path] = 'Check the line breaks and remove any angle brackets.';
        continue;
      }
    }
    // A word of the page itself has no section to switch off.
    const missing = section ? `Please enter ${theLabel(field.label)}. To hide it, switch its section off instead.` : `Please enter ${theLabel(field.label)}.`;
    const max = field.max ?? 20000;
    if (isHtmlField(field)) {
      if (isEmptyHtml(value)) {
        if (field.required) found[field.path] = missing;
      } else if (value.length > max) found[field.path] = `${field.label} can be up to ${max.toLocaleString('en-AU')} characters, including its formatting.`;
      continue;
    }
    const words = value.replace(/\r\n?/g, '\n').trim();
    if (!words) {
      if (field.required) found[field.path] = missing;
    } else if (words.length > max) found[field.path] = `${field.label} can be up to ${max} characters.`;
  }
  return found;
}

/**
 * The part of the page a problem's path belongs to, so the builder can open it.
 *
 * @param {AppPage} page - The page.
 * @param {Values} values - The values in the builder.
 * @param {string} path - The path the problem was named with ("note" for the draft's note).
 * @returns {Selection | null} The part to choose, or null when the path is not of this page.
 */
export function selectionOfPath(page: AppPage, values: Values, path: string): Selection | null {
  if (path === 'note' || path === 'page/builder_layout') return { kind: 'page' };
  if (page.wording_only || path.startsWith('page/')) {
    return page.page_fields?.some(field => field.path === path) ? { kind: 'field', section: '', path } : null;
  }
  for (const section of page.sections) {
    if (path === section.switch.path) return { kind: 'section', section: section.id };
    for (const field of section.fields) {
      if (path !== field.path && !path.startsWith(`${field.path}/`)) continue;
      if (!isList(field) || field.of === 'text') return { kind: 'field', section: section.id, path: field.path };
      const index = Number(path.slice(field.path.length + 1).split('/')[0]);
      const list = values[field.path];
      const entry = path === field.path || !Array.isArray(list) ? undefined : (list as (LocalEntry | LocalBlock)[])[index];
      return entry ? { kind: 'entry', section: section.id, path: field.path, id: entry._id } : { kind: 'section', section: section.id };
    }
  }
  return null;
}

/** Which screen the canvas draws the page for. */
export type Device = 'desktop' | 'tablet' | 'phone';
/** The key a part is kept under in the page file: the last step of its path. */
export const keyOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const parentOf = (path: string): string => path.slice(0, path.lastIndexOf('/'));
/** Words cut to fit a label. */
export const short = (words: string, max = 48): string => (words.length > max ? `${words.slice(0, max - 1).trimEnd()}…` : words);

/** Parts of a section the canvas draws as the app does; every other part is listed under the section. */
const DRAWN = new Set([
  'kicker', 'title', 'mobile_title', 'description', 'desktop_description', 'body', 'body_highlight', 'text', 'outro', 'name', 'role',
  'final_title', 'final_description', 'button_label', 'link_label', 'image', 'final_image',
]);
const WIDE_BACKGROUNDS = ['web_background_image', 'desktop_background_image', 'background_image', 'mobile_background_image'];
export const BACKGROUNDS: Record<Device, string[]> = {
  desktop: WIDE_BACKGROUNDS,
  tablet: WIDE_BACKGROUNDS,
  phone: ['mobile_background_image', 'background_image', 'desktop_background_image', 'web_background_image'],
};

/**
 * Whether the canvas draws a part on this screen: the app shows a phone its own title and a computer
 * its own description when the section has one.
 *
 * @param {AppPageField} field - The part.
 * @param {Device} device - The screen drawn.
 * @param {AppPageAnyField[]} fields - Every part of its section.
 * @returns {boolean} True when it is drawn in place; false when it is listed under the section.
 */
export function drawnOn(field: AppPageField, device: Device, fields: AppPageAnyField[]): boolean {
  const key = keyOf(field.path);
  if (!DRAWN.has(key)) return false;
  const has = (other: string) => fields.some((item) => item.path === `${parentOf(field.path)}/${other}`);
  if (key === 'mobile_title') return device === 'phone';
  if (key === 'title') return device !== 'phone' || !has('mobile_title');
  if (key === 'desktop_description') return device !== 'phone';
  if (key === 'description') return device === 'phone' || !has('desktop_description');
  return true;
}

const BLOCK_NAMES = { heading: 'Heading', paragraph: 'Paragraph', bullets: 'Bullet list', ordered_list: 'Numbered list' } as const;
/** What a block of a legal text is called. */
export const blockName = (type: LocalBlock['type']): string => BLOCK_NAMES[type];

/**
 * The name of one entry of a list, for the layers, the canvas and the panel: "Card 2: Mission",
 * "Heading: 1. About Sniffspace", "Bullet list: 3 points".
 *
 * @param {AppPageListField} field - The list.
 * @param {LocalEntry | LocalBlock} entry - The entry.
 * @param {number} index - Its place in the list, from 0.
 * @param {(html: string) => string} words - Gives the plain words of some HTML.
 * @returns {string} The name.
 */
export function entryName(field: AppPageListField, entry: LocalEntry | LocalBlock, index: number, words: (html: string) => string): string {
  if (field.of === 'block') {
    const block = entry as LocalBlock;
    const said = block.type === 'heading' ? block.text.trim() : block.type === 'paragraph' ? words(block.html) : `${block.items.length} ${block.items.length === 1 ? 'point' : 'points'}`;
    return said ? `${blockName(block.type)}: ${short(said)}` : blockName(block.type);
  }
  const item = entry as LocalEntry;
  const spec = field.keys?.find((key) => key.key === 'title' || key.key === 'name') ?? field.keys?.find((key) => key.kind === 'text');
  const raw = spec ? item[spec.key] : '';
  const said = typeof raw === 'string' ? (spec?.format === 'html' ? words(raw) : raw.trim()) : '';
  return said ? `${field.entry} ${index + 1}: ${short(said)}` : `${field.entry} ${index + 1}`;
}

/**
 * The address of a single picture of the page for the value the builder holds.
 *
 * @param {AppPageField} field - The picture.
 * @param {unknown} value - The file name held.
 * @param {string | null} base - Where the app's pictures are served from.
 * @param {Record<string, string>} uploaded - The address of each picture uploaded in this session, by name.
 * @returns {string | null} The address, or null when it can't be known.
 */
export function fieldPictureUrl(field: AppPageField, value: unknown, base: string | null, uploaded: Record<string, string>): string | null {
  if (typeof value !== 'string' || !value) return null;
  return (
    uploaded[value] ??
    (value === field.draft ? field.draft_url : null) ??
    (value === field.current ? field.current_url : null) ??
    (value === field.value ? field.url : null) ??
    pictureSrc(base, value)
  );
}

/** The paths with a problem under a part's path: its own and those of what it holds. */
export const problemsUnder = (problems: Problems, path: string): string[] => Object.keys(problems).filter((key) => key === path || key.startsWith(`${path}/`));
