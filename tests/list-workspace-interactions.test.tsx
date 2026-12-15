import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { FilterPanel } from '@/components/common/FilterPanel';
import { PickerFilter } from '@/components/common/PickerFilter';
import type { FilterDef } from '@/types';

const filters: FilterDef[] = [
  { key: 'state', label: 'State', type: 'select', options: ['NSW', 'VIC'] },
  { key: 'paid', label: 'Paid', type: 'select', options: ['Yes', 'No'] },
];

afterEach(() => vi.unstubAllGlobals());

describe('List filters on a busy or narrow screen', () => {
  it('keeps the controls closed when an active chip is removed', async () => {
    const client = new QueryClient();
    const handlers = { onChange: vi.fn(), onClear: vi.fn() };
    const panel = (values: Record<string, string>) => (
      <QueryClientProvider client={client}>
        <FilterPanel filters={filters} values={values} activeCount={Object.keys(values).length} {...handlers} />
      </QueryClientProvider>
    );
    const view = render(panel({ state: 'NSW', paid: 'Yes' }));
    await userEvent.click(screen.getByRole('button', { name: 'Filters, 2 applied' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove filter State NSW' }));
    expect(handlers.onChange).toHaveBeenCalledWith('state', undefined);
    view.rerender(panel({ paid: 'Yes' }));
    expect(screen.getByRole('button', { name: 'Filters, 1 applied' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the current month first on a phone and returns keyboard focus on Cancel', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('760px') }));
    const today = new Intl.DateTimeFormat('en-AU', {
      month: 'long', year: 'numeric', timeZone: 'Australia/Sydney',
    }).format(new Date());
    render(<DateRangePicker label="Visit date" value={undefined} onChange={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Visit date' });
    await userEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByText(today)[0]).toBe(dialog.querySelector('p'));
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(trigger).toHaveFocus();
  });

  it('closes search suggestions when the keyboard leaves the picker', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PickerFilter label="Host" source="hosts" value={undefined} onChange={vi.fn()} />
        <button type="button">Next field</button>
      </QueryClientProvider>,
    );
    const input = screen.getByRole('combobox', { name: 'Host' });
    fireEvent.change(input, { target: { value: '41' } });
    expect(input).toHaveAttribute('aria-expanded', 'true');
    fireEvent.blur(input, { relatedTarget: screen.getByRole('button', { name: 'Next field' }) });
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });
});
