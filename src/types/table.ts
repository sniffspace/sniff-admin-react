import type { ReactNode } from 'react';
import type { Align, Badge, Id, OptionInput } from './common';

/** Every list row carries a numeric id; the table keys, selects and links on it. */
export interface Entity {
  id: Id;
}

export type ColumnType = 'text' | 'link' | 'money' | 'badge' | 'date' | 'datetime' | 'number' | 'boolean';

/* A badge column may only point at a Badge value; everything else is for plain values. */
type ColumnTypeFor<TValue> = TValue extends Badge ? 'badge' : Exclude<ColumnType, 'badge'>;

export type ColumnDef<TRow extends Entity> = {
  [K in Extract<keyof TRow, string>]: {
    key: K;
    label: string;
    /** Adjacent columns with the same heading share a column group. */
    group?: string;
    type?: ColumnTypeFor<TRow[K]>;
    /** Sorting happens on the server; `sortable` names columns the API allows in `sort=`. */
    sortable?: boolean;
    sortKey?: string;
    align?: Align;
    width?: string;
    wrap?: boolean;
    alwaysVisible?: boolean;
    /** A custom cell; receives the row so a cell can combine two values. */
    render?: (row: TRow) => ReactNode;
    /** Where a 'link' cell goes. */
    to?: (row: TRow) => string;
  };
}[Extract<keyof TRow, string>];

export type FilterType = 'text' | 'number' | 'select' | 'multiselect' | 'boolean' | 'date' | 'daterange' | 'numberrange' | 'sliderrange' | 'ratingmin' | 'starrange';

export interface DateRange {
  from?: string;
  to?: string;
}
export interface NumberRange {
  min?: number;
  max?: number;
}

export type FilterValue = string | string[] | DateRange | NumberRange | boolean;

/**
 * Filters are declared by the module and sent to the API by key. They are not
 * tied to row keys: a filter can be "state" while the row shows "suburb".
 */
export type FilterDef =
  | {key:string; label:string; type:'sliderrange'; floor:number; ceiling:number; limit:number; step:number}
  | {key:string; label:string; type:'ratingmin' | 'starrange'}
  | { key: string; label: string; type: 'id'; placeholder?: string }
  | { key: string; label: string; type: 'suggest'; options: OptionInput[]; maxLength: number; placeholder?: string }
  | { key: string; label: string; type: 'text' | 'number' | 'date' | 'daterange' | 'numberrange' | 'boolean'; placeholder?: string; hint?: string; /** A date range that also covers days to come (a visit date). */ ahead?: boolean; min?: number; max?: number; step?: number }
  | { key: string; label: string; type: 'select' | 'multiselect'; options: OptionInput[]; placeholder?: string; hint?: string }
  /* Options that come from the API (states, hosts, breeds): the panel loads them once. */
  | { key: string; label: string; type: 'select' | 'multiselect'; optionsFrom: string; placeholder?: string; hint?: string }
  /* A searchable picker (select2) that loads from the API; the value stays the record's id, so the
     server filters exactly as it did with the old ID box (owner, 26 Nov 2026). */
  | { key: string; label: string; type: 'picker'; source: 'customers' | 'spaces' | 'hosts'; placeholder?: string; hint?: string };

export type SortOrder = 'asc' | 'desc';

/** What a list screen sends to the API - the server executes all of it. */
export interface ListParams {
  page: number;
  per_page: number;
  sort?: string;
  order?: SortOrder;
  search?: string;
  filters: Record<string, FilterValue>;
}

export interface ServerPagination<TPages extends number | null = number> {
  page: number;
  per_page: number;
  total_pages: TPages;
  from: number;
  to: number;
  summary: string;
  pages: (number | null)[];
  per_page_options: number[];
  previous_page: number | null;
  next_page: number | null;
  page_label: string;
  compact_label: string;
}

/** What every list route answers inside the envelope's `data`. */
export interface ListResult<TRow> {
  pagination?: ServerPagination;
  range?: { from: number; to: number };
  rows: TRow[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export interface RowActionDef<TRow extends Entity> {
  key: string;
  label: string;
  icon?: ReactNode;
  tone?: 'default' | 'danger';
  /** Hidden when the session lacks the permission. */
  permission?: string;
  /** Hidden for rows where it makes no sense (a cancelled booking cannot be cancelled again). */
  show?: (row: TRow) => boolean;
  to?: (row: TRow) => string;
  /** Router state handed to the page `to` opens (a record page can then offer a way back to the list as it was). */
  state?: (row: TRow) => unknown;
  onSelect?: (row: TRow) => void | Promise<void>;
  /** A confirm dialog before onSelect; the text names the record. */
  confirm?: (row: TRow) => { title: string; message: string; confirmLabel?: string; typeToConfirm?: string };
}

export interface BulkActionDef {
  key: string;
  label: string;
  tone?: 'default' | 'danger';
  permission?: string;
  onSelect: (ids: Id[]) => void | Promise<void>;
  confirm?: (count: number) => { title: string; message: string; confirmLabel?: string };
}

export interface StatusTabDef {
  key: string;
  label: string;
  /** The filter this tab applies, e.g. { status: 'active' }. `{}` is "All". */
  filters: Record<string, FilterValue>;
  /** Shown as a count pill when the API returns `counts[key]`. */
  countKey?: string;
}

export const PER_PAGE_OPTIONS = [10, 25, 50, 100] as const;
export type PerPage = (typeof PER_PAGE_OPTIONS)[number];
