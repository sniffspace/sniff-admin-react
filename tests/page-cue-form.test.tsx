import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PageCue } from '@/components/common/PageCue';

it.each(['sticky', 'fixed'] as const)('keeps the page arrow clear of a %s form action bar', position => {
  Object.defineProperties(document.documentElement, {
    scrollHeight: { configurable: true, value: 2200 },
    clientHeight: { configurable: true, value: 740 },
  });
  render(<><main><form><button type="button">Choose photo</button><footer style={{ position, bottom: 0 }}>
    <button type="button">Cancel</button><button type="submit">Save changes</button>
  </footer></form></main><PageCue /></>);
  const cancel = screen.getByRole('button', { name: 'Cancel' });
  const photo = screen.getByRole('button', { name: 'Choose photo' });
  const bar = cancel.parentElement!;
  const dock = screen.getByRole('button', { name: 'Scroll down the page' }).parentElement!;
  vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 684, 390, 44));
  vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 670, 370, 70));
  const original = document.elementsFromPoint;
  try {
    document.elementsFromPoint = (_x, y) => y >= 670 ? [cancel, bar] : [];
    fireEvent.scroll(window);
    expect(Number.parseInt(dock.style.getPropertyValue('--credit-clearance'))).toBeLessThanOrEqual(-62);
    expect(dock).not.toHaveAttribute('data-surface-overlap');
    document.elementsFromPoint = (_x, y) => y >= 670 ? [cancel, bar] : [photo];
    fireEvent.scroll(window);
    expect(dock).toHaveAttribute('data-surface-overlap');
    document.elementsFromPoint = () => [];
    fireEvent.scroll(window);
    expect(dock.style.getPropertyValue('--credit-clearance')).toBe('0px');
    expect(dock).not.toHaveAttribute('data-surface-overlap');
  } finally {
    document.elementsFromPoint = original;
    vi.restoreAllMocks();
  }
});
