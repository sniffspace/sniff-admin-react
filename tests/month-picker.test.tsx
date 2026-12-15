import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MonthPicker } from '@/components/common/MonthPicker';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T02:00:00Z') }); });
afterEach(() => { vi.useRealTimers(); });

const open = async (props: Partial<Parameters<typeof MonthPicker>[0]> = {}) => {
  const onChange = vi.fn();
  render(<MonthPicker label="Go to month" value="2026-12" onChange={onChange} {...props} />);
  const trigger = screen.getByRole('button', { name: 'Go to month: December 2026' });
  await userEvent.click(trigger);
  return { onChange, trigger, dialog: within(await screen.findByRole('dialog', { name: 'Go to month' })) };
};

describe('MonthPicker', () => {
  it('opens the admin month list on the shown year, marks the shown month and goes to the chosen one', async () => {
    const { onChange, trigger, dialog } = await open();
    expect(dialog.getAllByRole('button', { name: /^[A-Z][a-z]+ 2026$/ })).toHaveLength(12);
    const shown = dialog.getByRole('button', { name: 'December 2026' });
    expect(shown).toHaveAttribute('aria-pressed', 'true');
    expect(shown).toHaveFocus();
    await userEvent.click(dialog.getByRole('button', { name: 'Next year' }));
    await userEvent.click(dialog.getByRole('button', { name: 'March 2027' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('2027-03');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('moves by arrow keys, across the year end, and Escape changes nothing', async () => {
    const { onChange, trigger } = await open();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'January 2027' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    expect(screen.getByRole('button', { name: 'October 2026' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(onChange).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
  });

  it('keeps to the first and last month it is given', async () => {
    const { dialog } = await open({ min: '2026-11', max: '2027-01' });
    expect(dialog.getByRole('button', { name: 'October 2026' })).toBeDisabled();
    expect(dialog.getByRole('button', { name: 'November 2026' })).toBeEnabled();
    expect(dialog.getByRole('button', { name: 'Previous year' })).toBeDisabled();
    await userEvent.click(dialog.getByRole('button', { name: 'Next year' }));
    expect(dialog.getByRole('button', { name: 'January 2027' })).toBeEnabled();
    expect(dialog.getByRole('button', { name: 'February 2027' })).toBeDisabled();
    expect(dialog.getByRole('button', { name: 'Next year' })).toBeDisabled();
  });

  it('This month returns to the Sydney month', async () => {
    const onChange = vi.fn();
    render(<MonthPicker label="Go to month" value="2025-03" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Go to month: March 2025' }));
    await userEvent.click(screen.getByRole('button', { name: 'This month' }));
    expect(onChange).toHaveBeenCalledWith('2026-12');
  });
});
