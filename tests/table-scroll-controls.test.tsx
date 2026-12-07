import { paging } from './paging-fixtures';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ScrollArea } from '@/components/common/ScrollArea';
import { Pagination } from '@/components/common/Pagination';

it('offers one direction, switches at the last row and hides the cue when the content fits', () => {
  render(<ScrollArea label="Booking history rows"><div>History</div></ScrollArea>);
  const area = screen.getByRole('region', { name: 'Booking history rows' });
  const scrollBy = vi.fn();
  const scrollTo = vi.fn();
  Object.defineProperties(area, {
    scrollHeight: { configurable: true, value: 900 }, clientHeight: { configurable: true, value: 300 },
    scrollBy: { value: scrollBy }, scrollTo: { value: scrollTo },
  });
  fireEvent.scroll(area);
  fireEvent.click(screen.getByRole('button', { name: 'Scroll to more rows' }));
  expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 244 }));
  area.scrollTop = 600;
  fireEvent.scroll(area);
  expect(screen.queryByRole('button', { name: 'Scroll to more rows' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Back to first row' }));
  expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
  Object.defineProperty(area, 'scrollHeight', { value: 300 });
  fireEvent.scroll(area);
  expect(screen.queryByRole('button')).toBeNull();
});

it('uses the returned row count on a partial page and never shows a reversed range on an empty page', () => {
  const props = { onPage: vi.fn(), onPerPage: vi.fn() };
  const view = render(<Pagination {...props} pagination={paging(4, 25, 92, 17)} />);
  expect(screen.getByText('Showing 76–92 of 92')).toBeVisible();
  view.rerender(<Pagination {...props} pagination={paging(4, 25, 92, 0)} />);
  expect(screen.getByText('No rows on this page · 92 records')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Previous page' })).toBeEnabled();
});

it('requests precisely the destinations and sizes supplied in JSON', () => {
  const onPage = vi.fn();
  const onPerPage = vi.fn();
  render(<Pagination pagination={{ ...paging(8, 25, 210, 25), previous_page: 3, next_page: 9, summary: 'Server count', per_page_options: [25, 75] }} onPage={onPage} onPerPage={onPerPage} />);
  expect(screen.getByText('Server count')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
  expect(onPage).toHaveBeenCalledWith(3);
  fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '75' } });
  expect(onPerPage).toHaveBeenCalledWith(75);
});
