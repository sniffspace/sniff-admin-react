import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ServerTable } from '@/components/common/ServerTable';
import { paging } from './paging-fixtures';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));

/**
 * Renders a list before, during or after an uncached page request.
 *
 * @param page - Server page, absent while loading.
 * @param onPage - Request handler.
 * @returns The list and a separate focusable filter.
 */
function list(page: number | undefined, onPage: (page: number) => void) {
  return <>
    <button type="button">Filters</button>
    <ServerTable columns={[{ key: 'id', label: 'Number' }]} onPage={onPage} onPerPage={vi.fn()}
      isLoading={page === undefined} error={null}
      result={page === undefined ? undefined : {
        rows: [{ id: page }], page, per_page: 25, pagination: paging(page, 25, 75, 25),
      }} />
  </>;
}

it.each([
  [2, 'Next page', '{Enter}', 3, 'current'],
  [2, 'Previous page', ' ', 1, 'current'],
  [1, 'Next page', ' ', 2, 'Next page'],
  [1, 'Page 3', '{Enter}', 3, 'current'],
] as const)('recovers focus from page %i via %s after the loading gap', async (page, name, key, destination, expected) => {
  const onPage = vi.fn();
  const view = render(list(page, onPage));
  screen.getByRole('button', { name }).focus();
  await userEvent.keyboard(key);
  expect(onPage).toHaveBeenCalledExactlyOnceWith(destination);
  view.rerender(list(undefined, onPage));
  expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();
  view.rerender(list(destination, onPage));
  expect(screen.getByRole('button', expected === 'current' ? { current: 'page' } : { name: expected })).toHaveFocus();
});

it('respects a user who focuses the filter before the response arrives', async () => {
  const onPage = vi.fn();
  const view = render(list(2, onPage));
  screen.getByRole('button', { name: 'Next page' }).focus();
  await userEvent.keyboard('{Enter}');
  view.rerender(list(undefined, onPage));
  const filter = screen.getByRole('button', { name: 'Filters' });
  filter.focus();
  view.rerender(list(3, onPage));
  expect(filter).toHaveFocus();
});

it('never replays an abandoned request on a later navigation or refresh', async () => {
  const onPage = vi.fn();
  const view = render(list(2, onPage));
  screen.getByRole('button', { name: 'Next page' }).focus();
  await userEvent.keyboard('{Enter}');
  view.rerender(list(undefined, onPage));
  view.rerender(list(1, onPage));
  expect(document.body).toHaveFocus();
  view.rerender(list(undefined, onPage));
  view.rerender(list(3, onPage));
  expect(document.body).toHaveFocus();
});
