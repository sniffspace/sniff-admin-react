import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PageCue } from '@/components/common/PageCue';

it.each(['paired selects', 'checkbox label'])('keeps the sides of the page arrow clear of %s above the save bar', scenario => {
  Object.defineProperties(document.documentElement, {
    scrollHeight: { configurable: true, value: 2200 },
    clientHeight: { configurable: true, value: 658 },
  });
  render(<><main><form>
    <select aria-label="Module"><option>All modules</option></select>
    <select aria-label="Show"><option>All permissions</option></select>
    <label><input type="checkbox" />Manage settings</label>
    <footer style={{ position: 'sticky', bottom: 0 }}><button type="submit">Save role</button></footer>
  </form></main><PageCue /></>);
  const button = screen.getByRole('button', { name: 'Scroll down the page' });
  const dock = button.parentElement!;
  const bar = screen.getByRole('button', { name: 'Save role' }).parentElement!;
  const module = screen.getByRole('combobox', { name: 'Module' });
  const show = screen.getByRole('combobox', { name: 'Show' });
  const label = screen.getByText('Manage settings');
  vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 602, 375, 44));
  vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 560, 375, 98));
  const original = document.elementsFromPoint;
  try {
    document.elementsFromPoint = (x, y) => {
      if (y >= 560) return [bar];
      if (scenario === 'checkbox label') return [label];
      // The arrow is centred in the eight-pixel gutter between the two columns.
      return x < 184 ? [module] : x > 192 ? [show] : [];
    };
    fireEvent.scroll(window);
    expect(dock).toHaveAttribute('data-surface-overlap');
    document.elementsFromPoint = (_x, y) => y >= 560 ? [bar] : [];
    fireEvent.scroll(window);
    expect(dock).not.toHaveAttribute('data-surface-overlap');
  } finally {
    document.elementsFromPoint = original;
    vi.restoreAllMocks();
  }
});

it('keeps an ordinary verification button clear when there is no sticky save bar', () => {
  Object.defineProperties(document.documentElement, {
    scrollHeight: { configurable: true, value: 1500 },
    clientHeight: { configurable: true, value: 658 },
  });
  render(<><main><button type="button">Send email code</button></main><PageCue /></>);
  const cue = screen.getByRole('button', { name: 'Scroll down the page' }).parentElement!;
  const send = screen.getByRole('button', { name: 'Send email code' });
  const previous = document.elementsFromPoint;
  try {
    vi.spyOn(cue, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 602, 375, 44));
    document.elementsFromPoint = () => [send];
    fireEvent.scroll(window);
    expect(cue).toHaveAttribute('data-surface-overlap');
    document.elementsFromPoint = () => [];
    fireEvent.scroll(window);
    expect(cue).not.toHaveAttribute('data-surface-overlap');
  } finally {
    document.elementsFromPoint = previous;
    vi.restoreAllMocks();
  }
});
