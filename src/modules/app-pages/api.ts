import { formatWallClock } from '@/lib/format';
import { http } from '@/lib/http';
import { keepCropSource } from '../builder/cropSource';
import type { ListResult, StatusDef } from '@/types';

/**
 * Page manager (owner, 8 Dec 2026): all the content of 21 app pages - their words, pictures, link
 * addresses, section switches, and their lists (cards, rows, steps, a legal text's blocks). A change
 * waits as a draft, is reviewed, then published; the app shows it the next time the page is opened, with no app release.
 * node-admin's /api/pages answers everything here, worked out on the server.
 */

/** A page's status in the list: a draft waits, the app shows changed words, or the file's own words. */
export type AppPageStatus = 'scheduled' | 'draft' | 'live' | 'original';

export interface AppPageVersionSummary {
  version: number;
  edit_count: number;
}
export interface AppPageLiveSummary extends AppPageVersionSummary {
  published_by_name: string;
  published_date: string | null;
}
export interface AppPageDraftSummary extends AppPageVersionSummary {
  updated_by_name: string;
  updated_date: string | null;
}

/** One row of the list. */
export interface AppPageRow {
  in_bin?: boolean;
  trashed_at?: string | null;
  removable?: boolean;
  draft_token?: string;
  scheduled_at?: string | null;
  scheduled_version?: number | null;
  editor?: 'native' | 'blocks';
  /** The page's number in the Page manager's list (1 to 21). */
  id: number;
  key: string;
  name: string;
  group: string;
  path: string;
  status: AppPageStatus;
  live: AppPageLiveSummary | null;
  draft: AppPageDraftSummary | null;
}
export interface AppPageList extends ListResult<AppPageRow> {
  /** False when the admin server does not know the app server's address (LIVE_BACKEND_BASE_URL), so pages can't be read. */
  content_ready: boolean;
  uploads_ready: boolean;
  /** False until the page builder's columns are on dtm_page (page-builder-tables-2026-12-09.sql): pages open to read, nothing can be saved. */
  table_ready: boolean;
}

/** What one field or switch shows: the file's own value, what the app shows now, the draft's, and where the editor starts. */
interface Shown<T> {
  /** The page file's own value. */
  value: T;
  /** What the app shows now. */
  current: T;
  /** What the draft holds, when it changes this. */
  draft?: T;
  /** The editor's starting value: the draft's when there is a draft, otherwise what the app shows now. */
  start: T;
  /** A draft change that no longer fits the page file (the file changed after it was saved). */
  stale_draft?: T;
  /** A published change that no longer fits the page file, so the app shows the file's value again. */
  stale_live?: T;
  /** True when the starting value differs from the file's own. */
  edited: boolean;
}
export interface AppPageSwitch extends Shown<boolean> {
  path: string;
}
export interface AppPageField extends Shown<string> {
  path: string;
  label: string;
  /** Words, a picture's file name, or a link's address. */
  kind: 'text' | 'picture' | 'link';
  /** Long text is HTML (cleaned by the server); titles, headings, buttons and labels are plain words. */
  format?: 'text' | 'html';
  multiline?: boolean;
  allow_line_breaks?: boolean;
  required?: boolean;
  max?: number;
  locked: boolean;
  lock_reason: string | null;
  url?: string | null;
  current_url?: string | null;
  draft_url?: string | null;
}
/** One key of a list's entries: a card's title, a row's picture, a step's link address. */
export interface AppPageListKey {
  key: string;
  kind: 'text' | 'picture' | 'icon' | 'choice' | 'link' | 'number' | 'paragraphs';
  label: string;
  format?: 'text' | 'html';
  required: boolean;
  max?: number;
  multiline?: boolean;
  allow_line_breaks?: boolean;
  /** A picture the app sizes itself: shown, never changed. */
  locked?: boolean;
  lock_reason?: string;
  /** An icon's choices: the icons this list already uses. */
  options?: string[];
}
/** A card, row, step or team member: the entry of the page file it came from, and its keys' values. */
export interface AppPageEntry {
  origin: number | null;
  [key: string]: string | string[] | number | null;
}
/** A point of a legal text's list, with its sub-points; each is a paragraph of HTML. */
export interface AppPagePoint {
  html: string;
  children: string[];
}
/** A block of a legal text. */
export type AppPageBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; html: string }
  | { type: 'bullets' | 'ordered_list'; items: AppPagePoint[] };
export type AppPageListValue = AppPageEntry[] | string[] | AppPageBlock[];
/**
 * A whole list of the page, changed as one: its entries are changed, added, copied, deleted and moved
 * together. `current` is left out when the app shows the page file's own list, and `start` when the
 * builder starts from what the app shows - a legal text is long, so the same list is never sent twice.
 */
export interface AppPageListField {
  path: string;
  /** "Cards", "Steps", "Paragraphs", or "Text" for a legal text. */
  label: string;
  kind: 'list';
  /** What one entry is called: "Card", "Step", "Paragraph", "Block". */
  entry: string;
  /** Things with several keys, paragraphs of HTML, or a legal text's blocks. */
  of: 'object' | 'text' | 'block';
  format?: 'html';
  /** True when the app expects exactly these entries in this order: only their words and pictures change. */
  fixed: boolean;
  min: number;
  max: number | null;
  keys?: AppPageListKey[];
  locked: boolean;
  lock_reason: string | null;
  value: AppPageListValue;
  current?: AppPageListValue;
  start?: AppPageListValue;
  stale_draft?: AppPageListValue;
  stale_live?: AppPageListValue;
  edited: boolean;
}
export type AppPageAnyField = AppPageField | AppPageListField;
export interface AppPageSection {
  id: string;
  /** What the section is on the page ("Top banner"), never its developer id. */
  label: string;
  /** Where it shows on the page, in one sentence; empty when the server has none. */
  description?: string;
  heading: string;
  type: string;
  locked: boolean;
  switch: AppPageSwitch;
  fields: AppPageAnyField[];
}
/** One change publishing the draft would make in the app. */
export interface AppPageChange {
  path: string;
  section: string;
  /** The legal text heading the change sits under, when there is one. */
  group?: string;
  label: string;
  kind: 'text' | 'picture' | 'switch' | 'link';
  /** A change inside a list: an entry changed, added, removed or moved. Absent for a single word, picture or switch. */
  change?: 'changed' | 'added' | 'removed' | 'moved';
  /** A text change's format: "html" is drawn formatted (cleaned again here), "text" as words. */
  format?: 'text' | 'html';
  from: string | boolean;
  to: string | boolean;
  from_url?: string | null;
  to_url?: string | null;
}
export interface AppPageHistoryRow {
  version: number;
  state: 'published' | 'archived';
  note: string;
  edit_count: number;
  published_by_name: string;
  published_date: string | null;
}
export interface AppPage {
  wording_only?: boolean;
  builder_layout?: {current: string; start: string};
  picture_sizes?: Record<string, { width: number; height: number }>;
  key: string;
  name: string;
  group: string;
  path: string;
  /** "none", or "<version>.<revision>" of the draft: every write names it, so two admins never overwrite each other. */
  draft_token: string;
  status: AppPageStatus;
  live: (AppPageLiveSummary & { note: string; stale_count: number }) | null;
  draft: (AppPageDraftSummary & { revision: number; note: string; stale_count: number }) | null;
  /** Words of the page itself, such as the title in the phone's top bar. */
  page_fields: AppPageField[];
  sections: AppPageSection[];
  changes: AppPageChange[];
  /** Where the app's pictures are served from; a picture of a list is shown by this plus its name. Null when unknown. */
  picture_base: string | null;
  history: AppPageHistoryRow[];
  placeholders: string[];
  uploads_ready: boolean;
  /** False until the page builder's columns are on dtm_page (page-builder-tables-2026-12-09.sql): the page opens to read only. */
  table_ready: boolean;
  /** Where the page opens in the app itself, now and with the saved draft; absent from an older server. */
  preview?: AppPagePreview;
}
/** The page in the app itself (8 Dec 2026): null where the admin server does not know the app's address, or there is no draft. */
export interface AppPagePreview {
  app_url: string | null;
  /** The app's page with the SAVED draft laid over it (?page_preview=<ticket>); the next save, a publish or a discard ends it. */
  draft_url: string | null;
  ticket: string | null;
}
export interface AppPageEdit {
  path: string;
  /** Words, a switch, or a whole list (each entry without the builder's own id). */
  value: string | boolean | unknown[];
}
export interface AppPageDraftBody {
  draft_token: string;
  note: string;
  edits: AppPageEdit[];
}
export interface AppPagePicture {
  value: string;
  url: string | null;
  width: number;
  height: number;
}

export const appPageKeys = { all: ['app-pages'] as const, list: (key: string) => ['app-pages', 'list', key] as const, one: (key: string) => ['app-pages', 'one', key] as const };
export const appPagesApi = {
  list: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<AppPageList>('/pages', { params, signal }),
  one: (key: string, signal?: AbortSignal) => http.get<AppPage>(`/pages/${encodeURIComponent(key)}`, { signal }),
  saveDraft: (key: string, body: AppPageDraftBody) => http.put<{ draft_token: string; edit_count: number; cleaned: string[] }>(`/pages/${encodeURIComponent(key)}/draft`, body, { quiet: true }),
  publish: (key: string, draftToken: string) => http.post<{ version: number }>(`/pages/${encodeURIComponent(key)}/publish`, { draft_token: draftToken }),
  discard: (key: string, draftToken: string) => http.post<{ draft_token: string }>(`/pages/${encodeURIComponent(key)}/discard`, { draft_token: draftToken }),
  restore: (key: string, draftToken: string, version: number) =>
    http.post<{ draft_token: string; edit_count: number; left_out: number }>(`/pages/${encodeURIComponent(key)}/restore`, { draft_token: draftToken, version }),
  picture: (key: string, path: string, file: File, onUploadProgress?:(value:number|null)=>void) => {
    const data = new FormData();
    data.append('path', path);
    data.append('file', file);
    return keepCropSource(file, http.post<AppPagePicture>(`/pages/${encodeURIComponent(key)}/picture`, data, { quiet: true,timeoutMs:120000,onUploadProgress }));
  },
};

/** Every status a page can have: the word on its badge and its colour (one meaning per colour). */
export const APP_PAGE_STATUS = {
  scheduled: { label: 'Scheduled', tone: 'info' },
  draft: { label: 'Draft waiting', tone: 'warning' },
  live: { label: 'Published', tone: 'success' },
  original: { label: 'Original page', tone: 'neutral' },
} as const satisfies Record<AppPageStatus, StatusDef>;

/**
 * A stored "YYYY-MM-DD HH:mm:ss" Sydney clock reading as the admin shows times everywhere.
 *
 * @param {string | null} value - The stored time.
 * @returns {string} "05/10/2026, 2:05 pm", or "" when there is none.
 */
export const wallTime = (value: string | null): string => (value ? formatWallClock(`${value.replace(' ', 'T')}Z`) : '');
