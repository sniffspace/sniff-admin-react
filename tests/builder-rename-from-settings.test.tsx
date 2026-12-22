import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AppPage } from '@/modules/app-pages/api';
import { NativeDesigner } from '@/modules/app-pages/NativeDesigner';
import { DESIGN_PATH, type Design } from '@/modules/app-pages/nativeDesign';
import { builderApi, type Catalogue } from '@/modules/builder/api';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';

/* Choosing a section or a block opens its settings over the Layers list, so the Rename button on its row is out
   of sight just when a person wants to name what they chose. The heading of the settings carries a Rename button
   as well, and the settings come back once the name is saved. */

const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  heading: { label: 'Heading', holds: false, versions: [1], fields: { text: { label: 'the text', kind: 'text', max: 300, required: true } } },
};

/**
 * Opens the block editor on a small page.
 *
 * @returns The Layers panel.
 */
function openBuilder() {
  const sections = [{ id: 'one', type: 'section', v: 1, blocks: [{ id: 'title', type: 'heading', v: 1, props: { text: 'Garden' } }] }];
  const router = createMemoryRouter([{ path: '/', element: <BuilderCanvas pageKey="park" pageName="Park" marker="1.1" catalogue={catalogue} initial={{ sections }} /> }]);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>);
  return within(screen.getByRole('region', { name: 'Layers' }));
}

/**
 * Types a name into the open rename box and saves it.
 *
 * @param title - The heading of the box.
 * @param to - The new name.
 */
function saveName(title: string, to: string) {
  fireEvent.change(within(screen.getByRole('dialog', { name: title })).getByRole('textbox', { name: 'Layer name' }), { target: { value: to } });
  fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
}

beforeEach(() => {
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('Offline fixture'));
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue(catalogue);
});
afterEach(() => vi.restoreAllMocks());

it('names a block from the heading of its settings and comes back to those settings', () => {
  const layers = openBuilder();
  fireEvent.click(layers.getByText('Garden').closest('button')!);
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Heading settings' })).getByRole('button', { name: 'Rename Garden' }));
  expect(within(screen.getByRole('dialog', { name: 'Rename layer' })).getByRole('button', { name: 'Back to settings' })).toBeInTheDocument();
  saveName('Rename layer', 'Hero title');
  const settings = screen.getByRole('dialog', { name: 'Heading settings' });
  expect(settings).toHaveAccessibleDescription('Hero title');
  expect(settings.contains(document.activeElement)).toBe(true);
  // Leaving the settings puts the keyboard on the layer's row, where it goes when nothing was renamed.
  fireEvent.click(within(settings).getByRole('button', { name: 'Back to canvas' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(layers.getByText('Hero title').closest('button'));
});

it('goes back from the rename box to the settings without changing the name', () => {
  const layers = openBuilder();
  fireEvent.click(layers.getByText('Garden').closest('button')!);
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Heading settings' })).getByRole('button', { name: 'Rename Garden' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Rename layer' })).getByRole('button', { name: 'Back to settings' }));
  expect(screen.getByRole('dialog', { name: 'Heading settings' })).toHaveAccessibleDescription('Garden');
});

it('still ends on the Layers list when the rename began on a row', () => {
  const layers = openBuilder();
  fireEvent.click(layers.getByRole('button', { name: 'Rename Garden' }));
  expect(within(screen.getByRole('dialog', { name: 'Rename layer' })).getByRole('button', { name: 'Back to Layers' })).toBeInTheDocument();
  saveName('Rename layer', 'Hero title');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(layers.getByText('Hero title')).toBeInTheDocument();
});

const hero = { id: 'hero', label: 'Top banner', heading: 'Top banner', type: 'hero', locked: false, switch: { path: 'sections/hero/enabled', label: 'Show', value: true }, fields: [] };
const original = { key: 'about', name: 'About', sections: [hero], placeholders: [] } as unknown as AppPage;

/**
 * Opens the editor of an original page that has one original section and one added section.
 *
 * @returns What the editor reports when the design changes.
 */
function openOriginal() {
  const layout: Design = { version: 1, order: ['hero', 'box'], hidden: [], names: {}, styles: {},
    blocks: [{ id: 'box', type: 'section', v: 1, advanced: { label: 'Container' }, blocks: [{ id: 'first', type: 'heading', v: 1, props: { text: 'First' } }] }] };
  const change = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <NativeDesigner page={original} values={{ [DESIGN_PATH]: JSON.stringify(layout), 'sections/hero/enabled': true }} problems={{}} selection={{ kind: 'page' }} busy={false}
      onChange={change} onSelect={vi.fn()} onToggle={vi.fn()} openEditor={vi.fn()} canSave
      onTry={vi.fn()} onChooseStructure={vi.fn()} requestedLibrary={null} canvasBlock="" onCanvasHandled={vi.fn()} />
  </QueryClientProvider>);
  return change;
}
/** Reads the design the editor last reported. */
const reported = (change: ReturnType<typeof vi.fn>): Design => JSON.parse(String(change.mock.calls.at(-1)![1])) as Design;

it('names an added section of an original page from the heading of its settings', async () => {
  const change = openOriginal();
  fireEvent.click(screen.getByText('Container').closest('button')!);
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Section settings' })).getByRole('button', { name: 'Rename Container' }));
  expect(within(screen.getByRole('dialog', { name: 'Rename section' })).getByRole('button', { name: 'Back to settings' })).toBeInTheDocument();
  saveName('Rename section', 'Our story');
  expect(reported(change).blocks[0]!.advanced).toEqual({ label: 'Our story' });
  // Leaving the settings puts the keyboard on the section's row.
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Section settings' })).getByRole('button', { name: 'Back to Layers' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(document.querySelector('[data-layer-id="box"] [data-layer-name]'));
});

it('names an original section from the heading of its appearance settings', async () => {
  const change = openOriginal();
  fireEvent.click(screen.getByRole('button', { name: 'Actions for Top banner' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Appearance' }));
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Top banner settings' })).getByRole('button', { name: 'Rename Top banner' }));
  saveName('Rename section', 'Welcome banner');
  expect(reported(change).names).toEqual({ hero: 'Welcome banner' });
  expect(screen.getByRole('dialog', { name: 'Top banner settings' })).toBeInTheDocument();
});
