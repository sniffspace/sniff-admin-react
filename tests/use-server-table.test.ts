import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { isEmptyFilter, toQueryParams, useServerTable } from '@/hooks/useServerTable';
import type { ListParams } from '@/types';

const OPTIONS = {
  sortable: ['id', 'name', 'created_date'] as const,
  defaultSort: 'created_date',
  defaultOrder: 'desc' as const,
  filterKeys: ['state', 'status', 'created', 'price', 'active', 'tags'] as const,
};

function wrapperAt(url: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(MemoryRouter, { initialEntries: [url] }, children);
  };
}

describe('useServerTable - server-driven table state in the URL', () => {
  it('defaults: page 1, 25 rows, default sort desc, no filters', () => {
    const { result } = renderHook(() => useServerTable(OPTIONS), { wrapper: wrapperAt('/spaces') });
    expect(result.current.params).toEqual({ page: 1, per_page: 25, sort: 'created_date', order: 'desc', search: undefined, filters: {} });
    expect(result.current.hasActiveFilters).toBe(false);
    expect(result.current.queryParams).toEqual({ page: 1, per_page: 25, sort: 'created_date', order: 'desc' });
  });

  it('reads every kind of filter back from the URL', () => {
    const url = '/spaces?page=3&per_page=50&sort=name&order=asc&q=park&state=WA&tags=a&tags=b&created_from=2026-10-01&created_to=2026-10-31&price_min=10&price_max=99&active=true';
    const { result } = renderHook(() => useServerTable(OPTIONS), { wrapper: wrapperAt(url) });
    expect(result.current.params).toEqual({
      page: 3,
      per_page: 50,
      sort: 'name',
      order: 'asc',
      search: 'park',
      filters: { state: 'WA', tags: ['a', 'b'], created: { from: '2026-10-01', to: '2026-10-31' }, price: { min: 10, max: 99 }, active: true },
    });
    expect(result.current.activeFilterCount).toBe(5);
  });

  it('bad URL values fall back instead of breaking: page 0 / abc, per_page 7, unknown sort, unknown order', () => {
    const { result } = renderHook(() => useServerTable(OPTIONS), { wrapper: wrapperAt('/spaces?page=abc&per_page=7&sort=password&order=sideways') });
    expect(result.current.params.page).toBe(1);
    expect(result.current.params.per_page).toBe(25);
    expect(result.current.params.sort).toBe('created_date');
    expect(result.current.params.order).toBe('desc');
  });

  it('sorting a new column starts asc; the same column again flips; a non-sortable column is ignored; every sort resets to page 1', () => {
    const { result } = renderHook(() => useServerTable(OPTIONS), { wrapper: wrapperAt('/spaces?page=4') });
    act(() => result.current.sort('name'));
    expect(result.current.params.sort).toBe('name');
    expect(result.current.params.order).toBe('asc');
    expect(result.current.params.page).toBe(1);
    act(() => result.current.sort('name'));
    expect(result.current.params.order).toBe('desc');
    act(() => result.current.sort('password'));
    expect(result.current.params.sort).toBe('name');
  });

  it('changing a filter or per-page resets to page 1; changing the page alone does not touch filters', () => {
    const { result } = renderHook(() => useServerTable(OPTIONS), { wrapper: wrapperAt('/spaces?page=5&state=WA') });
    act(() => result.current.setPerPage(100));
    expect(result.current.params.per_page).toBe(100);
    expect(result.current.params.page).toBe(1);
    act(() => result.current.setPage(3));
    expect(result.current.params.page).toBe(3);
    expect(result.current.params.filters).toEqual({ state: 'WA' });
    act(() => result.current.setFilter('status', ['1', '3']));
    expect(result.current.params.page).toBe(1);
    expect(result.current.params.filters).toEqual({ state: 'WA', status: ['1', '3'] });
    act(() => result.current.setFilter('state', undefined));
    expect(result.current.params.filters).toEqual({ status: ['1', '3'] });
    act(() => result.current.clearFilters());
    expect(result.current.params.filters).toEqual({});
    expect(result.current.hasActiveFilters).toBe(false);
  });

  it('an invalid per-page falls back to the default and clears the URL key', () => {
    const { result } = renderHook(() => useServerTable(OPTIONS), { wrapper: wrapperAt('/spaces') });
    act(() => result.current.setPerPage(7));
    expect(result.current.params.per_page).toBe(25);
  });

  it('search is debounced into the URL (350 ms) and resets the page', async () => {
    const { result } = renderHook(() => useServerTable(OPTIONS), { wrapper: wrapperAt('/spaces?page=2') });
    act(() => result.current.setSearch('kim'));
    expect(result.current.search).toBe('kim');
    expect(result.current.params.search).toBeUndefined();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(result.current.params.search).toBe('kim');
    expect(result.current.params.page).toBe(1);
  });

  it('BUG-2828: the space typed after a word stays in the box while the URL holds the trimmed search; a URL that says something else still wins', async () => {
    const { result } = renderHook(() => useServerTable(OPTIONS), { wrapper: wrapperAt('/dogs') });
    act(() => result.current.setSearch('ubed '));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(result.current.params.search).toBe('ubed');
    expect(result.current.search).toBe('ubed '); // the trailing space the admin is typing after is kept
    act(() => result.current.setSearch('ubed guest'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(result.current.params.search).toBe('ubed guest');
    expect(result.current.search).toBe('ubed guest');
    /* clearing goes all the way */
    act(() => result.current.setSearch(''));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(result.current.params.search).toBeUndefined();
    expect(result.current.search).toBe('');
  });
});

describe('toQueryParams / isEmptyFilter', () => {
  it('serialises each filter type the way the API reads it', () => {
    const params: ListParams = {
      page: 2,
      per_page: 50,
      sort: 'name',
      order: 'asc',
      search: 'x',
      filters: { state: 'WA', tags: ['a', 'b'], created: { from: '2026-10-01' }, price: { max: 99 }, active: false, empty: '', none: [] },
    };
    expect(toQueryParams(params)).toEqual({
      page: 2,
      per_page: 50,
      sort: 'name',
      order: 'asc',
      search: 'x',
      state: 'WA',
      tags: ['a', 'b'],
      created_from: '2026-10-01',
      price_max: 99,
      active: '0',
    });
  });
  it('knows what empty means for every shape', () => {
    expect(isEmptyFilter(undefined)).toBe(true);
    expect(isEmptyFilter('')).toBe(true);
    expect(isEmptyFilter([])).toBe(true);
    expect(isEmptyFilter({})).toBe(true);
    expect(isEmptyFilter({ from: undefined, to: undefined })).toBe(true);
    expect(isEmptyFilter(false)).toBe(false);
    expect(isEmptyFilter('0')).toBe(false);
    expect(isEmptyFilter(['a'])).toBe(false);
    expect(isEmptyFilter({ min: 0 })).toBe(false);
  });
});
