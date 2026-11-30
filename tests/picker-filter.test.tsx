import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { FilterPanel } from '@/components/common/FilterPanel';
import type { FilterDef, FilterValue } from '@/types';

/* Owner, 26 Nov 2026: "guest id host id or space id text field ki jagah select2 ... api se load". */
const FILTERS: FilterDef[] = [
  { key: 'space_id', label: 'Space', type: 'picker', source: 'spaces' },
  { key: 'guest_id', label: 'Guest', type: 'picker', source: 'customers' },
];
const SPACES = [{ id: 565, label: 'Big Yard', detail: 'Bondi · NSW' }, { id: 566, label: 'Big Paddock', detail: 'Manly · NSW' }];

let calls: string[];
beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '') + url.search;
      calls.push(path);
      const ids = url.searchParams.get('ids');
      const search = (url.searchParams.get('search') || '').toLowerCase();
      const rows = url.pathname.endsWith('/spaces') ? SPACES.filter((s) => (ids ? ids.split(',').includes(String(s.id)) : s.label.toLowerCase().includes(search))) : [];
      return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data: { rows, total: rows.length, page: 1, per_page: 25, total_pages: 1, notice: null } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function Harness({ initial = {} as Record<string, FilterValue> }) {
  const [values, setValues] = useState<Record<string, FilterValue>>(initial);
  const active = Object.values(values).filter((v) => v !== undefined).length;
  return (
    <>
      <FilterPanel
        filters={FILTERS}
        values={values}
        onChange={(key, value) => setValues((v) => ({ ...v, [key]: value as FilterValue }))}
        onClear={() => setValues({})}
        activeCount={active}
        search={<input aria-label="Search bookings" />}
      />
      <output data-testid="values">{JSON.stringify(values)}</output>
    </>
  );
}
const mount = (initial?: Record<string, FilterValue>) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Harness initial={initial} />
    </QueryClientProvider>,
  );
const values = () => JSON.parse(screen.getByTestId('values').textContent || '{}');

describe('Filter pickers (select2)', () => {
  it('the search box and the Filters button share one toolbar row; the button shows how many filters apply', async () => {
    mount({ space_id: '565' });
    expect(screen.getByRole('textbox', { name: 'Search bookings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filters, 1 applied' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('typing searches the API, and choosing keeps the record id - the same filter the server always had', async () => {
    mount();
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.type(screen.getByRole('combobox', { name: 'Space' }), 'big');
    await userEvent.click(await screen.findByRole('option', { name: /Big Paddock/ }));
    expect(values()).toEqual({ space_id: '566' });
    expect(calls).toContain('/options/spaces?search=big');
    expect(calls.every((c) => !/search=b(&|$)|search=bi(&|$)/.test(c)), 'it waits for a pause, not every key').toBe(true);
  });

  it('a typed number can be used as it is (a deleted record still filters), and Enter chooses', async () => {
    mount();
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.type(screen.getByRole('combobox', { name: 'Guest' }), '777');
    expect(await screen.findByRole('option', { name: /Use ID 777/ })).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(values()).toEqual({ guest_id: '777' });
  });

  it('a chosen record shows its name - in the box and in its chip - not its number', async () => {
    mount({ space_id: '565' });
    await waitFor(() => expect(screen.getAllByText('Big Yard').length).toBeGreaterThan(0));
    expect(calls).toContain('/options/spaces?ids=565');
    await userEvent.click(screen.getByRole('button', { name: 'Clear Space' }));
    expect(values()).toEqual({ space_id: undefined });
  });
});
