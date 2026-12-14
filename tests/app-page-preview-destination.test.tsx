import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import AppPageEditPage from '@/modules/app-pages/AppPageEditPage';
import AppPageDetailPage from '@/modules/app-pages/AppPageDetailPage';
import { appPagesApi, type AppPage } from '@/modules/app-pages/api';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));

it('Preview opens the actual draft frame when an editor has a saved draft', async () => {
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
      { path: '/marketing/pages/:key', element: <AppPageDetailPage /> },
    ], { initialEntries: ['/marketing/pages/about/edit'] });
    render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole('button', { name: /^preview/i }));
    expect(await screen.findByRole('tab', { name: 'Page content' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTitle(/About Us with the draft/i)).toHaveAttribute('src', expect.stringContaining('page_preview=fixture'));
  } finally {
    read.mockRestore();
  }
});
