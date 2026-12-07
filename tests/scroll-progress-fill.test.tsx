import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ScrollArea } from '@/components/common/ScrollArea';

it('fills only the scrolled list and keeps its control with pagination at each boundary', () => {
  render(<>
    <ScrollArea label="Bookings" footer={<nav aria-label="Booking pages">Page 1</nav>}><p>Visits</p></ScrollArea>
    <ScrollArea label="Reviews"><p>Reviews</p></ScrollArea>
  </>);
  const visits = screen.getByRole('region', { name: 'Bookings' });
  const comments = screen.getByRole('region', { name: 'Reviews' });
  for (const list of [visits, comments]) {
    Object.defineProperties(list, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
    });
    fireEvent.scroll(list);
  }
  const bookings = within(visits.parentElement!).getByRole('button');
  const reviews = within(comments.parentElement!).getByRole('button');
  expect(bookings.parentElement).toBe(screen.getByRole('navigation', { name: 'Booking pages' }).parentElement);
  for (const [offset, fill] of [[-5, 0], [150, 25], [300, 50], [600, 100], [900, 100], [90, 15], [0, 0]] as const) {
    visits.scrollTop = offset;
    fireEvent.scroll(visits);
    expect(bookings.style.getPropertyValue('--scroll-fill')).toBe(`${fill}%`);
    expect(bookings.dataset.direction).toBe(fill === 100 ? 'up' : 'down');
    expect(reviews.style.getPropertyValue('--scroll-fill')).toBe('0%');
  }
  Object.defineProperty(visits, 'scrollHeight', { configurable: true, value: 400 });
  fireEvent.resize(window);
  expect(bookings).not.toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'Booking pages' })).toBeVisible();
});
