import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import BuilderEntryPage from '@/modules/builder/BuilderEntryPage';
import SharedPartPage from '@/modules/builder/SharedPartPage';
import LibraryEntryPage from '@/modules/builder/LibraryEntryPage';
import { builderApi, type BuilderEntry } from '@/modules/builder/api';
import { libraryApi } from '@/modules/builder/library';
import { appPagesApi, type AppPage } from '@/modules/app-pages/api';

/* A page, the header, the footer and a saved design are looked at on one screen: the same bar, the same
   place for the page and the same panel as their editor, so nothing has to be found again. */
let rights: Set<string>;
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: (permission: string) => rights.has(permission) }) }));

const FRAME = 'https://visitor.example.test/frame';
const builder: BuilderEntry = {
  exists: true, content_type: 'blocks', name: 'Park guide', address: '/walks/guide', public_url: 'https://visitor.example.test/walks/guide',
  live_version: 1, draft: { version: 2, hash: 'two' }, draft_token: '2.1',
  scheduled: [], serve_from_builder: true, editor_frame_url: FRAME,
};
const original = {
  key: 'about', name: 'About Us', group: 'Content pages', path: '/about-us', draft_token: '5.1', status: 'draft', sections: [], page_fields: [], changes: [
    { path: 'sections/hero/data/title', section: 'Top banner', label: 'Title', kind: 'text', format: 'text', from: 'About Us', to: 'About Sniffspace' },
  ],
  live: { version: 4, published_date: '2026-12-01 09:00:00', published_by_name: 'Ava', stale_count: 0 },
  draft: { version: 5, revision: 1, note: 'New title', edit_count: 1, stale_count: 0, updated_by_name: 'Blake', updated_date: '2026-12-08 10:00:00' },
  history: [{ version: 4, state: 'published', published_date: '2026-12-01 09:00:00', published_by_name: 'Ava', edit_count: 3, note: '' },
    { version: 3, state: 'archived', published_date: '2026-11-01 09:00:00', published_by_name: 'Ava', edit_count: 2, note: '' }],
  placeholders: [], uploads_ready: true, table_ready: true,
  preview: { app_url: 'https://visitor.example.test/about-us', draft_url: 'https://visitor.example.test/about-us?page_preview=x', ticket: 'x' },
} as unknown as AppPage;

/**
 * Opens one address of the page builder with every server answer prepared.
 *
 * @param path - The address after /marketing/pages/.
 * @param state - What the screen before it handed over.
 * @returns A keyboard and pointer controller.
 */
function open(path: string, state?: unknown) {
  const base = '/marketing/pages/';
  const router = createMemoryRouter([
    { path: base + 'site/library/:kind/:key', element: <LibraryEntryPage /> },
    { path: base + 'site/:part', element: <SharedPartPage /> },
    { path: base + ':key', element: <BuilderEntryPage /> },
  ], { initialEntries: [{ pathname: base + path, state }] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
  return userEvent.setup();
}

beforeEach(() => {
  rights = new Set(['pages.view', 'pages.edit', 'builder.view', 'builder.edit', 'builder.publish']);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('No external calls in this fixture.')));
  vi.spyOn(builderApi, 'entry').mockImplementation(async key => key === 'about' ? { ...builder, content_type: 'legacy' } : builder);
  vi.spyOn(builderApi, 'entryOf').mockResolvedValue({ ...builder, name: 'Park hours', address: '' });
  vi.spyOn(builderApi, 'shared').mockResolvedValue({ ...builder, address: '' });
  const content = { sections: [], navigation: [], notice: { enabled: false, text: '', link_text: '', url: '' }, footer_settings: {} };
  const answer = async (version: number) => ({ hash: version === 2 ? 'two' : 'one', content });
  vi.spyOn(builderApi, 'version').mockImplementation((_key, version) => answer(version));
  vi.spyOn(builderApi, 'versionOf').mockImplementation((_kind, _key, version) => answer(version));
  vi.spyOn(builderApi, 'sharedVersion').mockImplementation((_key, version) => answer(version));
  vi.spyOn(builderApi, 'parts').mockResolvedValue({ header: null, footer: null, saved: {} });
  vi.spyOn(builderApi, 'history').mockResolvedValue({ total: 2, rows: [
    { version: 2, state: 'draft', is_live: false, published_date: null, updated_date: '2026-12-14 10:00:00' },
    { version: 1, state: 'published', is_live: true, published_date: '2026-12-10 09:00:00', updated_date: '2026-12-10 09:00:00' },
  ] });
  vi.spyOn(libraryApi, 'used').mockResolvedValue({ checked: true, note: null, blocking: 0, used: [] });
  vi.spyOn(appPagesApi, 'one').mockResolvedValue(original);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const places = [
  { path: 'guide', name: 'Park guide', edit: 'Edit page', back: '/marketing/pages' },
  { path: 'about', name: 'About Us', edit: 'Edit page', back: '/marketing/pages' },
  { path: 'site/header', name: 'Header', edit: 'Edit header', back: '/marketing/pages' },
  { path: 'site/footer', name: 'Footer', edit: 'Edit footer', back: '/marketing/pages' },
  { path: 'site/library/saved_section/park_hours', name: 'Park hours', edit: 'Edit saved section', back: '/marketing/pages/site/library/saved_section' },
];

it.each(places)('$path is looked at on the same screen: one bar, the page beside its details', async ({ path, name, edit, back }) => {
  open(path);
  // The same bar is there while the page is being read, so nothing jumps when its name arrives.
  expect(await screen.findByRole('group', { name: 'Page tools' })).toBeVisible();
  expect(await screen.findByRole('heading', { level: 1, name })).toBeVisible();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(document.title).toBe(name + ' · Pages · SniffSpace Admin');
  await screen.findByRole('link', { name: edit });
  const bar = within(screen.getByRole('group', { name: 'Page tools' }));
  expect(bar.getByRole('link', { name: /^Back to/ })).toHaveAttribute('href', back);
  expect(bar.getByRole('link', { name: edit })).toHaveAttribute('href', '/marketing/pages/' + path + '/edit');
  for (const device of ['Desktop', 'Tablet', 'Phone']) expect(bar.getByRole('button', { name: device })).toBeVisible();
  // The page and what is known about it are on the screen together; neither has to be opened first.
  const page = screen.getByRole('region', { name: 'Page preview' });
  expect(await within(page).findByTitle(/./)).toBeVisible();
  expect(page.closest('[data-panel]')).toHaveAttribute('data-panel', 'open');
  expect(screen.getByRole('tablist', { name: 'About this page' })).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Overview' })).toBeVisible();
  expect(screen.getByRole('tab', { name: /^History/ })).toBeVisible();
});

it.each(places)('$path shows the draft first and what visitors see on request', async ({ path }) => {
  const user = open(path);
  expect(await screen.findByRole('button', { name: 'Draft' })).toHaveAttribute('aria-pressed', 'true');
  await user.click(screen.getByRole('button', { name: 'Published' }));
  expect(screen.getByRole('button', { name: 'Published' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Draft' })).toHaveAttribute('aria-pressed', 'false');
  if (path === 'about') expect(within(screen.getByRole('region', { name: 'Page preview' })).getByTitle(/./)).toHaveAttribute('src', 'https://visitor.example.test/about-us');
});

it('opens an original page with a draft on its changes, and moves between the details with the arrow keys', async () => {
  const user = open('about');
  const changes = await screen.findByRole('tab', { name: 'Changes 1' });
  expect(changes).toHaveAttribute('aria-selected', 'true');
  expect(within(screen.getByRole('tabpanel')).getByText('About Sniffspace')).toBeVisible();
  changes.focus();
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('tab', { name: /^History/ })).toHaveFocus();
  expect(within(screen.getByRole('tabpanel')).getByRole('button', { name: 'Restore version 3' })).toBeVisible();
  await user.keyboard('{Home}');
  expect(screen.getByRole('tab', { name: 'Overview' })).toHaveFocus();
  expect(within(screen.getByRole('tabpanel')).getByText('Version 4')).toBeVisible();
});

it('lists the versions of a builder page and makes a draft from an earlier one after a question', async () => {
  vi.mocked(builderApi.history).mockResolvedValue({ total: 3, rows: [
    { version: 3, state: 'discarded', is_live: false, published_date: null, updated_date: '2026-12-14 10:00:00' },
    { version: 2, state: 'published', is_live: true, published_date: '2026-12-10 09:00:00', updated_date: '2026-12-10 09:00:00' },
    { version: 1, state: 'published', is_live: false, published_date: '2026-12-01 09:00:00', updated_date: '2026-12-01 09:00:00' },
  ] });
  const restore = vi.spyOn(builderApi, 'restore').mockResolvedValue({ draft_token: '4.1', version: 4 });
  const user = open('guide');
  await user.click(await screen.findByRole('tab', { name: /^History/ }));
  const panel = within(screen.getByRole('tabpanel'));
  // Only a version that was published can come back; a thrown-away draft is not offered.
  await panel.findByRole('button', { name: 'Restore version 1' });
  expect(panel.queryByRole('button', { name: 'Restore version 3' })).toBeNull();
  await user.click(panel.getByRole('button', { name: 'Restore version 1' }));
  const question = screen.getByRole('alertdialog');
  expect(question).toHaveTextContent('replaces your open draft');
  expect(restore).not.toHaveBeenCalled();
  await user.click(within(question).getByRole('button', { name: 'Restore as draft' }));
  await waitFor(() => expect(restore).toHaveBeenCalledWith('page', 'guide', '2.1', 1));
});

it('gives a phone one thing at a time: the page, or its details', async () => {
  const user = open('guide');
  const panels = within(await screen.findByRole('group', { name: 'View panels' }));
  const work = screen.getByRole('region', { name: 'Page preview' }).closest('[data-pane]');
  expect(work).toHaveAttribute('data-pane', 'canvas');
  await user.click(panels.getByRole('button', { name: 'Details' }));
  expect(work).toHaveAttribute('data-pane', 'side');
  await user.click(panels.getByRole('button', { name: 'Page' }));
  expect(work).toHaveAttribute('data-pane', 'canvas');
});

it('offers a reader who may not edit only what they can do', async () => {
  rights = new Set(['pages.view', 'builder.view']);
  open('guide');
  await screen.findByRole('heading', { level: 1, name: 'Park guide' });
  expect(screen.getByRole('tab', { name: 'Overview' })).toBeVisible();
  expect(screen.queryByRole('link', { name: /^Edit/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /^(Publish|Discard|Schedule|Restore)\b/ })).toBeNull();
});

it('opens on the versions when the editor sends somebody to them', async () => {
  open('guide', { tab: 'history' });
  expect(await screen.findByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('region', { name: 'Page preview' }).closest('[data-pane]')).toHaveAttribute('data-pane', 'side');
});
