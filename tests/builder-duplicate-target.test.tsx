import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { http } from '@/lib/http';
import { liveTargets } from '@/modules/app-pages/liveTargets';
import { NativeDesigner } from '@/modules/app-pages/NativeDesigner';
import { insertLayerCopy } from '@/modules/builder/layerInsertion';
import { cloneLayers, DESIGN_PATH } from '@/modules/app-pages/nativeDesign';
import type { AppPage } from '@/modules/app-pages/api';
import { builderApi, type Catalogue } from '@/modules/builder/api';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';

const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  text: { label: 'Text', holds: false, versions: [1], fields: {} },
};
const page = { key: 'about', name: 'About', sections: [], placeholders: [] } as unknown as AppPage;

beforeEach(() => {
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('Offline fixture'));
  vi.spyOn(builderApi, 'layoutTemplates').mockResolvedValue([]);
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue(catalogue);
  vi.spyOn(http, 'get').mockResolvedValue({ rows: [], total_pages: 0 });
});
afterEach(() => vi.restoreAllMocks());

const path = 'sections/story/data/rows';
const plain = 'sections/story/data/body';
const intro = 'sections/story/data/description';
const paragraphs = ['First', 'Second'];
const row = { _id: 'oak', origin: 0, title: 'Park', body: paragraphs };
const original = {
  ...page, sections: [{ id: 'story', label: 'Story', heading: 'Story', type: 'story_rows',
    switch: { path: 'sections/story/enabled', value: true }, fields: [
      { kind: 'list', path, label: 'Rows', entry: 'Row', of: 'object', min: 1, max: 1,
        keys: [{ kind: 'paragraphs', key: 'body', label: 'Paragraphs', max: 3 }] },
      { kind: 'list', path: plain, label: 'Paragraphs', entry: 'Paragraph', of: 'text', min: 1, max: 3 },
      { kind: 'text', format: 'html', path: intro, label: 'Introduction', max: 200 },
    ] }],
} as unknown as AppPage;
const child = { id: 'words', v: 1, type: 'text', props: { text: 'Grass' } };
const neighbour = { ...child, id: 'more', props: { text: 'Paths' } };
const root = { id: 'main', v: 1, type: 'section', blocks: [child, neighbour] };
const design = { version: 1, order: ['main', 'story'], hidden: [], names: {}, styles: {}, blocks: [root] };
const values = { [path]: [row], [intro]: 'Park hours', [plain]: paragraphs, [DESIGN_PATH]: JSON.stringify(design) };

/**
 * Exercises the original editor with a section selected before the canvas message.
 *
 * @param target - Exact path from the canvas.
 * @param action - Requested action.
 * @returns Recorded draft writes.
 */
function originalEditor(target: string, action = 'duplicate') {
  const change = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <NativeDesigner page={original} requestedLibrary={null} values={values} problems={{}} selection={{ kind: 'page' }} busy={false}
      layerState={['main', vi.fn()]} canvasAction={{ action, path: target, x: 24, y: 24, serial: 1 }}
      onChange={change} onSelect={vi.fn()} onToggle={vi.fn()} openEditor={vi.fn()} canSave
      onTry={vi.fn()} onChooseStructure={vi.fn()} canvasBlock="" onCanvasHandled={vi.fn()} />
  </QueryClientProvider>);
  return change;
}

it('offers the paragraph tool independently of the row limit and enforces both paragraph limits', () => {
  for (const count of [2, 3, 4]) {
    const body = Array(count).fill('Words');
    const targets = liveTargets(original, { ...values, [path]: [{ ...row, body }], [plain]: body });
    for (const address of [path + '/0/body/1', plain + '/1']) {
      expect(targets.find(t => t.path === address)?.duplicateLabel).toBe(count < 3 ? 'Duplicate paragraph' : undefined);
    }
  }
});

it('duplicates one nested paragraph in place with the same row identity', () => {
  const change = originalEditor(path + '/0/body/1');
  expect(change).toHaveBeenCalledExactlyOnceWith(path, [{ ...row, body: ['First', 'Second', 'Second'] }]);
});

it('duplicates one item in a simple paragraph list', () => {
  expect(originalEditor(plain + '/0')).toHaveBeenCalledExactlyOnceWith(plain, ['First', 'First', 'Second']);
});

it('offers only the chosen paragraph in its canvas menu', () => {
  const change = originalEditor(path + '/0/body/0', 'menu');
  expect(screen.queryByRole('menuitem', { name: 'Duplicate row' })).toBeNull();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate paragraph' }));
  expect(change).toHaveBeenCalledExactlyOnceWith(path, [{ ...row, body: ['First', 'First', 'Second'] }]);
});

it('keeps the parent section command out of a single field menu', () => {
  const change = originalEditor(intro, 'menu');
  expect(screen.queryByRole('menuitem', { name: 'Duplicate section' })).toBeNull();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate introduction' }));
  const result = JSON.parse(change.mock.calls[0]![1]);
  expect(result.order).toEqual(design.order);
  expect(result.blocks[1].blocks).toEqual([expect.objectContaining({ props: { html: 'Park hours' } })]);
  expect(result.rowSlots[result.blocks[1].id]).toBe('sections/story/enabled');
});

it('targets the requested design block on original pages regardless of prior selection', () => {
  const change = originalEditor('design/words');
  expect(change).toHaveBeenCalledTimes(1);
  const result = JSON.parse(change.mock.calls[0]![1]);
  expect(result.order).toEqual(design.order);
  expect(result.blocks).toHaveLength(1);
  expect(result.blocks[0].blocks).toEqual([child, { ...child, id: expect.not.stringMatching(/^words$/) }, neighbour]);
});

it.each(['design/missing', path + '/0/body/9', path + '/0/body/0/more', plain + '/9'])('ignores a stale target %s', target => {
  expect(originalEditor(target)).not.toHaveBeenCalled();
});

/**
 * Opens the block editor with two siblings and returns the focused child.
 *
 * @param group - Optional container whose answer is copied.
 * @returns A name button in the real Layers tree.
 */
function blockEditor(group?: string) {
  const content = group ? { ...root, blocks: [{ ...root, type: group, id: 'group', props: { labels: ['Hours', 'Location'] } }] } : root;
  const router = createMemoryRouter([{ path: '/', element:
    <BuilderCanvas pageKey="guide" pageName="Park guide" marker="1.1" catalogue={catalogue} initial={{ sections: [content] }} /> }]);
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
  return document.querySelector<HTMLButtonElement>('[data-layer-id="words"] [data-layer-name]')!;
}

it.each(['shortcut', 'clipboard', 'menu', 'canvas'])('inserts only the child from the %s and supports undo', method => {
  const button = blockEditor();
  button.focus();
  if (method === 'menu' || method === 'canvas') {
    fireEvent.contextMenu(method === 'menu' ? button : document.querySelector('[data-editor-layer="words"] button')!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
  } else {
    for (const key of method === 'shortcut' ? ['d'] : ['c', 'v']) fireEvent.keyDown(button, { key, ctrlKey: true });
  }
  const ids = () => Array.from(document.querySelectorAll<HTMLElement>('[data-editor-layer]'), el => el.dataset.editorLayer);
  expect(ids()).toEqual(['main', 'words', expect.not.stringMatching(/^(main|words|more)$/), 'more']);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(ids()).toEqual(['main', 'words', 'more']);
});

it.each(['accordion', 'tabs'])('keeps a copied answer in the same %s panel with the same titles', type => {
  const group = { ...root, type, props: { labels: ['Hours', 'Location'] } };
  const tree = { blocks: [group], order: [group.id] };
  const copy = cloneLayers([child])[0]!;
  const next = insertLayerCopy(tree, child.id, copy);
  expect(next.blocks[0]?.props).toEqual(group.props);
  expect(next.blocks[0]?.blocks).toEqual([expect.objectContaining({ type: 'box', blocks: [child, copy] }), neighbour]);
  expect(insertLayerCopy(tree, 'stale', copy)).toBe(tree);
});

it.each(['accordion', 'tabs'])('pastes text into its %s panel without creating an extra title', type => {
  const button = blockEditor(type);
  button.focus();
  for (const key of ['c', 'v']) fireEvent.keyDown(button, { key, ctrlKey: true });
  const group = document.querySelector('[data-editor-layer="group"]')!;
  expect(group.querySelectorAll('button[aria-controls]')).toHaveLength(2);
  expect(group.querySelectorAll('[data-editor-kind="box"] [data-editor-kind="text"]')).toHaveLength(2);
});
