import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import BuilderEntryPage from '@/modules/builder/BuilderEntryPage';
import { builderApi, type BuilderEntry } from '@/modules/builder/api';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
vi.mock('@/modules/builder/RevisionHistory', () => ({ RevisionHistory: () => null }));

const record: BuilderEntry = {
  exists: true, content_type: 'blocks', name: 'Park guide', address: '/walks/guide',
  live_version: 1, draft: { version: 2, hash: 'two' }, draft_token: '2.1',
  scheduled: [], serve_from_builder: true, editor_frame_url: 'https://visitor.example.test/frame',
};
const title = { id: 'heading-1', type: 'heading', v: 1, props: { level: 1, text: record.name } };
const paragraph = { id: 'paragraph', type: 'text', v: 1, props: { text: 'Bring water' } };
afterEach(() => vi.restoreAllMocks());

/**
 * Opens a title-only draft with a different published version.
 *
 * @param mode - The requested editor route.
 * @param frame - Whether this site has configured its preview frame.
 * @returns The browser controls and the query cache for concurrent edits.
 */
function mount(mode: 'edit' | 'view', frame = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60000 } } });
  vi.spyOn(builderApi, 'entry').mockResolvedValue({ ...record, editor_frame_url: frame ? record.editor_frame_url : null });
  vi.spyOn(builderApi, 'version').mockImplementation(async (_key, version) => ({
    hash: version === 2 ? 'two' : 'one',
    content: { sections: [{ id: 'section-1', type: 'section', v: 1, blocks: version === 2 ? [title] : [title, paragraph] }] },
  }));
  vi.spyOn(builderApi, 'parts').mockResolvedValue({ header: null, footer: null, saved: {} });
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue({ section: { label: 'Section', holds: true, versions: [1], fields: {} } });
  const publish = vi.spyOn(builderApi, 'publish').mockRejectedValue(new Error('Unexpected publication'));
  const path = '/marketing/pages/park' + (mode === 'edit' ? '/edit' : '');
  const router = createMemoryRouter([{ path: '/marketing/pages/:key' + (mode === 'edit' ? '/edit' : ''), element: <BuilderEntryPage /> }], { initialEntries: [path] });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return { user: userEvent.setup(), client, publish };
}

it('warns before publishing a starter title from the canvas and lets the editor go back', async () => {
  const { user, publish } = mount('edit');
  await user.click(await screen.findByRole('button', { name: 'Publish' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('This page contains only a heading');
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(publish).not.toHaveBeenCalled();
});

it('checks the draft even when the previous live version was on screen', async () => {
  const { user, publish } = mount('view');
  await user.click(await screen.findByRole('button', { name: 'Published' }));
  await waitFor(() => expect(vi.mocked(builderApi.version).mock.calls.at(-1)?.[1]).toBe(1));
  await user.click(screen.getByRole('button', { name: 'Publish draft' }));
  expect(await screen.findByRole('alertdialog')).toHaveTextContent('This page contains only a heading');
  expect(screen.getByRole('button', { name: 'Draft' })).toHaveAttribute('aria-pressed', 'true');
  expect(publish).not.toHaveBeenCalled();
});

it('does not carry an open approval over to a new revision after a refresh', async () => {
  const { user, client, publish } = mount('view', false);
  await user.click(await screen.findByRole('button', { name: 'Publish draft' }));
  await screen.findByRole('alertdialog');
  act(() => { client.setQueryData(['builder-entry', 'park', 'view'], { ...record, draft_token: '2.2' }); });
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.getByRole('alert')).toHaveTextContent('The draft changed');
  expect(publish).not.toHaveBeenCalled();
});
