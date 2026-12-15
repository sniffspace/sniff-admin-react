import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigationType, useSearchParams } from 'react-router';
import type { DateRange, FilterValue, ListParams, NumberRange, SortOrder } from '@/types';
import { PER_PAGE_OPTIONS } from '@/types';

const SEARCH_DEBOUNCE_MS = 350;
const DEFAULT_PER_PAGE = 25;
const MAX_PAGE = 100_000;

export interface ServerTableOptions {
  /** Columns the API accepts in `sort=`; anything else is ignored. */
  sortable: readonly string[];
  defaultSort?: string;
  defaultOrder?: SortOrder;
  defaultPerPage?: number;
  cursorParam?: string;
  /** Some indexed lists accept deeper numbered links than the shared validator. */
  maxPage?: number;
  /** Filter keys this screen owns (so unrelated URL params are left alone). */
  filterKeys: readonly string[];
}

export interface ServerTableApi {
  params: ListParams;
  /** The query key fragment: changes exactly when the request would. */
  key: string;
  search: string;
  setSearch: (value: string) => void;
  sort: (column: string) => void;
  setPage: (page: number, cursor?: string | null) => void;
  pageCursor?: string;
  setPerPage: (perPage: number) => void;
  setFilter: (key: string, value: FilterValue | undefined) => void;
  setFilters: (values: Record<string, FilterValue | undefined>) => void;
  clearFilters: () => void;
  resetFilters: () => void;
  hasActiveFilters: boolean;
  activeFilterCount: number;
  /** Sent to the API as flat query params. */
  queryParams: Record<string, string | number | string[]>;
}

/* ---- URL (de)serialisation: one filter = one or two params ---- */

function isDateRange(value: FilterValue): value is DateRange {
  return typeof value === 'object' && !Array.isArray(value) && ('from' in value || 'to' in value);
}
function isNumberRange(value: FilterValue): value is NumberRange {
  return typeof value === 'object' && !Array.isArray(value) && ('min' in value || 'max' in value);
}

export function isEmptyFilter(value: FilterValue | undefined): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'boolean') return false;
  if (typeof value === 'object') {
    if (isDateRange(value)) return !value.from && !value.to;
    if (isNumberRange(value)) return value.min === undefined && value.max === undefined;
    return Object.values(value).every((v) => v === undefined || v === null || v === '');
  }
  return false;
}

function readFilter(search: URLSearchParams, key: string): FilterValue | undefined {
  const all = search.getAll(key);
  if (all.length > 1) return all;
  const from = search.get(`${key}_from`);
  const to = search.get(`${key}_to`);
  if (from !== null || to !== null) return { from: from ?? undefined, to: to ?? undefined };
  const min = search.get(`${key}_min`);
  const max = search.get(`${key}_max`);
  if (min !== null || max !== null) {
    return {
      min: min?.trim() && Number.isFinite(Number(min)) ? Number(min) : undefined,
      max: max?.trim() && Number.isFinite(Number(max)) ? Number(max) : undefined,
    };
  }
  const single = search.get(key);
  if (single === null) return undefined;
  if (single === 'true') return true;
  if (single === 'false') return false;
  return single;
}

function writeFilter(search: URLSearchParams, key: string, value: FilterValue | undefined): void {
  for (const k of [key, `${key}_from`, `${key}_to`, `${key}_min`, `${key}_max`]) search.delete(k);
  if (isEmptyFilter(value) || value === undefined) return;
  if (Array.isArray(value)) value.forEach((v) => search.append(key, v));
  else if (typeof value === 'boolean') search.set(key, String(value));
  else if (isDateRange(value)) {
    if (value.from) search.set(`${key}_from`, value.from);
    if (value.to) search.set(`${key}_to`, value.to);
  } else if (isNumberRange(value)) {
    if (value.min !== undefined) search.set(`${key}_min`, String(value.min));
    if (value.max !== undefined) search.set(`${key}_max`, String(value.max));
  } else search.set(key, value);
}

/** What goes on the wire. Exported so the API layer and the tests agree on the shape. */
export function toQueryParams(params: ListParams): Record<string, string | number | string[]> {
  const out: Record<string, string | number | string[]> = { page: params.page, per_page: params.per_page };
  if (params.sort) out.sort = params.sort;
  if (params.order) out.order = params.order;
  if (params.search) out.search = params.search;
  for (const [key, value] of Object.entries(params.filters)) {
    if (isEmptyFilter(value)) continue;
    if (Array.isArray(value)) out[key] = value;
    else if (typeof value === 'boolean') out[key] = value ? '1' : '0';
    else if (isDateRange(value)) {
      if (value.from) out[`${key}_from`] = value.from;
      if (value.to) out[`${key}_to`] = value.to;
    } else if (isNumberRange(value)) {
      if (value.min !== undefined) out[`${key}_min`] = value.min;
      if (value.max !== undefined) out[`${key}_max`] = value.max;
    } else out[key] = value;
  }
  return out;
}

/**
 * Table state for a SERVER-driven list, kept in the URL so refresh, back and a
 * shared link all land on the same page, sort and filters. Changing anything
 * but the page resets to page 1.
 */
export function useServerTable(options: ServerTableOptions): ServerTableApi {
  const { sortable, defaultSort, defaultOrder = 'desc', defaultPerPage = DEFAULT_PER_PAGE, filterKeys, cursorParam, maxPage = MAX_PAGE } = options;
  const [searchParams, setSearchParams] = useSearchParams();

  /* Search is typed locally and debounced into the URL. */
  const location = useLocation();
  const navigation = useNavigationType();
  const urlSearch = searchParams.get('q')?.trim() ?? '';
  const [search, setSearchState] = useState(urlSearch);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /* BUG-2828 - the URL holds the TRIMMED search, so when our own debounce has just
     written "ubed" the box must keep "ubed " (the space the admin is typing after).
     The URL only overwrites the box when it says something different from what is
     typed - the back button, a link, or the clear button. */
  useEffect(() => {
    if (navigation === 'POP') {
      clearTimeout(debounceRef.current);
      setSearchState(urlSearch);
    }
  }, [location.key, navigation, urlSearch]);
  useEffect(() => {
    clearTimeout(debounceRef.current);
    setSearchState((current) => (current.trim() === urlSearch ? current : urlSearch));
  }, [urlSearch]);
  useEffect(() => () => clearTimeout(debounceRef.current), []);

  const update = useCallback(
    (mutate: (next: URLSearchParams) => void, resetPage = true) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          mutate(next);
          if (resetPage) { next.delete('page'); if (cursorParam) next.delete(cursorParam); }
          return next;
        },
        /* react-router hands this function the address as last DRAWN, and draws a change as a transition (about
           250 ms on the dev server): a second change made sooner - two boxes ticked quickly - was built on the old
           address and threw the first away (Bookings, 4 Dec 2026). flushSync draws each change at once (the app's
           AdminRouter gives the router ReactDOM's flushSync), so the next change always builds on it. */
        { replace: resetPage || !cursorParam, flushSync: true },
      );
    },
    [setSearchParams, cursorParam],
  );

  const latestUpdate = useRef(update);
  useEffect(() => { latestUpdate.current = update; }, [update]);

  const setSearch = useCallback(
    (value: string) => {
      setSearchState(value);
      clearTimeout(debounceRef.current);
      if (value.trim() === urlSearch) return;
      debounceRef.current = setTimeout(() => {
        latestUpdate.current((next) => {
          if (value.trim()) next.set('q', value.trim());
          else next.delete('q');
        });
      }, SEARCH_DEBOUNCE_MS);
    },
    [urlSearch],
  );

  const params = useMemo<ListParams>(() => {
    const pageRaw = Number(searchParams.get('page'));
    const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, maxPage) : 1;
    const perRaw = Number(searchParams.get('per_page'));
    const per_page = (PER_PAGE_OPTIONS as readonly number[]).includes(perRaw) ? perRaw : defaultPerPage;
    const sortRaw = searchParams.get('sort') ?? '';
    const sort = sortable.includes(sortRaw) ? sortRaw : defaultSort;
    const orderRaw = searchParams.get('order');
    const order: SortOrder = orderRaw === 'asc' || orderRaw === 'desc' ? orderRaw : defaultOrder;
    const filters: Record<string, FilterValue> = {};
    for (const key of filterKeys) {
      const value = readFilter(searchParams, key);
      if (!isEmptyFilter(value) && value !== undefined) filters[key] = value;
    }
    return { page, per_page, sort, order, search: searchParams.get('q')?.trim() || undefined, filters };
  }, [searchParams, sortable, defaultSort, defaultOrder, defaultPerPage, filterKeys, maxPage]);

  const sort = useCallback(
    (column: string) => {
      if (!sortable.includes(column)) return;
      update((next) => {
        const current = next.get('sort') ?? defaultSort;
        const currentOrder = next.get('order') ?? defaultOrder;
        next.set('sort', column);
        next.set('order', current === column ? (currentOrder === 'asc' ? 'desc' : 'asc') : 'asc');
      });
    },
    [sortable, defaultSort, defaultOrder, update],
  );

  const setPage = useCallback(
    (page: number, cursor?: string | null) => {
      update((next) => {
        if (cursorParam) { if (cursor) next.set(cursorParam, cursor); else next.delete(cursorParam); }
        if (page > 1) next.set('page', String(page));
        else next.delete('page');
      }, false);
    },
    [update, cursorParam],
  );

  const setPerPage = useCallback(
    (perPage: number) => {
      update((next) => {
        if ((PER_PAGE_OPTIONS as readonly number[]).includes(perPage) && perPage !== defaultPerPage) {
          next.set('per_page', String(perPage));
        } else next.delete('per_page');
      });
    },
    [update, defaultPerPage],
  );

  const setFilter = useCallback(
    (key: string, value: FilterValue | undefined) => update((next) => writeFilter(next, key, value)),
    [update],
  );
  const setFilters = useCallback(
    (values: Record<string, FilterValue | undefined>) =>
      update((next) => {
        for (const [key, value] of Object.entries(values)) writeFilter(next, key, value);
      }),
    [update],
  );
  const clearFilters = useCallback(
    () =>
      update((next) => {
        for (const key of filterKeys) writeFilter(next, key, undefined);
      }),
    [update, filterKeys],
  );

  const resetFilters = useCallback(() => {
    clearTimeout(debounceRef.current);
    setSearchState('');
    update(next => {
      next.delete('q');
      for (const key of filterKeys) writeFilter(next, key, undefined);
    });
  }, [update, filterKeys]);

  const activeFilterCount = Object.keys(params.filters).length;
  const queryParams = useMemo(() => toQueryParams(params), [params]);
  const key = useMemo(() => JSON.stringify(queryParams), [queryParams]);

  return {
    params,
    pageCursor: cursorParam ? searchParams.get(cursorParam) ?? undefined : undefined,
    key,
    search,
    setSearch,
    sort,
    setPage,
    setPerPage,
    setFilter,
    setFilters,
    clearFilters,
    resetFilters,
    hasActiveFilters: activeFilterCount > 0,
    activeFilterCount,
    queryParams,
  };
}
