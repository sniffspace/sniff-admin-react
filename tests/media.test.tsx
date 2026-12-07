import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import MediaPage from '@/modules/media/MediaPage';
import MediaFormPage from '@/modules/media/MediaFormPage';
import MediaDetailPage from '@/modules/media/MediaDetailPage';
import { AuthProvider } from '@/context/AuthContext';

/* Media (the old admin's newsroom, owner 30 Nov 2026; laid out like the other modules 3 Dec 2026): the
   list opening each item's own page, the page itself, the edit form keeping old formatted text, the checks
   before saving, and what is sent to the server - files included. */
const ITEM = {
  id: 12, name: 'Sunday paper', media_type: 'link', link: 'https://news.example/a', pdf_name: '', url: 'https://news.example/a', publish_date: '2026-10-05',
  description: '<p>Old text</p><p>Second line &amp; more</p>', description_has_markup: true, image_name: 'paper.jpg', image_url: 'https://api.example.test/media/newsroom/paper.jpg',
  image_title: 'Front page', image_alt: 'The front page', sort_order: 4, enabled: true, created: '2026-10-05 14:05:00', updated: null, uploads_ready: false,
};
let calls: { method: string; path: string; body: unknown }[];
let item: typeof ITEM;

beforeEach(() => {
  calls = [];
  item = ITEM;
  localStorage.setItem('sniff-admin-token', 't');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator', permissions: ['media.view', 'media.edit'] }));
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^.*\/api/, '');
    const method = init?.method ?? 'GET';
    calls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body instanceof FormData ? 'form-data' : null });
    const data = path.startsWith('/auth/me')
      ? { user: { id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator' }, permissions: ['media.view', 'media.edit'] }
      : method === 'GET' && path.startsWith('/media/12')
        ? item
        : method === 'GET' && path.startsWith('/media')
          ? { rows: [ITEM, { ...ITEM, id: 11, name: 'Annual report', media_type: 'pdf', link: '', pdf_name: 'report.pdf', url: 'https://api.example.test/media/pdf/newsroom/report.pdf', image_url: null, enabled: false }], total: 2, page: 1, per_page: 25, total_pages: 1 }
          : { id: 12, enabled: false, name: 'p.jpg', url: null };
    return new Response(JSON.stringify({ success: '1', message: '', data }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const mount = (at: string) => {
  const router = createMemoryRouter(
    [
      { path: '/marketing/media', element: <MediaPage /> },
      { path: '/marketing/media/new', element: <MediaFormPage /> },
      { path: '/marketing/media/:id', element: <MediaDetailPage /> },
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
  it('lists each item with its kind, where it opens and whether the app shows it; the title opens the item’s page', async () => {
    mount('/marketing/media');
    const row = (await screen.findByText('Sunday paper')).closest('tr') as HTMLElement;
    expect(within(row).getByText('Article link')).toBeInTheDocument();
    expect(within(row).getByText('05/10/2026')).toBeInTheDocument();
    expect(within(row).getByText('Shown')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Sunday paper' })).toHaveAttribute('href', '/marketing/media/12');
    const pdf = screen.getByText('Annual report').closest('tr') as HTMLElement;
    expect(within(pdf).getByRole('link', { name: 'report.pdf' })).toHaveAttribute('href', 'https://api.example.test/media/pdf/newsroom/report.pdf');
    expect(within(pdf).getByText('Hidden')).toBeInTheDocument();
  });

  it('view: the facts, the old formatted description as plain text, the picture, and Edit', async () => {
    mount('/marketing/media/12');
    expect(await screen.findByRole('heading', { name: 'Sunday paper' })).toBeInTheDocument();
    expect(screen.getByText('05/10/2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'https://news.example/a' })).toHaveAttribute('href', 'https://news.example/a');
    expect(screen.getByText('05/10/2026, 2:05 pm')).toBeInTheDocument(); // the stored Sydney clock, never shifted
    expect(screen.getByText(/Old text\s+Second line & more/)).toBeInTheDocument(); // tags removed, never rendered
    expect(screen.queryByText(/<p>/)).toBeNull();
    expect(screen.getByRole('img', { name: 'The front page' })).toHaveAttribute('src', ITEM.image_url);
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/marketing/media/12/edit');
    expect(screen.queryByText(/does not show this item/)).toBeNull();
  });

  it('view: a hidden item says so, and Show in the app switches it back on', async () => {
    item = { ...ITEM, enabled: false };
    mount('/marketing/media/12');
    expect(await screen.findByText(/News room page does not show this item/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show in the app' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ path: '/media/12/status', body: { enabled: true } }));
  });

  it('edit: shows the stored values, warns about old formatting and about uploads being off, saves what is on the form and opens the item’s page', async () => {
    const router = mount('/marketing/media/12/edit');
    expect(await screen.findByDisplayValue('Sunday paper')).toBeInTheDocument();
    expect(screen.getByText(/old admin stored formatting/i)).toBeInTheDocument();
    expect(screen.getByText(/uploads are not set up on this server/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Replace picture')).toBeDisabled();
    expect(screen.getByRole('switch', { name: /Show on the app’s News room page/ })).toHaveAttribute('aria-checked', 'true');
    await userEvent.clear(screen.getByLabelText(/^Title/));
    await userEvent.type(screen.getByLabelText(/^Title/), 'Monday paper');
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save item' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.path === '/media/12')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ name: 'Monday paper', description: ITEM.description, media_type: 'link', link: 'https://news.example/a', publish_date: '2026-10-05', enabled: true });
    await waitFor(() => expect(router.state.location.pathname).toBe('/marketing/media/12'));
  });

  it('add: every missing field is named at once, a link must be a web address, and nothing is sent until then', async () => {
    mount('/marketing/media/new');
    await userEvent.click(await screen.findByRole('button', { name: 'Add item' }));
    const first = (await screen.findAllByRole('alert')).map((a) => a.textContent);
    expect(first).toEqual(expect.arrayContaining(['Please enter a title.', 'Please choose a publish date.']));
    await userEvent.type(screen.getByLabelText(/^Title/), 'New <item>');
    await userEvent.type(screen.getByLabelText(/^Article link/), 'news.example');
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }));
    const second = (await screen.findAllByRole('alert')).map((a) => a.textContent);
    expect(second).toEqual(expect.arrayContaining(['A title can’t contain < or >.', 'The article link must start with http:// or https://.', 'Please choose a publish date.']));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('add: a chosen picture is checked, then uploaded to the new item right after it is created, and the item’s page opens', async () => {
    const router = mount('/marketing/media/new');
    await userEvent.type(await screen.findByLabelText(/^Title/), 'New item');
    fireEvent.change(screen.getByLabelText(/^Publish date/), { target: { value: '2026-12-01' } });
    await userEvent.upload(screen.getByLabelText('Add picture'), new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The picture is too large. The limit is 5 MB.');
    await userEvent.upload(screen.getByLabelText('Add picture'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }));
    expect(screen.getByText(/p\.jpg · Uploaded when you save\./)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/marketing/media/12'));
    const writes = calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.path}`);
    expect(writes).toEqual(['POST /media', 'POST /media/12/image']);
    expect(calls.find((c) => c.method === 'POST' && c.path === '/media')?.body).toMatchObject({ name: 'New item', publish_date: '2026-12-01', media_type: 'link', enabled: true });
  });
});
