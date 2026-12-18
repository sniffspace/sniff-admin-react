import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { builderApi } from '../src/modules/builder/api';
import { appPagesApi, type AppPageRow } from '../src/modules/app-pages/api';
import AppPagesPage from '../src/modules/app-pages/AppPagesPage';

const permissions = new Set(['pages.view', 'builder.view', 'builder.edit', 'builder.publish']);
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: (permission: string) => permissions.has(permission) }) }));
const page: AppPageRow = {
  id: -18, key: 'parks', editor: 'blocks', name: 'Parks', path: '/parks', group: 'Content pages', status: 'draft',
  live: { version: 3, edit_count: 1, published_by_name: 'Writer', published_date: '2026-12-11 11:00:00' },
  draft: { version: 4, edit_count: 2, updated_by_name: 'Writer', updated_date: '2026-12-12 14:00:00' },
  draft_token: '4.7', removable: true, in_bin: false,
};
const trash = { ...page, in_bin: true, trashed_at: '2026-12-15 08:00:00' };
/**
 * Opens a row menu on the actual Pages screen without accessing the network.
 *
 * @param row - Page summary from the directory.
 * @returns Pointer and keyboard controls.
 */
async function open(row: AppPageRow) {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('No network allowed')));
  vi.spyOn(appPagesApi, 'list').mockResolvedValue({
    rows: [row], total: 1, page: 1, per_page: 25, total_pages: 1, content_ready: true, uploads_ready: true, table_ready: true,
  });
  const router = createMemoryRouter([{ path: '/marketing/pages', element: <AppPagesPage /> }],
    { initialEntries: ['/marketing/pages' + (row.in_bin ? '?state=bin' : '')] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  await user.click(await screen.findByRole('button', { name: 'Actions for row -18' }, { timeout: 10000 }));
  return user;
}
afterEach(() => {
  permissions.add('builder.publish');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('moves the exact confirmed revision to Trash without silently fetching a newer version', async () => {
  const save = vi.spyOn(builderApi, 'pageLocation').mockResolvedValue({});
  const entry = vi.spyOn(builderApi, 'entry');
  const user = await open(page);
  expect(screen.queryByRole('menuitem', { name: 'Delete permanently' })).toBeNull();
  await user.click(screen.getByRole('menuitem', { name: 'Move to Trash' }));
  expect(save).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Move to Trash' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith('parks', true, '4.7', 3));
  expect(entry).not.toHaveBeenCalled();
});

it('keeps restore separate and needs typed confirmation before permanent deletion from Trash', async () => {
  const remove = vi.spyOn(builderApi, 'deletePermanently').mockResolvedValue({});
  const user = await open(trash);
  expect(screen.getByRole('menuitem', { name: 'Restore page' })).toBeTruthy();
  expect(screen.queryByRole('menuitem', { name: 'Edit page' })).toBeNull();
  await user.click(screen.getByRole('menuitem', { name: 'Delete permanently' }));
  const dialog = within(screen.getByRole('alertdialog'));
  const button = dialog.getByRole('button', { name: 'Delete permanently' });
  await user.click(button);
  expect(remove).not.toHaveBeenCalled();
  await user.type(dialog.getByRole('textbox'), 'DELETE');
  await user.click(button);
  await waitFor(() => expect(remove).toHaveBeenCalledWith('parks', 18, trash.trashed_at, '4.7', 3));
  expect(remove).toHaveBeenCalledTimes(1);
});

it('can retain a newer draft when the publisher withdraws a page', async () => {
  const withdraw = vi.spyOn(builderApi, 'unpublishPage').mockResolvedValue({});
  const user = await open(page);
  await user.click(screen.getByRole('menuitem', { name: 'Switch to draft' }));
  await user.click(screen.getByRole('button', { name: 'Switch to draft' }));
  await waitFor(() => expect(withdraw).toHaveBeenCalledWith('parks', '4.7', 3));
});

it('schedules the draft directly from the Pages list and offers a Sydney time', async () => {
  const user = await open(page);
  await user.click(screen.getByRole('menuitem', { name: 'Schedule draft' }));
  expect(await screen.findByLabelText('Time (Sydney)')).toBeTruthy();
  expect(screen.getByText(/Version 4 replaces/)).toBeTruthy();
});
for (const key of ['home', 'parks']) {
  it('hides destructive controls for ' + (key === 'home' ? 'the homepage' : 'a restricted editor'), async () => {
    if (key !== 'home') permissions.delete('builder.publish');
    await open({ ...page, key });
    expect(screen.queryByRole('menuitem', { name: /trash|delete|switch to draft/i })).toBeNull();
  });
}
