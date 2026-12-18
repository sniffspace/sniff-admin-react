import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/http';
import { builderApi, type BuilderEntry } from '../src/modules/builder/api';
import { appPagesApi, type AppPage } from '../src/modules/app-pages/api';
import AppPagesPage from '../src/modules/app-pages/AppPagesPage';
import BuilderEntryPage from '../src/modules/builder/BuilderEntryPage';
import BuilderPagesPage from '../src/modules/builder/BuilderPagesPage';

const permissions = new Set(['pages.view', 'pages.edit', 'builder.view', 'builder.edit', 'builder.publish']);
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: (permission: string) => permissions.has(permission) }) }));
const record: BuilderEntry = {
  exists: true, content_type: 'blocks', name: 'Park guide', address: '/walks/quiet-parks',
  live_version: 1, draft: { version: 2, hash: 'two' }, draft_token: '2.1',
  scheduled: [], serve_from_builder: true, editor_frame_url: 'https://visitor.example.test/frame',
};

/**
 * Opens one real Pages route with network requests blocked.
 *
 * @param path - The location under Marketing and Pages.
 * @returns A keyboard and pointer controller.
 */
function open(path: string) {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('No external calls in this fixture.')));
  const router = createMemoryRouter([
    { path: '/marketing/pages', element: <AppPagesPage /> },
    { path: '/marketing/pages/new', element: <BuilderPagesPage /> },
    { path: '/marketing/pages/guide/edit', element: <p>Editor opened</p> },
    { path: '/marketing/pages/:key', element: <BuilderEntryPage /> },
    { path: '/marketing/pages/:key/edit', element: <BuilderEntryPage /> },
  ], { initialEntries: ['/marketing/pages' + path] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return userEvent.setup();
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps New page out of a read-only list when the builder table is unavailable', async () => {
  vi.spyOn(appPagesApi, 'list').mockResolvedValue({
    rows: [], total: 0, page: 1, per_page: 25, total_pages: 0, content_ready: true, uploads_ready: true, table_ready: false,
  });
  open('');
  await screen.findByText(/table is not set up/);
  expect(screen.queryByRole('link', { name: 'New page' })).toBeNull();
});

it('validates a draft locally, previews its address and opens the new page editor after one save', async () => {
  const create = vi.spyOn(builderApi, 'create').mockResolvedValue({ key: 'guide' });
  const user = open('/new');
  expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/marketing/pages');
  const name = screen.getByRole('textbox', { name: 'Page name' });
  const slug = screen.getByRole('textbox', { name: 'Page address' });
  expect(name).toHaveAttribute('maxlength', '150');
  expect(slug).toHaveAttribute('maxlength', '100');
  fireEvent.change(name, { target: { value: '  Park guide ' } });
  fireEvent.change(slug, { target: { value: 'walks//<script>' } });
  const submit = screen.getByRole('button', { name: 'Create draft' });
  await user.click(submit);
  expect(screen.getByRole('alert')).toHaveTextContent(/lower-case letters/);
  expect(slug).toHaveFocus();
  expect(create).not.toHaveBeenCalled();
  fireEvent.change(slug, { target: { value: 'walks/quiet-parks' } });
  expect(screen.getByText('/walks/quiet-parks')).toBeVisible();
  await user.click(submit);
  expect(await screen.findByText('Editor opened')).toBeVisible();
  expect(create).toHaveBeenCalledExactlyOnceWith('Park guide', 'walks/quiet-parks');
});

it('makes the address from the page name until the address is typed by hand', async () => {
  const user = open('/new');
  const name = screen.getByRole('textbox', { name: 'Page name' });
  const slug = screen.getByRole('textbox', { name: 'Page address' });
  await user.type(name, 'Café & Dog Parks: Brisbane!');
  expect(slug).toHaveValue('cafe-and-dog-parks-brisbane');
  fireEvent.change(name, { target: { value: 'a'.repeat(99) + ' bc' } });
  expect(slug).toHaveValue('a'.repeat(99));
  fireEvent.change(slug, { target: { value: 'walks/brisbane' } });
  fireEvent.change(name, { target: { value: 'Brisbane walks' } });
  expect(slug).toHaveValue('walks/brisbane');
  // An emptied address is made from the name again.
  fireEvent.change(slug, { target: { value: '' } });
  fireEvent.change(name, { target: { value: 'Gold Coast walks' } });
  expect(slug).toHaveValue('gold-coast-walks');
});

it('puts a refused address back in its box, with the reason under it', async () => {
  vi.spyOn(builderApi, 'create').mockRejectedValue(new ApiError('A redirect already uses this address. Choose another address.', 409, 'address_taken'));
  const user = open('/new');
  await user.type(screen.getByRole('textbox', { name: 'Page name' }), 'Park guide');
  await user.click(screen.getByRole('button', { name: 'Create draft' }));
  const slug = screen.getByRole('textbox', { name: 'Page address' });
  expect(await screen.findByRole('alert')).toHaveTextContent('A redirect already uses this address.');
  expect(slug).toHaveAttribute('aria-invalid', 'true');
  expect(slug).toHaveAccessibleDescription(/A redirect already uses this address/);
  await waitFor(() => expect(slug).toHaveFocus());
});

it('shows a read-only page preview, switches to the published version and asks before publishing', async () => {
  vi.spyOn(builderApi, 'entry').mockResolvedValue(record);
  const versions = vi.spyOn(builderApi, 'version').mockResolvedValue({ hash: 'two', content: { sections: [] } });
  vi.spyOn(builderApi, 'parts').mockResolvedValue({ header: null, footer: null, saved: {} });
  const catalogue = vi.spyOn(builderApi, 'catalogue');
  const publish = vi.spyOn(builderApi, 'publish').mockRejectedValue(new Error('Publishing must not run.'));
  const user = open('/guide');
  expect(await screen.findByRole('link', { name: 'Edit page' })).toHaveAttribute('href', '/marketing/pages/guide/edit');
  expect(await screen.findByTitle('Page canvas')).toBeVisible();
  expect(versions.mock.calls[0]?.[1]).toBe(2);
  await user.click(screen.getByRole('button', { name: 'Published' }));
  await waitFor(() => expect(versions.mock.calls.at(-1)?.[1]).toBe(1));
  expect(catalogue).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Publish draft' }));
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(publish).not.toHaveBeenCalled();
});

it('keeps a binned page out of the editor even at a direct edit address', async () => {
  vi.spyOn(builderApi, 'entry').mockResolvedValue({ ...record, in_bin: true });
  const versions = vi.spyOn(builderApi, 'version');
  const catalogue = vi.spyOn(builderApi, 'catalogue');
  open('/old/edit');
  expect(await screen.findByText(/in the bin/)).toBeVisible();
  expect(versions).not.toHaveBeenCalled();
  expect(catalogue).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: 'Back to pages' })).toHaveAttribute('href', '/marketing/pages');
});

it('shows one panel when switching between a built-in page setting and the design library', async () => {
  const layout = JSON.stringify({ version: 1, order: ['banner'], names: {}, styles: {}, blocks: [], hidden: [] });
  const page = {
    key: 'about', name: 'About SniffSpace', path: '/about', group: 'Content pages', draft_token: 'none',
    status: 'original', live: null, draft: null, page_fields: [], changes: [], history: [],
    sections: [{ id: 'banner', label: 'Top banner', description: '', type: 'hero', heading: 'About', locked: false,
      fields: [], switch: { path: 'sections/banner/enabled', start: true, current: true, value: true, edited: false } }],
    placeholders: [], picture_base: '', uploads_ready: true, table_ready: true, builder_layout: { current: layout, start: layout },
  } as AppPage;
  vi.spyOn(builderApi, 'entry').mockResolvedValue({ ...record, content_type: 'edits' });
  vi.spyOn(appPagesApi, 'one').mockResolvedValue(page);
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue({});
  vi.spyOn(builderApi, 'styles').mockResolvedValue({});
  const user = open('/about/edit');
  const layers = await screen.findByRole('navigation', { name: 'Layers' });
  expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();
  const banner = within(layers).getByRole('button', { name: 'Top banner' });
  await user.click(banner);
  expect(screen.getByRole('dialog', { name: 'Top banner' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Add block' }));
  expect(await screen.findByRole('dialog', { name: 'Add block' })).toBeVisible();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  await user.click(banner);
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Top banner');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
});
