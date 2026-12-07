// 3 Dec 2026 (owner: every date field uses the date picker, and a birthdate is never in the future): the admin's
// date picker. A day is typed as dd/mm/yyyy or chosen from the calendar; a day outside the
// allowed range, or one that does not exist, is never taken; the calendar greys those days out; the keyboard works.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DatePicker } from '@/components/common/DatePicker';
import { maskTypedDay, parseTypedDay, siteToday } from '@/lib/day';

const shift = (day: string, by: number) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
};
const typed = (day: string) => day.split('-').reverse().join('/');

/**
 * The picker with a real value behind it, as a form holds it.
 *
 * @param {{ initial?: string, min?: string, max?: string, clearable?: boolean }} props - The starting day and the range.
 * @returns {JSX.Element} The labelled picker, its value and a button to move focus to.
 */
function Harness({ initial = '', min, max, clearable }: { initial?: string; min?: string; max?: string; clearable?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="day">Due day</label>
      <DatePicker id="day" label="Due day" value={value} onChange={setValue} min={min} max={max} clearable={clearable} />
      <output data-testid="value">{value}</output>
    </>
  );
}

describe('typed days', () => {
  it('reads dd/mm/yyyy and yyyy-mm-dd, and never a day that does not exist', () => {
    expect(parseTypedDay('01/06/2031')).toBe('2031-06-01');
    expect(parseTypedDay('1/6/2031')).toBe('2031-06-01');
    expect(parseTypedDay(' 2031-06-01 ')).toBe('2031-06-01');
    expect(parseTypedDay('29/02/2028')).toBe('2028-02-29');
    for (const wrong of ['31/02/2026', '29/02/2027', '00/01/2026', '01/13/2026', '01/06/31', '', 'today']) expect(parseTypedDay(wrong), wrong).toBeNull();
  });

  it('keeps the dd/mm/yyyy shape while typing, and turns a pasted yyyy-mm-dd around', () => {
    expect(maskTypedDay('0106')).toBe('01/06');
    expect(maskTypedDay('01062031')).toBe('01/06/2031');
    expect(maskTypedDay('010620319')).toBe('01/06/2031');
    expect(maskTypedDay('1/6/2031')).toBe('1/6/2031');
    expect(maskTypedDay('2031-06-01')).toBe('01/06/2031');
    expect(maskTypedDay('ab')).toBe('');
  });
});

describe('the date picker', () => {
  it('takes a typed day inside the range; a day after the last allowed one is not taken', async () => {
    const today = siteToday();
    render(<Harness initial="2020-01-01" max={shift(today, -1)} />);
    const box = screen.getByLabelText('Due day');
    expect(box).toHaveValue('01/01/2020');
    expect(box).toHaveAttribute('placeholder', 'Select date');
    await userEvent.clear(box);
    await userEvent.paste('15032021'); // digits only: the slashes are added
    expect(box).toHaveValue('15/03/2021');
    expect(screen.getByTestId('value')).toHaveTextContent('2021-03-15');
    await userEvent.clear(box);
    await userEvent.type(box, typed(today));
    await userEvent.tab();
    expect(screen.getByTestId('value')).toHaveTextContent('2021-03-15');
    expect(box).toHaveValue('15/03/2021');
  });

  it('greys out the days outside the range; a click chooses a day and returns to the box', async () => {
    render(<Harness initial="2026-06-10" max="2026-06-15" />);
    await userEvent.click(screen.getByRole('button', { name: 'Choose due day' }));
    const dialog = await screen.findByRole('dialog', { name: 'Due day: choose a date' });
    expect(within(dialog).getByRole('button', { name: /16 June 2026/ })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: /15 June 2026/ })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: /10 June 2026/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByRole('button', { name: 'Next month' })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('button', { name: /12 June 2026/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('value')).toHaveTextContent('2026-06-12');
    expect(screen.getByLabelText('Due day')).toHaveFocus();
  });

  it('a first allowed day greys out every day before it, and the calendar opens there', async () => {
    render(<Harness min="2031-06-15" />);
    await userEvent.click(screen.getByRole('button', { name: 'Choose due day' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: /14 June 2031/ })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: /15 June 2031/ })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Previous month' })).toBeDisabled();
  });

  it('arrow keys move between days, Enter chooses, Escape closes and returns to the box', async () => {
    render(<Harness initial="2026-06-10" />);
    await userEvent.click(screen.getByRole('button', { name: 'Choose due day' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /10 June 2026/ })).toHaveFocus());
    await userEvent.keyboard('{ArrowRight}');
    expect(within(dialog).getByRole('button', { name: /11 June 2026/ })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(within(dialog).getByRole('button', { name: /18 June 2026/ })).toHaveFocus();
    await userEvent.keyboard('{PageDown}');
    expect(within(dialog).getByRole('button', { name: /18 July 2026/ })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('value')).toHaveTextContent('2026-07-18');
    await userEvent.click(screen.getByRole('button', { name: 'Choose due day' }));
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('Due day')).toHaveFocus();
  });

  it('the month and year lists jump straight to another month', async () => {
    render(<Harness initial="2026-06-10" />);
    await userEvent.click(screen.getByRole('button', { name: 'Choose due day' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Year' }), '2019');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Month' }), '2');
    expect(within(dialog).getByRole('group', { name: 'February 2019' })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: /28 February 2019/ }));
    expect(screen.getByTestId('value')).toHaveTextContent('2019-02-28');
  });

  it('offers Today only when today can be chosen, and Clear only on an optional field', async () => {
    const today = siteToday();
    const { unmount } = render(<Harness initial="2020-01-01" max={shift(today, -1)} />);
    await userEvent.click(screen.getByRole('button', { name: 'Choose due day' }));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('button', { name: 'Today' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Clear' })).toBeNull();
    unmount();
    render(<Harness initial="2020-01-01" clearable />);
    await userEvent.click(screen.getByRole('button', { name: 'Choose due day' }));
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Today' }));
    expect(screen.getByTestId('value')).toHaveTextContent(today);
    await userEvent.click(screen.getByRole('button', { name: 'Clear due day' }));
    expect(screen.getByTestId('value')).toBeEmptyDOMElement();
  });
});
