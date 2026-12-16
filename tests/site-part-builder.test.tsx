import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import SharedPartPage from '@/modules/builder/SharedPartPage';
import { builderApi } from '@/modules/builder/api';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
afterEach(() => { vi.restoreAllMocks(); });

/**
 * Opens a stored shared part without a visitor preview URL.
 * @param part - The site area to edit.
 * @returns The mounted application.
 */
function openEditor(part: 'header' | 'footer') {
  vi.spyOn(builderApi, 'shared').mockResolvedValue({
    exists: true, content_type: 'blocks', name: 'Footer', address: '',
    live_version: 2, draft: null, draft_token: 'none', scheduled: [], serve_from_builder: true,
  });
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue({});
  vi.spyOn(builderApi, 'sharedVersion').mockResolvedValue({ hash: 'draft', content: {
    sections: [], navigation: part === 'header' ? [
      { slot: 'primary', title: 'Browse', links: [{ label: 'About us', target: '/about-us' }] },
    ] : [
      { slot: 'column.0', title: 'Explore', links: [{ label: 'Hidden news', target: '/news' }] },
      { slot: 'legal', title: 'Legal', links: [{ label: 'Privacy', target: '/privacy' }] },
    ], notice: { enabled: false, text: 'Dogs welcome', link_text: '', url: '' }, footer_settings: {
      show_columns: true, show_google: false, store_google_name: 'Hidden store', store_apple_name: 'Test app',
      copyright: 'Happy dogs {year}', support: { enabled: true, text: 'Visit Support', link_text: 'Support', url: '/support' },
    },
  } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const path = '/marketing/pages/site/:part/edit';
  const router = createMemoryRouter([{ path, element: <SharedPartPage /> }], { initialEntries: [path.replace(':part', part)] });
  return render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
}

test('the header navigator opens the logo controls and can restore a hidden top bar', async () => {
  openEditor('header');
  const tools = within(await screen.findByRole('region', { name: 'Site design settings' }));
  fireEvent.click(tools.getByRole('button', { name: 'Edit site logo' }));
  const logo = within(screen.getByRole('dialog', { name: 'Edit site logo' }));
  fireEvent.click(logo.getByRole('button', { name: 'Done' }));
  fireEvent.click(tools.getByRole('button', { name: 'Edit top bar' }));
  fireEvent.click(screen.getByLabelText('Show top bar'));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(within(screen.getByRole('region', { name: 'Page canvas' })).getByText('Dogs welcome')).toBeVisible();
});

test('a footer canvas link opens the right group and keeps other menus intact', async () => {
  openEditor('footer');
  const canvas = within(await screen.findByRole('region', { name: 'Page canvas' }));
  fireEvent.click(canvas.getByRole('button', { name: 'Edit link Privacy' }));
  const menu = within(screen.getByRole('dialog', { name: 'Edit menu' }));
  expect(menu.getByLabelText('Destination')).toHaveValue('/privacy');
  fireEvent.change(menu.getByLabelText('Link label'), { target: { value: 'Privacy policy' } });
  fireEvent.click(menu.getByRole('button', { name: 'Done' }));
  expect(canvas.getByText('Privacy policy')).toBeVisible();
  expect(canvas.getByText('Hidden news')).toBeVisible();
});

test('editing copyright only shows that part and leaves visitor links untouched', async () => {
  openEditor('footer');
  const tools = within(await screen.findByRole('region', { name: 'Site design settings' }));
  fireEvent.click(tools.getByRole('button', { name: 'Edit copyright and links' }));
  const copy = within(screen.getByRole('dialog', { name: 'Edit copyright and links' }));
  expect(copy.getByLabelText('Copyright text')).toHaveValue('Happy dogs {year}');
  expect(copy.queryByLabelText('Download heading')).toBeNull();
});
