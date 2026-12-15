import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RowActionsMenu } from '@/components/common/RowActionsMenu';
import { Pagination } from '@/components/common/Pagination';
import { PageSkeleton } from '@/components/common/States';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps a long row menu within a short viewport and allows a keyboard user to leave it', () => {
  vi.stubGlobal('innerHeight', 340);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(230);
  render(<RowActionsMenu rowId={1} items={['View', 'Edit', 'History'].map(label => ({ key: label, label }))} />);
  const trigger = screen.getByRole('button', { name: 'Actions for row 1' });
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(258, 148, 44, 44));
  fireEvent.click(trigger);
  const menu = screen.getByRole('menu');
  const height = Number.parseFloat(menu.style.maxHeight);
  expect(height).toBeGreaterThan(0);
  expect(height).toBeLessThanOrEqual(136);
  expect(screen.getByRole('menuitem', { name: 'View' })).toHaveFocus();
  fireEvent.keyDown(document, { key: 'End' });
  expect(screen.getByRole('menuitem', { name: 'History' })).toHaveFocus();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  fireEvent.keyDown(document, { key: 'Tab' });
  expect(screen.queryByRole('menu')).toBeNull();
});

it('reserves the shared record heading and action areas before detail data arrives', () => {
  const { container } = render(<PageSkeleton />);
  expect(container.querySelector('[data-skeleton="page"] [data-skeleton="actions"]')).not.toBeNull();
  expect(container.querySelectorAll('[data-skeleton-card]').length).toBeGreaterThanOrEqual(2);
  expect(container.textContent).toBe('');
});

it('names the current page with the compact count visible on phones, keeping destination names unchanged', () => {
  render(<Pagination pagination={{
    page: 1, per_page: 25, total_pages: 236000, previous_page: null, next_page: 2,
    from: 1, to: 25, pages: [1, 2, null, 236000], per_page_options: [25, 50],
    page_label: 'Page 1 of 236,000', compact_label: '1 / 236,000', summary: 'Showing 1–25 of 5,900,000',
  }} onPage={vi.fn()} onPerPage={vi.fn()} />);
  expect(screen.getByRole('button', { name: 'Page 1 / 236,000' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('button', { name: 'Page 236000' })).toBeVisible();
});
