import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PageCue } from '@/components/common/PageCue';
import { ScrollArea } from '@/components/common/ScrollArea';

/**
 * Models a long admin screen with a toolbar and an independently measured list.
 *
 * @returns The list viewport.
 */
function openScreen() {
  Object.defineProperties(document.documentElement, {
    scrollHeight: { configurable: true, value: 2098 }, clientHeight: { configurable: true, value: 658 },
  });
  render(<><header><div id="page-cue-slot" /></header><main id="main">
    <button>Save changes</button>
    <ScrollArea label="Users"><p>Records</p></ScrollArea>
  </main><PageCue /></>);
  return screen.getByRole('region', { name: 'Users' });
}

it('offers page navigation when the rows fit, including a return at the bottom', () => {
  openScreen();
  const down = screen.getByRole('button', { name: 'Scroll down the page' });
  expect(down).toHaveAttribute('aria-controls', 'main');
  try {
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(1440);
    fireEvent.scroll(window);
    expect(screen.getByRole('button', { name: 'Back to top of page' })).toBeVisible();
  } finally {
    vi.restoreAllMocks();
  }
});

it('hands over to a reachable list arrow and returns when the list moves out of view', async () => {
  const list = openScreen();
  Object.defineProperties(list, {
    scrollHeight: { configurable: true, value: 1200 }, clientHeight: { configurable: true, value: 420 },
  });
  fireEvent.scroll(list);
  const control = screen.getByRole('button', { name: 'Scroll to more rows' });
  const box = vi.spyOn(control, 'getBoundingClientRect');
  box.mockReturnValue(new DOMRect(162, 1150, 44, 44));
  fireEvent.scroll(window);
  expect(screen.getByRole('button', { name: 'Scroll down the page' })).toBeVisible();
  box.mockReturnValue(new DOMRect(162, 538, 44, 44));
  fireEvent.scroll(window);
  expect(screen.queryByRole('button', { name: 'Scroll down the page' })).toBeNull();
  box.mockReturnValue(new DOMRect(162, window.innerHeight - 38, 44, 44));
  fireEvent.scroll(window);
  expect(screen.queryByRole('button', { name: 'Scroll down the page' })).toBeNull();
  box.mockReturnValue(new DOMRect(162, -120, 44, 44));
  fireEvent.scroll(window);
  expect(screen.getByRole('button', { name: 'Scroll down the page' })).toBeVisible();
  box.mockReturnValue(new DOMRect(162, 538, 44, 44));
  fireEvent.scroll(window);
  Object.defineProperty(list, 'scrollHeight', { value: 420 });
  fireEvent.scroll(list);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Scroll down the page' })).toBeVisible());
  vi.restoreAllMocks();
});

it('keeps the same action accessible in the toolbar on dense forms without covering Save', () => {
  openScreen();
  const button = screen.getByRole('button', { name: 'Scroll down the page' });
  const dock = button.parentElement!;
  const save = screen.getByRole('button', { name: 'Save changes' });
  const previous = document.elementsFromPoint;
  try {
    vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 602, 375, 44));
    document.elementsFromPoint = () => [save];
    fireEvent.scroll(window);
    const arrow = screen.getByRole('button', { name: 'Scroll down the page' });
    expect(document.getElementById('page-cue-slot')).toContainElement(arrow);
    document.elementsFromPoint = () => [];
    fireEvent.scroll(window);
    expect(document.getElementById('page-cue-slot')).toContainElement(arrow);
  } finally {
    document.elementsFromPoint = previous;
    vi.restoreAllMocks();
  }
});
