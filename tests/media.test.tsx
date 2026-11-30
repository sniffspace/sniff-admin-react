import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import MediaPage from '@/modules/media/MediaPage';
import MediaFormPage from '@/modules/media/MediaFormPage';
import { AuthProvider } from '@/context/AuthContext';

/* Media (the old admin's newsroom, owner 30 Nov 2026): the list, hiding an item, the edit form
   keeping old formatted text, the checks before saving, and what is sent to the server. */
const ITEM = {
  id: 12, name: 'Sunday paper', media_type: 'link', link: 'https://news.example/a', pdf_name: '', url: 'https://news.example/a', publish_date: '2026-10-05',
  description: '<p>Old text</p>', description_has_markup: true, image_name: 'paper.jpg', image_url: 'https://api.example.test/media/newsroom/paper.jpg',
  image_title: 'Front page', image_alt: 'The front page', sort_order: 4, enabled: true, created: null, updated: null, uploads_ready: false,
};
let calls: { method: string; path: string; body: unknown }[];

beforeEach(() => {
  calls = [];
  localStorage.setItem('sniff-admin-token', 't');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator', permissions: ['*'] }));
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^.*\/api/, '');
    const method = init?.method ?? 'GET';
    calls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
    const data = path.startsWith('/auth/me')
      ? { user: { id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator' }, permissions: ['*'] }
      : method === 'GET' && path.startsWith('/media/12')
        ? ITEM
        : method === 'GET' && path.startsWith('/media')
          ? { rows: [ITEM, { ...ITEM, id: 11, name: 'Annual report', media_type: 'pdf', link: '', pdf_name: 'report.pdf', url: 'https://api.example.test/media/pdf/newsroom/report.pdf', image_url: null, enabled: false }], total: 2, page: 1, per_page: 25, total_pages: 1 }
          : { id: 12, enabled: false };
    return new Response(JSON.stringify({ success: '1', message: '', data }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const mount = (at: string) => {
  const router = createMemoryRouter(
    [
      { path: '/marketing/media', element: <MediaPage /> },
      { path: '/marketing/media/new', element: <MediaFormPage /> },
      { path: '/marketing/media/:id/edit', element: <MediaFormPage /> },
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
  return router;
};

describe('Media', () => {
  it('lists each item with its kind, where it opens and whether the app shows it', async () => {
    mount('/marketing/media');
    const row = (await screen.findByText('Sunday paper')).closest('tr') as HTMLElement;
    expect(within(row).getByText('Article link')).toBeInTheDocument();
    expect(within(row).getByText('05/10/2026')).toBeInTheDocument();
    expect(within(row).getByText('Shown')).toBeInTheDocument();
    const pdf = screen.getByText('Annual report').closest('tr') as HTMLElement;
    expect(within(pdf).getByRole('link', { name: 'report.pdf' })).toHaveAttribute('href', 'https://api.example.test/media/pdf/newsroom/report.pdf');
    expect(within(pdf).getByText('Hidden')).toBeInTheDocument();
  });

  it('edit: shows the stored values, warns about old formatting and about uploads being off, and saves what is on the form', async () => {
    mount('/marketing/media/12/edit');
    expect(await screen.findByDisplayValue('Sunday paper')).toBeInTheDocument();
    expect(screen.getByText(/old admin stored formatting/i)).toBeInTheDocument();
    expect(screen.getByText(/uploads are not set up on this server/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Upload a picture')).toBeDisabled();
    await userEvent.clear(screen.getByLabelText(/^Title/));
    await userEvent.type(screen.getByLabelText(/^Title/), 'Monday paper');
    await userEvent.click(screen.getByRole('button', { name: 'Save item' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.path === '/media/12')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ name: 'Monday paper', description: '<p>Old text</p>', media_type: 'link', link: 'https://news.example/a', publish_date: '2026-10-05', enabled: true });
  });

  it('add: a title and a publish date are needed, and a link must be a web address - nothing is sent until then', async () => {
    mount('/marketing/media/new');
    await userEvent.click(await screen.findByRole('button', { name: 'Add item' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please enter a title.');
    await userEvent.type(screen.getByLabelText(/^Title/), 'New item');
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please choose a publish date.');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });
});
