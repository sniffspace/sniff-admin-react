import studio from '../src/modules/builder/Studio.module.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, http } from '@/lib/http';
import AppPageEditPage from '@/modules/app-pages/AppPageEditPage';
import { appPagesApi, type AppPage } from '@/modules/app-pages/api';
import { brochureProblems } from '@/modules/app-pages/brochures';

const access = { edit: true };
vi.mock('@/context/useAuth', () => ({
  useAuth: () => ({ can: (...keys: string[]) => keys.every(key => key === 'pages.view' || (key === 'pages.edit' && access.edit)) }),
}));

const source = '/pages/brochure/items';
const original = { id: 15, title: 'Park guide', image: 'cover.jpg', download_url: 'park.pdf', file_size: '1.5', revision: 'previous' };
const created = { title: 'Training', image: 'https://files.example.org/card.jpg', download_url: 'https://files.example.org/guide.PDF', file_size: '0.01' };
const toggle = 'sections/brochure_download_section/enabled';
const page = {
  key: 'brochure', name: 'Brochure', path: '/brochure', group: 'Content pages', draft_token: '1.2', live: null,
  status: 'draft', draft: { version: 1, revision: 2, note: '', edit_count: 0, stale_count: 0, updated_by_name: 'Editor', updated_date: null },
  builder_layout: { start: '', current: '' }, page_fields: [], sections: [{
    id: 'brochure_download_section', type: 'brochure_download_section', label: 'Brochure downloads', heading: '', locked: false,
    switch: { path: toggle, current: true, value: true, start: true, edited: false },
    fields: [{
      path: 'sections/brochure_download_section/data/cards', label: 'Cards', kind: 'list', entry: 'Card', of: 'object',
      keys: [{ key: 'title', kind: 'text', label: 'Title', required: true }], fixed: true, locked: false, lock_reason: null, edited: true, min: 1, max: 24,
      value: [{ origin: 0, title: 'Static fallback card' }], start: [{ origin: 0, title: 'Previous fallback edit' }],
    }],
  }], changes: [], history: [], placeholders: [], uploads_ready: false, picture_base: null, table_ready: true,
} as AppPage;

afterEach(() => { vi.restoreAllMocks(); access.edit = true; });

/**
 * Opens a local brochure draft with isolated page and brochure APIs.
 * @param frame - Whether the visitor preview bridge is enabled.
 * @returns The local network spies and keyboard driver.
 */
function editor(frame = false) {
  vi.spyOn(appPagesApi, 'one').mockResolvedValue(frame
    ? { ...page, preview: { app_url: 'https://preview.example.org/brochure' } } as AppPage : page);
  const draft = vi.spyOn(appPagesApi, 'saveDraft').mockResolvedValue({ draft_token: '1.3', edit_count: 2, cleaned: [] });
  const get = vi.spyOn(http, 'get').mockResolvedValue({ rows: [original] });
  const post = vi.spyOn(http, 'post').mockResolvedValue({ id: 16, rows: [{ ...created, id: 16, revision: 'new' }, original] });
  const put = vi.spyOn(http, 'put').mockResolvedValue({ id: 15, rows: [{ ...original, title: 'Updated', revision: 'next' }] });
  const router = createMemoryRouter([{ path: '/marketing/pages/:key/edit', element: <AppPageEditPage /> }],
    { initialEntries: ['/marketing/pages/brochure/edit'] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return { get, post, put, draft, user: userEvent.setup() };
}

const add = () => screen.findByRole('button', { name: 'Add brochure' }, { timeout: 9000 });
const change = (label: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });

it('opens the live collection from Layers and publishes a new brochure only after review, preserving the page draft', async () => {
  const { user, get, post, draft } = editor();
  const button = await add();
  const layers = within(screen.getByRole('navigation', { name: 'Layers' }));
  expect(await layers.findByRole('button', { name: /Edit brochure.*Park guide/ })).toHaveAccessibleName('Edit brochure: Park guide PDF · 1.5 MB');
  expect(get).toHaveBeenCalledWith(source, expect.objectContaining({ signal: expect.anything() }));
  expect(screen.queryByText(/Previous fallback edit|Static fallback card/)).toBeNull();
  await user.click(layers.getByRole('switch', { name: 'Show Brochure downloads in the app' }));
  await user.click(button);
  change('Brochure title', ' Training ');
  change('PDF address', created.download_url);
  change('Cover picture address', created.image);
  change('File size (MB)', created.file_size);
  await user.click(screen.getByRole('button', { name: 'Review brochure' }));
  expect(post).not.toHaveBeenCalled();
  expect(within(screen.getByRole('dialog')).getByText(/immediately/i)).toBeVisible();
  const confirm = screen.getByRole('button', { name: 'Publish brochure' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(await layers.findByRole('button', { name: /Edit brochure.*Training/ })).toBeVisible();
  expect(post).toHaveBeenCalledExactlyOnceWith(source, created, { quiet: true });
  expect(draft).not.toHaveBeenCalled();
  expect(layers.getByRole('switch', { name: 'Show Brochure downloads in the app' })).toHaveAttribute('aria-checked', 'false');
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  expect(draft).toHaveBeenCalledWith('brochure', expect.objectContaining({ edits: expect.arrayContaining([
    { path: toggle, value: false }, { path: 'sections/brochure_download_section/data/cards', value: page.sections[0]!.fields[0]!.start },
  ]) }));
});

it('retains old filenames and a typed revision on conflict without silently resubmitting', async () => {
  const { user, put } = editor();
  put.mockRejectedValueOnce(new ApiError('Brochure changed elsewhere.', 409));
  const layers = within(await screen.findByRole('navigation', { name: 'Layers' }));
  await user.click(await layers.findByRole('button', { name: /Edit brochure.*Park guide/ }));
  change('Brochure title', 'Updated');
  await user.click(screen.getByRole('button', { name: 'Review brochure' }));
  await user.click(screen.getByRole('button', { name: 'Publish brochure' }));
  expect(await screen.findByText('Brochure changed elsewhere.')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Brochure title' })).toHaveValue('Updated');
  const { id, ...old } = original;
  expect(put).toHaveBeenCalledExactlyOnceWith(source + '/' + id, { ...old, title: 'Updated' }, { quiet: true });
  expect(screen.queryByRole('button', { name: /delete brochure/i })).toBeNull();
});

it('rejects invalid titles, insecure or non-file links and unsupported sizes before review', async () => {
  const { user, post } = editor();
  await user.click(await add());
  const examples = [
    ['<tag>', created.download_url, '', '1'], ['🐾', created.download_url, '', '1'],
    ['Guide', 'http://files.example.org/doc.pdf', '', '1'], ['Guide', 'https://files.example.org/doc.pdf?key=test', '', '1'],
    ['Guide', 'https://files.example.org/doc.exe', '', '1'], ['Guide', created.download_url, 'https://files.example.org/cover.svg', '1'],
    ['Guide', created.download_url, '', '0'], ['Guide', created.download_url, '', '0.001'], ['Guide', created.download_url, '', '1000'],
  ] as const;
  for (const [title, pdf, image, size] of examples) {
    change('Brochure title', title);
    change('PDF address', pdf);
    change('Cover picture address', image);
    change('File size (MB)', size);
    fireEvent.click(screen.getByRole('button', { name: 'Review brochure' }));
    expect(within(screen.getByRole('dialog')).getAllByRole('alert').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Publish brochure' })).toBeNull();
  }
  change('File size (MB)', '999.99');
  fireEvent.click(screen.getByRole('button', { name: 'Review brochure' }));
  expect(screen.getByRole('button', { name: 'Publish brochure' })).toBeEnabled();
  expect(post).not.toHaveBeenCalled();
});

it('accepts only the trusted visitor frame and refreshes it on a successful live update', async () => {
  const { user, put } = editor(true);
  await add();
  const frame = document.querySelector('iframe')!.contentWindow!;
  const origin = 'https://preview.example.org';
  const send = (id: unknown, sender = frame, from = origin) => act(() => {
    window.dispatchEvent(new MessageEvent('message', { source: sender, origin: from, data: { type: 'sniff:edit-brochure', id } }));
  });
  send(15, window);
  send(15, frame, 'https://untrusted.example.org');
  send(-1);
  send('15');
  expect(screen.queryByRole('dialog')).toBeNull();
  const refresh = vi.spyOn(frame, 'postMessage').mockImplementation(() => {});
  send(15);
  expect(await screen.findByRole('textbox', { name: 'Brochure title' })).toHaveValue(original.title);
  change('Brochure title', 'Updated');
  await user.click(screen.getByRole('button', { name: 'Review brochure' }));
  await user.click(screen.getByRole('button', { name: 'Publish brochure' }));
  expect(put).toHaveBeenCalledOnce();
  await waitFor(() => expect(refresh).toHaveBeenCalledWith({ type: 'sniffspace:brochures-updated' }, origin));
  act(() => { window.dispatchEvent(new MessageEvent('message', { source: frame, origin, data: { type: 'sniff:add-brochure' } })); });
  expect(await screen.findByRole('textbox', { name: 'Brochure title' })).toHaveValue('');
});

it('counts a committed write once and reloads just the list if the publication response lacks rows', async () => {
  const { get, post, draft, user } = editor();
  post.mockResolvedValueOnce({ id: 16, refresh_required: true });
  const layers = within(await screen.findByRole('navigation', { name: 'Layers' }));
  await layers.findByRole('button', { name: /Edit brochure.*Park guide/ });
  get.mockRejectedValueOnce(new ApiError('Please retry', 503));
  await user.click(await add());
  change('Brochure title', created.title);
  change('PDF address', created.download_url);
  change('File size (MB)', created.file_size);
  await user.click(screen.getByRole('button', { name: 'Review brochure' }));
  await user.click(screen.getByRole('button', { name: 'Publish brochure' }));
  const retry = await layers.findByRole('button', { name: 'Try again' });
  expect(layers.getByRole('button', { name: /Edit brochure.*Park guide/ })).toBeVisible();
  get.mockResolvedValueOnce({ rows: [original, { ...created, id: 16, revision: 'new' }] });
  await user.click(retry);
  expect(await layers.findByRole('button', { name: /Edit brochure.*Training/ })).toBeVisible();
  expect(post).toHaveBeenCalledOnce();
  expect(draft).not.toHaveBeenCalled();
});

it('does not request or expose the live catalogue with view-only access', async () => {
  access.edit = false;
  const { get } = editor();
  expect(screen.queryByRole('button', { name: 'Add brochure' })).toBeNull();
  expect(get).not.toHaveBeenCalled();
});

it('accepts the server limits and untouched zero sizes, rejecting changed or unsafe file addresses', () => {
  const file = (length: number, ext: string) => 'https://files.example.org/' + 'a'.repeat(length - 26 - ext.length) + ext;
  const limit = { title: 'é'.repeat(255), file_size: '999.99', download_url: file(255, '.pdf'), image: file(100, '.avif') };
  expect(brochureProblems(limit)).toEqual({});
  expect(Object.keys(brochureProblems({ ...limit, title: limit.title + 'a', download_url: file(256, '.pdf'), image: file(101, '.jpg') })))
    .toEqual(['title', 'download_url', 'image']);
  const old = { ...original, file_size: '0' };
  expect(brochureProblems({ ...old, title: 'New title' }, old)).toEqual({});
  expect(brochureProblems({ ...old, download_url: created.download_url }, old).file_size).toBeTruthy();
  for (const url of ['https://files.example.org/été.pdf', 'https://files.example.org/a@b.pdf', 'https://user@files.example.org/a.pdf']) {
    expect(brochureProblems({ ...created, download_url: url }).download_url).toBeTruthy();
  }
});

it('keeps Layers in the side panel at every width', async () => {
  editor();
  expect((await screen.findByRole('navigation', { name: 'Layers' })).className).toBe(studio.sideBody);
});
