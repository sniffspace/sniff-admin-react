// HTML standard check, 3 Dec 2026: every picker that was not showing its list pointed its box at that list
// (aria-controls) although the list was not in the page - a reference to a missing id (seen on the new-dog
// page's owner picker; the same component is in every filter panel). The box names its list only while the
// list is there.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PickerFilter } from '@/components/common/PickerFilter';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(
      JSON.stringify({ success: '1', message: 'ok', type: 'ok', data: { rows: [{ id: 42, label: 'Jo S***', detail: '#42' }], total: 1, page: 1, per_page: 25, total_pages: 1, notice: null } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )),
  );
});
afterEach(() => vi.unstubAllGlobals());

/**
 * Lists the ids an element points at that are not in the page.
 *
 * @param {Element} element - The element whose references are checked.
 * @returns {string[]} The missing ids (none when every reference resolves).
 */
const missingReferences = (element: Element) =>
  ['aria-controls', 'aria-describedby', 'aria-labelledby', 'aria-activedescendant']
    .flatMap((name) => (element.getAttribute(name) || '').split(/\s+/).filter(Boolean))
    .filter((id) => !document.getElementById(id));

describe('picker references', () => {
  it('a picker names its list only while the list is in the page', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PickerFilter label="Dog owner" source="customers" required value={undefined} error="Please choose the dog's owner." onChange={() => undefined} />
      </QueryClientProvider>,
    );
    const box = screen.getByRole('combobox', { name: 'Dog owner' });
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(missingReferences(box), 'closed').toEqual([]);

    await userEvent.click(box);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(missingReferences(box), 'focused, nothing typed').toEqual([]);

    await userEvent.type(box, 'Jo');
    const list = await screen.findByRole('listbox');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(box).toHaveAttribute('aria-controls', list.id);
    await screen.findByRole('option', { name: /Jo S\*\*\*/ });
    expect(missingReferences(box), 'open').toEqual([]);
  });
});
