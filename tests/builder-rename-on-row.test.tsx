import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AppPage } from '@/modules/app-pages/api';
import { NativeDesigner } from '@/modules/app-pages/NativeDesigner';
import { DESIGN_PATH, type Design } from '@/modules/app-pages/nativeDesign';
import { builderApi, type Catalogue } from '@/modules/builder/api';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';

/* A section or a block gets a name of its own from the row it has in Layers: a Rename button stands on the row
   beside its other tools. Before, the only way was a line inside the row's menu, which is easy to miss. */

const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  heading: { label: 'Heading', holds: false, versions: [1], fields: { text: { label: 'the text', kind: 'text', max: 300, required: true } } },
};
const sections = () => [{ id: 'one', type: 'section', v: 1, blocks: [
  { id: 'title', type: 'heading', v: 1, props: { text: 'Garden' } },
  { id: 'named', type: 'heading', v: 1, advanced: { label: 'Opening times' }, props: { text: 'Open daily' } },
] }];

/**
 * Opens the block editor on a small page.
 *
 * @returns The Layers panel.
 */
function openBuilder() {
  const router = createMemoryRouter([{ path: '/', element: <BuilderCanvas pageKey="park" pageName="Park" marker="1.1" catalogue={catalogue} initial={{ sections: sections() }} /> }]);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>);
  return within(screen.getByRole('region', { name: 'Layers' }));
}

/**
 * Types a name into the open rename box and saves it.
 *
 * @param title - The heading of the box.
 * @param from - The name the box must start with.
 * @param to - The new name.
 */
function rename(title: string, from: string, to: string) {
  const box = within(screen.getByRole('dialog', { name: title })).getByRole('textbox', { name: 'Layer name' });
  expect(box).toHaveValue(from);
  fireEvent.change(box, { target: { value: to } });
  fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
}

beforeEach(() => {
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('Offline fixture'));
});
afterEach(() => vi.restoreAllMocks());

it('names a block from the Rename button on its row in Layers', () => {
  const layers = openBuilder();
  fireEvent.click(layers.getByRole('button', { name: 'Rename Garden' }));
  rename('Rename layer', 'Garden', 'Hero title');
  expect(screen.queryByRole('dialog', { name: 'Rename layer' })).toBeNull();
  const row = within(layers.getByRole('button', { name: 'Rename Hero title' }).closest('li')!);
  expect(row.getByText('Hero title')).toBeInTheDocument();
  // The words of the heading are still what visitors read.
  expect(row.getByText('Garden')).toBeInTheDocument();
});

it('names a section the same way, and a name given earlier can be changed', () => {
  const layers = openBuilder();
  fireEvent.click(layers.getByRole('button', { name: 'Rename Section' }));
  rename('Rename section', 'Section', 'Welcome');
  expect(layers.getByRole('button', { name: 'Rename Welcome' })).toBeInTheDocument();
  fireEvent.click(layers.getByRole('button', { name: 'Rename Opening times' }));
  rename('Rename layer', 'Opening times', 'Hours');
  expect(layers.getByRole('button', { name: 'Rename Hours' })).toBeInTheDocument();
  expect(layers.queryByText('Opening times')).toBeNull();
});

it('keeps Save name usable, and points at the name when it is empty or has angle brackets', () => {
  const layers = openBuilder();
  fireEvent.click(layers.getByRole('button', { name: 'Rename Garden' }));
  const box = within(screen.getByRole('dialog', { name: 'Rename layer' }));
  const field = box.getByRole('textbox', { name: 'Layer name' });
  // The line under the field is plain advice until the name cannot be saved; then it is marked as the problem.
  expect(box.getByText('This changes the name in Layers. Visitors still see the same wording.')).not.toHaveAttribute('data-problem');
  const css = readFileSync(resolve(__dirname, '../src/modules/builder/DesignTools.module.css'), 'utf8');
  expect(css).toContain(".renameForm > p[data-problem='true'] { color: var(--badge-text-danger); }");
  for (const [typed, problem] of [['   ', 'Enter a name.'], ['<b>Garden', 'Remove angle brackets from the name.']] as const) {
    fireEvent.change(field, { target: { value: typed } });
    box.getByRole('button', { name: 'Back to Layers' }).focus();
    expect(box.getByRole('button', { name: 'Save name' })).toBeEnabled();
    fireEvent.click(box.getByRole('button', { name: 'Save name' }));
    expect(screen.getByRole('dialog', { name: 'Rename layer' })).toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(field).toHaveAccessibleDescription(problem);
    expect(field).toBeInvalid();
    expect(box.getByText(problem)).toHaveAttribute('data-problem', 'true');
  }
  // Nothing was saved: the row still has the heading's own words as its name.
  expect(layers.getByRole('button', { name: 'Rename Garden' })).toBeInTheDocument();
});

it('keeps Rename in the row menu as well', () => {
  const layers = openBuilder();
  fireEvent.click(layers.getByRole('button', { name: 'Actions for Garden' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
  rename('Rename layer', 'Garden', 'From the menu');
  expect(layers.getByText('From the menu')).toBeInTheDocument();
});

const hero = { id: 'hero', label: 'Top banner', heading: 'Top banner', type: 'hero', locked: false, switch: { path: 'sections/hero/enabled', label: 'Show', value: true }, fields: [] };
const original = { key: 'about', name: 'About', sections: [hero], placeholders: [] } as unknown as AppPage;

/**
 * Opens the editor of an original page that has one original section and one added block.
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
const reported = (change: ReturnType<typeof vi.fn>): Design => {
  const [path, raw] = change.mock.calls.at(-1)!;
  expect(path).toBe(DESIGN_PATH);
  return JSON.parse(String(raw)) as Design;
};

it('names an added section of an original page from its row', () => {
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue(catalogue);
  const change = openOriginal();
  fireEvent.click(screen.getByRole('button', { name: 'Rename Container' }));
  rename('Rename section', 'Container', 'Our story');
  expect(reported(change).blocks[0]!.advanced).toEqual({ label: 'Our story' });
});

it('names an original section of an original page from its row', () => {
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue(catalogue);
  const change = openOriginal();
  fireEvent.click(screen.getByRole('button', { name: 'Rename Top banner' }));
  rename('Rename section', 'Top banner', 'Welcome banner');
  expect(reported(change).names).toEqual({ hero: 'Welcome banner' });
});

it('names the single body of a page that has no sections of its own from its row', () => {
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue(catalogue);
  const change = vi.fn();
  const plain = { key: 'not_found', name: 'Page not found', sections: [], placeholders: [] } as unknown as AppPage;
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <NativeDesigner page={plain} values={{}} problems={{}} selection={{ kind: 'page' }} busy={false}
      onChange={change} onSelect={vi.fn()} onToggle={vi.fn()} openEditor={vi.fn()} canSave
      onTry={vi.fn()} onChooseStructure={vi.fn()} requestedLibrary={null} canvasBlock="" onCanvasHandled={vi.fn()} />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Rename Page content' }));
  rename('Rename section', 'Page content', 'Lost page');
  expect(reported(change).names).toEqual({ page_body: 'Lost page' });
});

it('shows the Rename button on the row a mouse points at, and leaves a finger the row menu', () => {
  const css = readFileSync(resolve(__dirname, '../src/modules/builder/Layers.module.css'), 'utf8').replaceAll('\r\n', '\n');
  expect(css).toMatch(/\n\.rename \{ display: none; \}/);
  expect(css).toMatch(/@media \(hover: hover\) and \(pointer: fine\) \{[^@]*\.row:is\(:hover, :focus-within, \[data-on='true'\]\) \.rename \{ display: inline-grid; \}/);
});
