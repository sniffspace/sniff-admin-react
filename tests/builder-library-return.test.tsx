import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { http } from '@/lib/http';
import { NativeDesigner } from '@/modules/app-pages/NativeDesigner';
import { DESIGN_PATH } from '@/modules/app-pages/nativeDesign';
import type { AppPage } from '@/modules/app-pages/api';
import { builderApi, type Catalogue } from '@/modules/builder/api';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';
import type { LibraryMode } from '@/modules/builder/DesignLibrary';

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

/**
 * Sends a fresh toolbar request to the original page designer, just like its parent screen.
 *
 * @returns The original page editor with the toolbar actions under test.
 */
function OriginalEditor() {
  const [request, choose] = useState<{ mode: LibraryMode; serial: number } | null>(null);
  const [command, edit] = useState(0);
  const design = { version: 1, order: ['box'], hidden: [], names: {}, styles: {},
    blocks: [{ id: 'box', type: 'section', v: 1, blocks: [{ id: 'words', type: 'text', v: 1, props: { text: 'Garden' } }] }] };
  return <>
    <div role="group" aria-label="Page editing tools">
      <button type="button" onClick={() => choose({ mode: 'templates', serial: (request?.serial ?? 0) + 1 })}>Templates</button>
      <button type="button" onClick={() => choose({ mode: 'blocks', serial: (request?.serial ?? 0) + 1 })}>Add block</button>
    </div>
    <button type="button" onClick={() => edit(i => i + 1)}>Edit on canvas</button>
    <NativeDesigner page={page} values={{ [DESIGN_PATH]: JSON.stringify(design) }} problems={{}} selection={{ kind: 'page' }} busy={false}
      canvasAction={command ? { action: 'edit', path: 'design/words', x: 24, y: 24, serial: command } : undefined}
      onChange={vi.fn()} onSelect={vi.fn()} onToggle={vi.fn()} openEditor={vi.fn()} canSave
      onTry={vi.fn()} onChooseStructure={vi.fn()} requestedLibrary={request} canvasBlock="" onCanvasHandled={vi.fn()} />
  </>;
}

/**
 * Opens the chosen editor with its real library, including the floating block picker.
 *
 * @param kind - Source of the layout.
 * @returns Toolbar controls.
 */
function editor(kind: string) {
  const router = createMemoryRouter([{ path: '/', element: kind === 'original' ? <OriginalEditor /> :
    <BuilderCanvas pageKey="guide" pageName="Park guide" marker="1.1" catalogue={catalogue}
      sharedPart={kind === 'footer' ? 'footer' : undefined} initial={{ sections: [{ id: 'main', type: 'section', v: 1, blocks: [] }] }} /> }]);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>);
  return within(screen.getByRole('group', { name: 'Page editing tools' }));
}

it('leaves just one editor visible when switching from the block picker to a canvas action', () => {
  const tools = editor('original');
  fireEvent.click(tools.getByRole('button', { name: 'Add block' }));
  expect(screen.getByRole('dialog', { name: 'Add block' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Edit on canvas' }));
  expect(screen.getByRole('dialog', { name: 'Text settings' })).toBeVisible();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
});

for (const kind of ['page', 'original', 'footer']) {
  it(kind + ' reopens Templates after choosing Blocks from the library more than once', async () => {
    const tools = editor(kind);
    fireEvent.click(tools.getByRole('button', { name: 'Templates' }));
    // Only a completed catalogue request can be reused. Leaving immediately cancels a pending fetch.
    expect(await screen.findByText('Templates you save appear here, ready for any page.')).toBeVisible();
    for (const start of ['Templates', 'Import', 'Save template']) {
      const library = within(screen.getByRole('dialog', { name: 'Design library' }));
      expect(library.getByRole('button', { name: 'Templates' })).toHaveAttribute('aria-pressed', 'true');
      expect(library.getByRole('searchbox')).toHaveValue('');
      if (start !== 'Templates') fireEvent.click(library.getByRole('button', { name: start }));
      fireEvent.click(within(screen.getByRole('group', { name: 'Design library tools' })).getByRole('button', { name: 'Blocks' }));
      const picker = within(screen.getByRole('dialog', { name: 'Add block' }));
      fireEvent.change(picker.getByRole('searchbox'), { target: { value: 'text' } });
      fireEvent.click(tools.getByRole('button', { name: 'Templates' }));
      expect(screen.queryByRole('dialog', { name: 'Add block' })).toBeNull();
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
    }
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(tools.getByRole('button', { name: 'Add block' }));
    expect(screen.getByRole('dialog', { name: 'Add block' })).toBeVisible();
    expect(builderApi.layoutTemplates).toHaveBeenCalledTimes(1);
  });
}
