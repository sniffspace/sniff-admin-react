import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilterPanel } from '@/components/common/FilterPanel';
import { PickerFilter } from '@/components/common/PickerFilter';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * Opens the shared record search with a local response and no retries.
 *
 * @param search - The search term used to trigger the request.
 * @param status - HTTP status for the first search.
 * @returns The focused combobox and its selection handler.
 */
function openPicker(search: string, status = 200) {
  const rows = search === 'empty' ? [] : Array.from({ length: 15 }, (_, i) => ({ id: 810 + i, label: 'Playground ' + (i + 1) }));
  const data = { rows, total: rows.length, notice: search === 'notice' ? 'Partial results' : null };
  const body = { success: status === 200 ? '1' : '0', type: 'test', message: 'Search response', data };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status })));
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PickerFilter label="Space" source="spaces" value={undefined} onChange={onChange} />
    </QueryClientProvider>,
  );
  const input = screen.getByRole('combobox', { name: 'Space' });
  act(() => input.focus());
  fireEvent.change(input, { target: { value: search } });
  return { input, onChange };
}

describe('ERP filter accessibility', () => {
  it('keeps the highlighted option inside the scrollable list before Enter commits it', async () => {
    const { input, onChange } = openPicker('play');
    const option = await screen.findByRole('option', { name: /Playground 11/ }, { timeout: 10_000 });
    const scroll = vi.fn();
    Object.defineProperty(option, 'scrollIntoView', { value: scroll });
    for (let i = 0; i < 10; i++) fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveAttribute('aria-activedescendant', option.id);
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'nearest' }));
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('820');
    expect(input).toHaveFocus();
  });

  it('accepts an assistive click without requiring a mouse down first', async () => {
    const { onChange } = openPicker('play');
    fireEvent.click(await screen.findByRole('option', { name: /Playground 11/ }, { timeout: 10_000 }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('820');
  });

  it.each([
    ['empty', 200, /No match/],
    ['notice', 200, /Partial results/],
    ['broken', 400, /Options could not be loaded/],
  ] as const)('keeps %s messages outside the selectable options', async (term, status, message) => {
    openPicker(term, status);
    const list = screen.getByRole('listbox');
    expect(list).not.toContainElement(await screen.findByText(message, {}, { timeout: 10_000 }));
    if (term === 'notice') expect(within(list).getAllByRole('option')).toHaveLength(15);
    if (term === 'broken') expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  it('keeps loading text outside the selectable options', () => {
    openPicker('loading');
    expect(screen.getByRole('listbox')).not.toContainElement(screen.getByText('Searching…'));
  });

  it.each([undefined, { from: '2026-12-16', to: '2026-12-17' }])('names the date filter with its title and visible value', range => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FilterPanel filters={[{ type: 'daterange', key: 'visit', label: 'Visit date' }]} values={range ? { visit: range } : {}}
          activeCount={range ? 1 : 0} onChange={vi.fn()} onClear={vi.fn()} />
      </QueryClientProvider>,
    );
    if (!range) fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const title = range ? 'Visit date 16/12/2026 – 17/12/2026' : 'Visit date Any time';
    expect(screen.getByRole('button', { name: /^Visit date/ })).toHaveAccessibleName(title);
  });
});
