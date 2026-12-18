import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import AppPageEditPage from '@/modules/app-pages/AppPageEditPage';
import { appPagesApi, type AppPage } from '@/modules/app-pages/api';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));

it('Preview shows the saved draft as a visitor sees it, without leaving the editor', async () => {
  const page = {
    key: 'about', name: 'About Us', path: '/about-us', group: 'Content pages', status: 'draft', table_ready: true,
    draft_token: '1.1', sections: [], changes: [], history: [], placeholders: [],
    draft: { version: 1, note: '', edit_count: 1, stale_count: 0 },
    preview: { app_url: 'https://app.example.test/about-us', draft_url: 'https://app.example.test/about-us?page_preview=fixture' },
  } as unknown as AppPage;
  const read = vi.spyOn(appPagesApi, 'one').mockResolvedValue(page);
  try {
    const router = createMemoryRouter([
      { path: '/marketing/pages/:key/edit', element: <AppPageEditPage /> },
      { path: '/marketing/pages/:key', element: <p>Another screen</p> },
    ], { initialEntries: ['/marketing/pages/about/edit'] });
    render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole('button', { name: 'Preview' }));
    expect(screen.getByTitle('About Us as a visitor sees it')).toHaveAttribute('src', expect.stringContaining('page_preview=fixture'));
    expect(router.state.location.pathname).toBe('/marketing/pages/about/edit');
    await userEvent.click(screen.getByRole('button', { name: 'Back to editing' }));
    expect(screen.queryByTitle('About Us as a visitor sees it')).toBeNull();
  } finally {
    read.mockRestore();
  }
});
