import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PageCue } from '@/components/common/PageCue';

it('gives the map record list its own scroll control while the page arrow would cover it', () => {
  Object.defineProperties(document.documentElement, {
    scrollHeight: { configurable: true, value: 2000 }, clientHeight: { configurable: true, value: 640 },
  });
  render(<><main><aside aria-label="Map records" data-secondary-scroll="" /></main><PageCue /></>);
  const panel = screen.getByRole('complementary', { name: 'Map records' });
  const dock = screen.getByRole('button', { name: 'Scroll down the page' }).parentElement!;
  vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 580, 320, 44));
  const position = vi.spyOn(panel, 'getBoundingClientRect');
  position.mockReturnValue(new DOMRect(18, 500, 284, 180));
  fireEvent.scroll(window);
  expect(dock).toHaveAttribute('data-surface-overlap');
  position.mockReturnValue(new DOMRect(18, 270, 284, 180));
  fireEvent.scroll(window);
  expect(dock).not.toHaveAttribute('data-surface-overlap');
});
