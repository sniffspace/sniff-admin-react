import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/context/AuthContext';
import LibraryPage from '../src/modules/builder/LibraryPage';
import LibraryEntryPage from '../src/modules/builder/LibraryEntryPage';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi, type BuilderEntry, type Catalogue } from '../src/modules/builder/api';
import { libraryApi, type LibraryRow } from '../src/modules/builder/library';
import { ApiError } from '../src/lib/http';

const row: LibraryRow = { id: 4, key: 'park_hours', name: 'Park hours', description: '', state: 'published', live_version: 2, draft_version: null, updated_date: '2026-12-14 09:00:00', in_bin: false };
const entry: BuilderEntry = { exists: true, name: 'Park hours', address: '', content_type: 'blocks', serve_from_builder: false, live_version: 2, draft: null, draft_token: 'none', scheduled: [], editor_frame_url: null };
const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  text: { label: 'Text', holds: false, versions: [1], fields: { text: { label: 'the text', kind: 'text', max: 300, required: true } } },
  saved_section: { label: 'Saved section', holds: false, top: true, versions: [1], fields: { key: { label: 'the Saved section', kind: 'pattern', required: true } } },
};
const initial = () => ({ sections: [{ id: 's', type: 'section', v: 1, blocks: [{ id: 't', type: 'text', v: 1, props: { text: 'Open daily' } }] }] });
const base = '/marketing/pages/site/library/';

/** Opens one address of the library as an admin with the given permissions. */
function open(address: string, permissions = ['builder.view', 'builder.edit', 'builder.publish']) {
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions }));
  const router = createMemoryRouter([
    { path: base + ':kind', element: <LibraryPage /> },
    { path: base + ':kind/:key', element: <LibraryEntryPage /> },
    { path: base + ':kind/:key/edit', element: <LibraryEntryPage /> },
    { path: '*', element: <p>Elsewhere</p> },
  ], { initialEntries: [base + address] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  return router;
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(libraryApi, 'list').mockResolvedValue({ rows: [row], total: 1, page: 1, per_page: 25, total_pages: 1 });
  vi.spyOn(libraryApi, 'create').mockResolvedValue({ ...row, key: 'new_hours' });
  vi.spyOn(libraryApi, 'move').mockResolvedValue(row);
  vi.spyOn(libraryApi, 'used').mockResolvedValue({ checked: true, note: null, blocking: 1, used: [{ kind: 'page', key: 'park', name: 'Quiet park', in_bin: false }] });
  vi.spyOn(builderApi, 'entryOf').mockResolvedValue(entry);
  vi.spyOn(builderApi, 'versionOf').mockResolvedValue({ hash: 'h', content: initial() });
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue(catalogue);
  vi.spyOn(builderApi, 'editingNow').mockResolvedValue(null);
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

it('adds a Saved section and opens it in the editor', async () => {
  const user = userEvent.setup();
  const router = open('saved_section');
  await user.click(await screen.findByRole('button', { name: 'Add Saved section' }));
  const dialog = screen.getByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Add and edit' }));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('2 to 50 characters');
  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'New hours');
  await user.click(within(dialog).getByRole('button', { name: 'Add and edit' }));
  expect(libraryApi.create).toHaveBeenCalledWith('saved_section', 'New hours');
  await waitFor(() => expect(router.state.location.pathname).toBe(base + 'saved_section/new_hours/edit'));
});

it('says where a Saved section is shown and keeps it when the server refuses the bin', async () => {
  const user = userEvent.setup();
  vi.mocked(libraryApi.move).mockRejectedValue(new ApiError('Used on 1 page: Quiet park. Take it off it first.', 409, 'in_use'));
  open('saved_section/park_hours');
  expect(await screen.findByRole('link', { name: 'Quiet park' })).toHaveAttribute('href', '/marketing/pages/park');
  await user.click(screen.getByRole('button', { name: 'Move to bin' }));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Move to bin' }));
  expect(libraryApi.move).toHaveBeenCalledWith('saved_section', 'park_hours', 'bin');
  expect(await screen.findByRole('heading', { name: 'Park hours' })).toBeInTheDocument();
});

it('saves and publishes a Saved section as itself, never as a page', async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(builderApi, 'saveEntry').mockResolvedValue({ draft_token: '3.1' });
  const publish = vi.spyOn(builderApi, 'publishEntry').mockResolvedValue({ version: 3 });
  const page = vi.spyOn(builderApi, 'save');
  open('saved_section/park_hours/edit');
  await user.click(await screen.findByRole('button', { name: 'Publish' }));
  const question = screen.getByRole('alertdialog');
  expect(question).toHaveTextContent('every page that shows it');
  expect(question).not.toHaveTextContent('main heading');
  await user.click(within(question).getByRole('button', { name: 'Publish' }));
  await waitFor(() => expect(publish).toHaveBeenCalledWith('saved_section', 'park_hours', '3.1'));
  expect(save).toHaveBeenCalledWith('saved_section', 'park_hours', 'none', initial());
  expect(page).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'SEO' })).toBeNull();
});

it('does not offer a Saved section inside a Saved section', async () => {
  const user = userEvent.setup();
  open('saved_section/park_hours/edit');
  await user.click(await screen.findByRole('button', { name: 'Add block' }));
  expect(await screen.findByRole('button', { name: 'Text' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Saved section' })).toBeNull();
});

it('lets a viewer look and change nothing', async () => {
  open('saved_section', ['builder.view']);
  expect(await screen.findByRole('link', { name: 'Park hours' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add Saved section' })).toBeNull();
});

it('keeps a chosen layer as a Saved section from the editor', async () => {
  const user = userEvent.setup();
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions: [] }));
  const router = createMemoryRouter([{ path: '/', element: <BuilderCanvas pageKey="park" pageName="Park" marker="1.1" canSaveTemplate catalogue={catalogue} initial={initial()} /> }]);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
  await user.click(screen.getByRole('button', { name: 'Actions for Open daily' }));
  await user.click(screen.getByRole('menuitem', { name: 'Save as template' }));
  // "Keep as" is two labelled choices, so both are readable without opening a list.
  await user.click(await screen.findByRole('radio', { name: /^Saved section/ }));
  const name = screen.getByRole('textbox', { name: 'Template name' });
  await user.clear(name);
  await user.type(name, 'Park hours');
  await user.click(screen.getByRole('button', { name: 'Save to library' }));
  await waitFor(() => expect(libraryApi.create).toHaveBeenCalledWith('saved_section', 'Park hours', expect.objectContaining({ sections: expect.any(Array) })));
});
