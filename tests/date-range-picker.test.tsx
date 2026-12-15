import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import type { DateRange } from '@/types';

function Harness({ initial, onChange }: { initial?: DateRange; onChange?: (v: DateRange | undefined) => void }) {
  const [value, setValue] = useState<DateRange | undefined>(initial);
  return (
    <DateRangePicker
      label="Joined"
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

describe('DateRangePicker', () => {
  it('shows "Any time", opens two months, picks first then last day, Apply sets the range', async () => {
    const onChange = vi.fn();
    render(<Harness initial={{ from: '2026-10-05', to: '2026-10-05' }} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Joined' }));
    const dialog = screen.getByRole('dialog', { name: 'Joined: choose dates' });
    expect(dialog).toHaveTextContent('October 2026');
    expect(dialog).toHaveTextContent('November 2026');
    await userEvent.click(screen.getByRole('button', { name: '12/10/2026' }));
    expect(dialog).toHaveTextContent('12/10/2026 – choose the last day');
    await userEvent.click(screen.getByRole('button', { name: '03/10/2026' }));
    expect(dialog).toHaveTextContent('03/10/2026 – 12/10/2026'); // a last day before the first swaps them
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-10-03', to: '2026-10-12' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Joined' })).toHaveTextContent('03/10/2026 – 12/10/2026');
  });

  it('one day clicked then Apply = that single day; Escape and Cancel change nothing; × clears', async () => {
    const onChange = vi.fn();
    render(<Harness initial={{ from: '2026-10-01', to: '2026-10-31' }} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Joined' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await userEvent.click(screen.getByRole('button', { name: '09/10/2026' }));
    await userEvent.keyboard('{Escape}');
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Joined' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Joined' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await userEvent.click(screen.getByRole('button', { name: '09/10/2026' }));
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-10-09', to: '2026-10-09' });
    await userEvent.click(screen.getByRole('button', { name: 'Clear Joined' }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    expect(screen.getByRole('button', { name: 'Joined' })).toHaveTextContent('Any time');
  });

  it('a preset applies at once; months move with the arrows', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Joined' }));
    await userEvent.click(screen.getByRole('button', { name: 'Last year' }));
    const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric' }).format(new Date())) - 1;
    expect(onChange).toHaveBeenLastCalledWith({ from: `${year}-01-01`, to: `${year}-12-31` });
    await userEvent.click(screen.getByRole('button', { name: 'Joined' }));
    const before = screen.getByRole('dialog').textContent;
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByRole('dialog').textContent).not.toBe(before);
  });

  it('a label with spaces still names the button (ids come from useId, not the label)', () => {
    render(<DateRangePicker label="Went live" value={undefined} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Went live' })).toBeInTheDocument();
  });
});

describe('DateRangePicker quick ranges for days to come', () => {
  afterEach(() => { vi.useRealTimers(); });

  it.each([
    ['Today', '2026-12-15', '2026-12-15'],
    ['Tomorrow', '2026-12-16', '2026-12-16'],
    ['Next 7 days', '2026-12-15', '2026-12-21'],
    ['Next 30 days', '2026-12-15', '2027-01-13'],
    ['This month', '2026-12-01', '2026-12-31'],
    ['Next month', '2027-01-01', '2027-01-31'],
    ['Last month', '2026-11-01', '2026-11-30'],
    ['This year', '2026-01-01', '2026-12-31'],
  ])('%s covers the whole of its days, not only those up to today', async (name, from, to) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T02:00:00Z') });
    const onChange = vi.fn();
    render(<DateRangePicker label="Visit dates" ahead value={undefined} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Visit dates' }));
    /* The calendar's own arrows are also called Next month and Previous month, so look in the list of ranges. */
    await userEvent.click(within(screen.getByRole('list', { name: 'Quick ranges' })).getByRole('button', { name }));
    expect(onChange).toHaveBeenCalledWith({ from, to });
  });

  it('a record of the past keeps ranges that end today', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T02:00:00Z') });
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Joined' }));
    expect(screen.queryByRole('button', { name: 'Tomorrow' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'This month' }));
    expect(onChange).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-15' });
  });
});
