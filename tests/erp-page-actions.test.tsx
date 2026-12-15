import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { appPagesApi } from '@/modules/app-pages/api';
import { builderApi } from '@/modules/builder/api';
import AppPagesPage from '@/modules/app-pages/AppPagesPage';
import BuilderEntryPage from '@/modules/builder/BuilderEntryPage';

const rights = new Set(['pages.view', 'pages.edit', 'builder.view', 'builder.edit']);
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: (permission: string) => rights.has(permission) }) }));
const PAGE = {
  key: 'about', name: 'About Us', group: 'Content pages', path: '/about-us', draft_token: 'none', status: 'original' as const, live: null, draft: null,
  page_fields: [], picture_base: null, sections: [], changes: [], history: [], placeholders: ['{{SUPPORT_EMAIL}}'], uploads_ready: true, table_ready: true,
};

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each(['View', 'Edit'])('%s opens a known native page from the list even when the block service is offline', async action => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline fixture')));
  vi.spyOn(appPagesApi, 'list').mockResolvedValue({
    rows: [{ ...PAGE, id: 1, editor: 'native' }], total: 1, page: 1, per_page: 25, total_pages: 1,
    content_ready: true, table_ready: true, uploads_ready: true,
  });
  const entry = vi.spyOn(builderApi, 'entry').mockRejectedValue(new Error('Unavailable'));
  const native = vi.spyOn(appPagesApi, 'one').mockResolvedValue(PAGE);
  const router = createMemoryRouter([
    { path: '/marketing/pages', element: <AppPagesPage /> },
    { path: '/marketing/pages/:key', element: <BuilderEntryPage /> },
    { path: '/marketing/pages/:key/edit', element: <BuilderEntryPage /> },
  ], { initialEntries: ['/marketing/pages'] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>);
  await userEvent.click(await screen.findByRole('link', { name: action + ' About Us' }));
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/About Us/);
  expect(router.state.location.pathname).toBe('/marketing/pages/about' + (action === 'Edit' ? '/edit' : ''));
  expect(native).toHaveBeenCalledOnce();
  expect(entry).not.toHaveBeenCalled();
});
