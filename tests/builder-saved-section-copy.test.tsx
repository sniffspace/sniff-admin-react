import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DesignLibrary } from '../src/modules/builder/DesignLibrary';
import { copyPublishedSections } from '../src/modules/builder/copyPublishedSections';
import { builderApi } from '../src/modules/builder/api';
import type { AppPage } from '../src/modules/app-pages/api';

const saved = { id: 'shared', v: 1, type: 'saved_section', props: { key: 'park' } };
const section = { id: 'main', v: 1, type: 'section', blocks: [
  { id: 'article', v: 1, type: 'news_list', props: { limit: 3 } },
] };
const fields = { fields: {}, versions: [1], holds: false };
const catalogue = {
  saved_section: { ...fields, label: 'Saved section', top: true, fields: { key: { label: 'Section key', kind: 'pattern' } } },
  section: { ...fields, label: 'Section', holds: true },
  news_list: { ...fields, label: 'Blog articles' },
};
const parts = { header: null, footer: null, saved: { park: { sections: [section], version: 7, key: 'park' } } };
afterEach(() => vi.restoreAllMocks());

/**
 * Opens the real library with a synthetic list of published and draft entries.
 *
 * @param original - Whether the target uses the original page renderer.
 * @param mode - The library tool to open.
 * @returns The editor callbacks.
 */
function open(original = true, mode: 'blocks' | 'import' = 'blocks') {
  vi.spyOn(builderApi, 'savedSections').mockResolvedValue({ rows: [
    { key: 'park', name: 'Park news', live_version: 7 },
    { key: 'unready', name: 'Early draft', live_version: 0 },
  ], total: 2, total_pages: 1 } as Awaited<ReturnType<typeof builderApi.savedSections>>);
  const actions = { onAdd: vi.fn(), onTry: vi.fn(), onInsert: vi.fn(), onClose: vi.fn() };
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <DesignLibrary {...actions} mode={mode} initialName="Our page" canSave catalogue={catalogue}
      pageKey="about" originalPage={original ? { key: 'about' } as AppPage : undefined}
      makeFile={() => ({ format: 'sniffspace-layout', version: 1, name: 'Our page', sections: [] })} />
  </QueryClientProvider>);
  return actions;
}

it('previews an editable copy with live Blog data on original pages and never inserts an empty key', async () => {
  const resolve = vi.spyOn(builderApi, 'parts').mockResolvedValue(parts);
  const actions = open();
  fireEvent.click(screen.getByRole('button', { name: 'Saved section' }));
  expect(actions.onAdd).not.toHaveBeenCalled();
  expect(await screen.findByRole('option', { name: 'Early draft (unpublished)' })).toBeDisabled();
  const button = screen.getByRole('button', { name: 'Preview copy on canvas' });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Section to display'), { target: { value: 'park' } });
  fireEvent.click(button);
  await waitFor(() => expect(actions.onTry).toHaveBeenCalledTimes(1));
  expect(resolve.mock.calls[0]?.slice(0, 2)).toEqual(['about', 'park']);
  const [nodes] = actions.onTry.mock.calls[0]!;
  expect(nodes[0].blocks[0]).toMatchObject({ type: 'news_list', props: { limit: 3 } });
  expect(nodes[0].id).not.toBe('main');
  expect(actions.onClose).toHaveBeenCalledOnce();
});

it('resolves repeated references in one request, preserving order and separate identities on import', async () => {
  const resolve = vi.spyOn(builderApi, 'parts').mockResolvedValue(parts);
  const actions = open(true, 'import');
  const layout = { format: 'sniffspace-layout', version: 1, name: 'Two copies',
    sections: [saved, { id: 'middle', type: 'section', v: 1 }, { ...saved, id: 'repeat' }] };
  const file = { size: 850, name: 'news.json', text: async () => JSON.stringify(layout) };
  fireEvent.change(screen.getByLabelText('Import layout file'), { target: { files: [file] } });
  await waitFor(() => expect(actions.onTry).toHaveBeenCalledOnce());
  expect(resolve).toHaveBeenCalledOnce();
  const [nodes] = actions.onTry.mock.calls[0]!;
  expect(nodes.map((n: typeof section) => n.blocks?.[0]?.type)).toEqual(['news_list', undefined, 'news_list']);
  expect(nodes[0].blocks[0].id).not.toBe(nodes[2].blocks[0].id);
});

it('keeps the panel open if a saved section was withdrawn and supports going back', async () => {
  vi.spyOn(builderApi, 'parts').mockResolvedValue({ ...parts, saved: {} });
  const actions = open();
  fireEvent.click(screen.getByRole('button', { name: 'Saved section' }));
  await screen.findByRole('option', { name: 'Park news' });
  fireEvent.change(screen.getByLabelText('Section to display'), { target: { value: 'park' } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview copy on canvas' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/published/i);
  expect(actions.onTry).not.toHaveBeenCalled();
  expect(actions.onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Back to blocks' }));
  expect(screen.getByRole('button', { name: 'Saved section' })).toBeVisible();
});

it('keeps linked references on custom pages without loading a copy', () => {
  const actions = open(false);
  fireEvent.click(screen.getByRole('button', { name: 'Saved section' }));
  expect(actions.onAdd).toHaveBeenCalledWith('saved_section');
  expect(builderApi.savedSections).not.toHaveBeenCalled();
});

it('combines device restrictions and preserves the sign-in requirement on site parts', async () => {
  vi.spyOn(builderApi, 'parts').mockResolvedValue({ ...parts, saved: {
    park: { sections: [{ ...section, advanced: { hide_on: ['phone'] } }] },
  } });
  const refs = [{ ...saved, advanced: { hide_on: ['tablet'], show_to: 'signed_in' } }];
  const nodes = await copyPublishedSections('site_footer', refs, catalogue);
  expect(nodes[0]?.advanced).toEqual({ hide_on: ['phone', 'tablet'], show_to: 'signed_in' });
  expect(refs[0]?.advanced.hide_on).toEqual(['tablet']);
});

it('refuses conflicting audiences, recursive content and unsupported versions', async () => {
  const query = vi.spyOn(builderApi, 'parts');
  const refs = [{ ...saved, advanced: { show_to: 'signed_out' } }];
  for (const item of [{ ...section, advanced: { show_to: 'signed_in' } }, saved, { ...section, v: 9 }]) {
    query.mockResolvedValueOnce({ ...parts, saved: { park: { sections: [item] } } });
    await expect(copyPublishedSections('site_header', refs, catalogue)).rejects.toThrow();
  }
});

it.each([49, 50, 51])('bounds a single lookup of %i different section keys', async count => {
  const refs = Array.from({length: count}, (_, index) => ({ ...saved, props: { key: 'item_' + index } }));
  const resolve = vi.spyOn(builderApi, 'parts').mockResolvedValue({ ...parts,
    saved: Object.fromEntries(refs.map(ref => [ref.props.key, parts.saved.park])) });
  const result = copyPublishedSections('home', refs, catalogue);
  if (count > 50) {
    await expect(result).rejects.toThrow(/50 different/);
    expect(resolve).not.toHaveBeenCalled();
  } else {
    await expect(result).resolves.toHaveLength(count);
    expect(resolve).toHaveBeenCalledOnce();
  }
});
