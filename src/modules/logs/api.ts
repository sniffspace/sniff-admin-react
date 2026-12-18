import type { ServerPagination, StatusDef } from '@/types';
import { http } from '@/lib/http';

/** Who wrote an entry. The name stays masked until the session enters its access code. */
export interface LogWho {
  id: number | null;
  name: string;
  /** The words to show: the name, or what Node says when none was stored. */
  label?: string;
  role: string;
  /** The person's page, when the entry names a person. */
  href?: string | null;
}

/** What an entry is about - a space, a dog, a booking - worked out and worded by Node. */
export interface LogAbout {
  kind: 'space' | 'dog' | 'booking' | 'record' | 'none';
  kind_label: string;
  label: string;
  /** The space an entry about a dog or a booking also names. */
  detail: string;
  number: number | null;
  /** The record's page; null when no one record is proven. */
  href: string | null;
  hint: string;
}

export interface LogRow {
  id: number;
  /** The Sydney wall clock the old site wrote, as text - never shifted to another zone. */
  when: string | null;
  kind: string;
  family: string;
  family_label: string;
  /** Absent from an API that predates the status work; the screen then reads the row as Recorded. */
  status?: StatusDef;
  summary: string;
  changed: string;
  device: string;
  reference: number | null;
  space_name: string;
  /** Absent from an API that predates it; the screen then falls back to the stored space name. */
  about?: LogAbout;
  who: LogWho;
}

export interface LogWindow {
  label: string;
  note: string | null;
  from: string;
  to: string;
  days: number;
  defaulted: boolean;
}

/** How far a search that no index can settle has looked, and whether anything is left. */
export interface LogSearched {
  message: string;
  entries_seen: number;
  complete: boolean;
}

export interface LogListResult {
  rows: LogRow[];
  selection_key: string;
  /** The exact number once Node has checked the entire selection. */
  total: number | null;
  page: number;
  per_page: number;
  total_pages: number | null;
  pagination: ServerPagination<number | null>;
  previous_cursor?: string | null;
  first_cursor?: string;
  snapshot?: string;
  row_key?: StatusDef[];
  has_more?: boolean;
  window: LogWindow | null;
  reads_by: 'window' | 'person' | 'id' | 'scan';
  /** What the list covers, in words that complete "Showing ...". */
  scope?: string;
  /** True while Node is still counting the log, so the total and the page numbers are on their way. */
  counting?: boolean;
  counting_notice?: string | null;
  searched?: LogSearched | null;
  /** Where the next page carries on from; null when there is nothing left. */
  cursor?: string | null;
  counted: boolean;
  locked: string[];
  key: { key: string; label: string }[];
  notice?: string | null;
  identity_revealed?: boolean;
}

/** One labelled value of an entry, worded by Node. */
export interface LogFact {
  label: string;
  value: string;
  tone?: 'success' | 'danger' | 'neutral';
  /** A value to show in the fixed-width face: an address, a code. */
  code?: boolean;
}

/** One stored value: its name as stored, the words to show and whether it was empty or hidden. */
export interface LogValueRow {
  name: string;
  value: string;
  state: '' | 'empty' | 'hidden';
}

export interface LogValueGroup {
  title: string;
  rows: LogValueRow[];
  /** True when the copy held more rows than one screen usefully shows. */
  cut: boolean;
  empty: string;
}

export interface LogCompareRow {
  name: string;
  before: string;
  after: string;
  before_state: string;
  after_state: string;
  changed: boolean;
}

export interface LogSection {
  key: string;
  title: string;
  description: string;
  facts: LogFact[];
  groups: LogValueGroup[];
  compare?: LogCompareRow[];
  changed_count?: number;
  cut?: boolean;
  empty?: string;
}

/** The outcome of an API call in one line. */
export interface LogCall {
  method: string;
  path: string;
  status: string;
  outcome: string;
  message?: string;
  tone: 'success' | 'danger' | 'neutral';
  took: string;
}

export interface LogRawCopy {
  key: string;
  title: string;
  text: string;
  json: boolean;
}

export interface LogEntry extends Omit<LogRow, 'who'> {
  full_type: string;
  /** What happened, in one line. */
  title?: string;
  call?: LogCall | null;
  /** Only this server-built report may be placed on the clipboard. */
  diagnosis?: { explanation: string; report: string };
  sections?: LogSection[];
  raw?: LogRawCopy[];
  /** Why the laid-out view is missing, in Node's words. */
  stored_notice?: string | null;
  neighbours?: { newer: { id: number; href: string } | null; older: { id: number; href: string } | null };
  related?: { label: string; href: string }[];
  text_page: { part: number; previous: number | null; next: number | null; label: string; empty: string };
  before: string;
  after: string;
  is_json: boolean;
  request: string;
  who: LogWho & { sign_in: string };
  identity_revealed?: boolean;
}

export interface LogTypeOption {
  value: string;
  label: string;
  count: number;
}

export interface LogTypesResult {
  rows: LogTypeOption[];
  /** The user types those same entries carry. */
  user_types?: LogTypeOption[];
  /** True when the counts come from the newest entries of the range, not from all of them. */
  counts_from_sample?: boolean;
  sample_size?: number | null;
  notice: string | null;
}

export const logKeys = {
  all: ['logs'] as const,
  list: (key: string) => ['logs', 'list', key] as const,
  one: (id: number, part = 1) => ['logs', 'one', id, part] as const,
  types: (key: string) => ['logs', 'types', key] as const,
};

export const logApi = {
  list: (params: Record<string, string | number | string[]>, signal?: AbortSignal) =>
    http.get<LogListResult>('/logs', { params, signal }),
  one: (id: number, signal?: AbortSignal, part = 1) => http.get<LogEntry>(`/logs/${id}`, { signal, params: part === 1 ? undefined : { part } }),
  types: (params: { from?: string; to?: string; user_id?: string | number }, signal?: AbortSignal) =>
    http.get<LogTypesResult>('/logs/types', { params, signal }),
  exportCsv: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.download('/logs/export', { params, signal }),
};
