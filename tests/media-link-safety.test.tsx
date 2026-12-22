import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import MediaPage from '@/modules/media/MediaPage';
import MediaDetailPage from '@/modules/media/MediaDetailPage';
import { AuthProvider } from '@/context/AuthContext';
import { webAddress } from '@/lib/webAddress';

/* Security check (22 Dec 2026): a stored address that is not an http or https web address (the old admin and the
   database can hold anything) must never become a link the browser would run, whoever clicks it. */
const BAD = 'javascript:alert(document.domain)';
const ITEM = {
  id: 12, name: 'Sunday paper', media_type: 'link', link: BAD, pdf_name: '', url: BAD, publish_date: '2026-10-05',
  description: '', description_has_markup: false, image_name: '', image_url: null, image_title: '', image_alt: '', sort_order: 4, enabled: true,
  created: '2026-10-05 14:05:00', updated: null, uploads_ready: false,
};

beforeEach(() => {
  localStorage.setItem('sniff-admin-token', 't');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator', permissions: ['media.view', 'media.edit'] }));
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = String(input).replace(/^.*\/api/, '');
    const data = path.startsWith('/auth/me')
      ? { user: { id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator' }, permissions: ['media.view', 'media.edit'] }
      : path.startsWith('/media/12')
        ? ITEM
        : { rows: [ITEM], total: 1, page: 1, per_page: 25, total_pages: 1 };
    return new Response(JSON.stringify({ success: '1', message: '', data }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const mount = (at: string) => {
  const router = createMemoryRouter(
    [
      { path: '/marketing/media', element: <MediaPage /> },
      { path: '/marketing/media/:id', element: <MediaDetailPage /> },
    ],
    { initialEntries: [at] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
};

describe('stored web addresses', () => {
  it('webAddress keeps http and https addresses and refuses everything else', () => {
    expect(webAddress('https://news.example/a')).toBe('https://news.example/a');
    expect(webAddress('  http://news.example/a  ')).toBe('http://news.example/a');
    for (const bad of [BAD, 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x', '//evil.example/a', '/relative', 'mailto:a@b.c', '', null, undefined, 42]) {
      expect(webAddress(bad), String(bad)).toBeNull();
    }
  });

  it('the media list shows an unsafe stored address as plain text, never as a link', async () => {
    mount('/marketing/media');
    await screen.findByText('Sunday paper');
    expect(document.querySelector('a[href^="javascript" i]')).toBeNull();
    expect(screen.getByText(BAD)).toBeInTheDocument();
  });

  it('the media page shows an unsafe stored address as plain text, never as a link', async () => {
    mount('/marketing/media/12');
    await screen.findAllByText('Sunday paper');
    expect(document.querySelector('a[href^="javascript" i]')).toBeNull();
  });
});
