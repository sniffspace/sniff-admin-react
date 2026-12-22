import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ToastViewport } from '../src/components/common/Toast';
import { AuthProvider } from '../src/context/AuthContext';
import { toast } from '../src/hooks/useToast';
import { ApiError } from '../src/lib/http';
import LibraryPage from '../src/modules/builder/LibraryPage';
import RedirectsPage from '../src/modules/builder/RedirectsPage';
import { libraryApi, type LibraryRow } from '../src/modules/builder/library';
import { redirectsApi, type Redirect } from '../src/modules/builder/redirects';

const section: LibraryRow = { id: 4, key: 'park_hours', name: 'Park hours', description: '', state: 'published', live_version: 2, draft_version: null, updated_date: '2026-12-14 09:00:00', in_bin: false };
const redirect: Redirect = { id: 3, from_path: '/gone', to: { type: 'page', key: 'park', name: 'Quiet park', address: '/walks/park', in_bin: true }, status_code: 301, created_date: '2026-12-12 09:00:00', in_bin: true };
const paged = <T,>(rows: T[]) => ({ rows, total: rows.length, page: 1, per_page: 25, total_pages: 1 });

/**
 * Opens one of the builder's list screens as a publisher, with the toasts on screen.
 *
 * @param address - The list's address.
 * @returns Nothing. The screen is in the document.
 */
function open(address: string) {
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions: ['builder.view', 'builder.edit', 'builder.publish'] }));
  const router = createMemoryRouter([
    { path: '/marketing/pages/site/library/:kind', element: <LibraryPage /> },
    { path: '/marketing/pages/site/redirects', element: <RedirectsPage /> },
    { path: '*', element: <p>Elsewhere</p> },
  ], { initialEntries: [address] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <AuthProvider><RouterProvider router={router} /><ToastViewport /></AuthProvider>
  </QueryClientProvider>);
}

beforeEach(() => {
  localStorage.clear();
  toast._reset();
  vi.spyOn(redirectsApi, 'pages').mockResolvedValue([]);
});
afterEach(() => { vi.restoreAllMocks(); toast._reset(); });

it('says why a Saved section in use was not moved to the bin, and closes the question', async () => {
  const user = userEvent.setup();
  vi.spyOn(libraryApi, 'list').mockResolvedValue(paged([section]));
  vi.spyOn(libraryApi, 'move').mockRejectedValue(new ApiError('Used on 1 page: Quiet park. Take it off it first.', 409, 'in_use'));
  open('/marketing/pages/site/library/saved_section');
  await user.click(await screen.findByRole('button', { name: 'Actions for row 4' }));
  await user.click(screen.getByRole('menuitem', { name: 'Move to bin' }));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Move to bin' }));
  expect(await screen.findByText('Used on 1 page: Quiet park. Take it off it first.')).toBeInTheDocument();
  expect(screen.getByText('Saved section not moved to bin')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(libraryApi.move).toHaveBeenCalledWith('saved_section', 'park_hours', 'bin');
  expect(screen.queryByText('Saved section moved to bin')).toBeNull();
});

it('says why a template was not restored from the bin', async () => {
  const user = userEvent.setup();
  vi.spyOn(libraryApi, 'list').mockResolvedValue(paged([{ ...section, in_bin: true }]));
  vi.spyOn(libraryApi, 'move').mockRejectedValue(new ApiError('Another template is already called "Park hours". Choose another name.', 409, 'taken'));
  open('/marketing/pages/site/library/template');
  await user.click(await screen.findByRole('button', { name: 'Actions for row 4' }));
  await user.click(screen.getByRole('menuitem', { name: 'Restore template' }));
  expect(await screen.findByText('Another template is already called "Park hours". Choose another name.')).toBeInTheDocument();
  expect(screen.getByText('Template not restored')).toBeInTheDocument();
  expect(libraryApi.move).toHaveBeenCalledWith('template', 'park_hours', 'restore');
});

it('says why a redirect was not restored from the bin', async () => {
  const user = userEvent.setup();
  vi.spyOn(redirectsApi, 'list').mockResolvedValue(paged([redirect]));
  vi.spyOn(redirectsApi, 'move').mockRejectedValue(new ApiError('That page is in the bin. Restore it first, or choose another page.', 409, 'page_in_bin'));
  open('/marketing/pages/site/redirects');
  await user.click(await screen.findByRole('button', { name: 'Actions for row 3' }));
  await user.click(screen.getByRole('menuitem', { name: 'Restore redirect' }));
  expect(await screen.findByText('That page is in the bin. Restore it first, or choose another page.')).toBeInTheDocument();
  expect(screen.getByText('Redirect not restored')).toBeInTheDocument();
  expect(redirectsApi.move).toHaveBeenCalledWith(3, 'restore');
});

it('says when a redirect could not be moved to the bin, and closes the question', async () => {
  const user = userEvent.setup();
  vi.spyOn(redirectsApi, 'list').mockResolvedValue(paged([{ ...redirect, in_bin: false }]));
  vi.spyOn(redirectsApi, 'move').mockRejectedValue(new ApiError('Network error. Check your connection and try again.', 0, 'network'));
  open('/marketing/pages/site/redirects');
  await user.click(await screen.findByRole('button', { name: 'Actions for row 3' }));
  await user.click(screen.getByRole('menuitem', { name: 'Move to bin' }));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Move to bin' }));
  expect(await screen.findByText('Network error. Check your connection and try again.')).toBeInTheDocument();
  expect(screen.getByText('Redirect not moved to bin')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.queryByText('Redirect moved to bin')).toBeNull();
});
