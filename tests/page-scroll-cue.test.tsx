import { PageCue } from '@/components/common/PageCue';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ScrollArea } from '@/components/common/ScrollArea';

it('anchors each control to its own list even when the surrounding document scrolls', () => {
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2000 });
  render(<><ScrollArea label="Visits"><ul><li>Visit</li></ul></ScrollArea><ScrollArea label="Other records"><p>Short list</p></ScrollArea></>);
  const list = screen.getByRole('region', { name: 'Visits' });
  Object.defineProperties(list, { scrollHeight: { configurable: true, value: 950 }, clientHeight: { configurable: true, value: 250 } });
  const scrollBy = vi.fn();
  const scrollTo = vi.fn();
  Object.assign(list, { scrollBy, scrollTo });
  const surface = within(list.parentElement!);
  fireEvent.scroll(list);
  fireEvent.click(surface.getByRole('button', { name: 'Scroll to more rows' }));
  expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 194 }));
  list.scrollTop = 700;
  fireEvent.scroll(list);
  fireEvent.scroll(window);
  fireEvent.click(surface.getByRole('button', { name: 'Back to first row' }));
  expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
  expect(screen.getAllByRole('button')).toHaveLength(1);
  expect(within(screen.getByRole('region', { name: 'Other records' }).parentElement!).queryByRole('button')).toBeNull();
});

it('keeps the document control out of a calendar that owns an agenda scroller below the fold', () => {
  Object.defineProperties(document.documentElement, {
    scrollHeight: { configurable: true, value: 2000 }, clientHeight: { configurable: true, value: 600 },
  });
  render(<><main><section data-scroll-scope="agenda"><p>Loading agenda…</p></section></main><PageCue /></>);
  fireEvent.scroll(window);
  expect(screen.queryByRole('button', { name: 'Scroll down the page' })).toBeNull();
});
