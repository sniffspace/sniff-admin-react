import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import SharedPartPage from '@/modules/builder/SharedPartPage';
import { builderApi } from '@/modules/builder/api';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
afterEach(() => { vi.restoreAllMocks(); });

/**
 * Opens a stored footer without a visitor preview URL.
 * @param edit - Whether the editor or revision view is requested.
 * @returns The mounted application.
 */
function openFooter(edit: boolean) {
  vi.spyOn(builderApi, 'shared').mockResolvedValue({
    exists: true, content_type: 'blocks', name: 'Footer', address: '',
    live_version: 2, draft: null, draft_token: 'none', scheduled: [], serve_from_builder: true,
  });
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue({});
  vi.spyOn(builderApi, 'sharedVersion').mockResolvedValue({ hash: 'draft', content: {
    sections: [], navigation: [
      { slot: 'column.0', title: 'Explore', links: [{ label: 'Hidden news', target: '/news' }] },
      { slot: 'legal', title: 'Legal', links: [{ label: 'Privacy', target: '/privacy' }] },
    ], footer_settings: {
      show_columns: false, show_google: false, store_google_name: 'Hidden store', store_apple_name: 'Test app',
      copyright: 'Happy dogs {year}', support: { enabled: true, text: 'Visit Support', link_text: 'Support', url: '/support' },
    },
  } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const path = '/marketing/pages/site/:part' + (edit ? '/edit' : '');
  const router = createMemoryRouter([{ path, element: <SharedPartPage /> }], { initialEntries: [path.replace(':part', 'footer')] });
  return render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
}

test('saved footer preview honours column visibility, legal links and desktop copy', async () => {
  openFooter(false);
  const preview = within(await screen.findByRole('region', { name: 'Menu preview' }));
  expect(preview.queryByText('Hidden news')).toBeNull();
  expect(preview.getByText('Privacy')).toBeVisible();
  expect(preview.queryByText('Hidden store')).toBeNull();
  expect(preview.getByText('Test app')).toBeVisible();
  expect(preview.getByText(/Happy dogs \d{4}/)).toBeVisible();
  expect(preview.getByText('Visit Support')).toBeVisible();
  fireEvent.click(preview.getByRole('button', { name: 'Phone' }));
  expect(preview.queryByText('Test app')).toBeNull();
  expect(preview.getByText('Privacy')).toBeVisible();
});

test('disconnected footer canvas still displays saved content and opens its editor', async () => {
  openFooter(true);
  const canvas = within(await screen.findByRole('region', { name: 'Page canvas' }));
  expect(canvas.getByText('Visit Support')).toBeVisible();
  fireEvent.click(canvas.getByRole('button', { name: 'Customise footer' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Edit footer content' }));
  expect(dialog.getByRole('button', { name: 'Back to canvas' })).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Done' }));
  expect(screen.getByRole('region', { name: 'Page canvas' }).closest('[data-pane]')).toHaveAttribute('data-pane', 'canvas');
});
