import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AppPage } from '@/modules/app-pages/api';
import { NativeDesigner } from '@/modules/app-pages/NativeDesigner';
import { DESIGN_PATH, type Design } from '@/modules/app-pages/nativeDesign';
import { builderApi, type Catalogue } from '@/modules/builder/api';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';
import { ContentBlock } from '@/modules/builder/ContentBlock';
import { ListItem } from '@/modules/builder/ListItem';
import { layerName } from '@/modules/app-pages/nativeDesign';

const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  text: { label: 'Text', holds: false, versions: [1], fields: {} },
  accordion: { label: 'Accordion', holds: true, versions: [1], fields: {} },
  tabs: { label: 'Tabs', holds: true, versions: [1], fields: {} },
};
const blocks = ['First answer', 'Second answer'].map((text, i) => ({ id: 'body' + i, type: 'text', v: 1, props: { text } }));
const panels = { id: 'group', type: 'accordion', v: 1, props: { labels: ['First heading', 'Second heading'] }, blocks };

beforeEach(() => {
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('Offline fixture'));
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue(catalogue);
  vi.spyOn(builderApi, 'save').mockResolvedValue({ draft_token: '1.2' });
});
afterEach(() => vi.restoreAllMocks());

/**
 * Opens the block editor with two differently named panels.
 *
 * @param type - The type of interactive block inside the section.
 * @param frameUrl - Optional address for testing the live editor bridge.
 * @returns The editor and its Layers list.
 */
function openBuilder(type = 'accordion', frameUrl?: string) {
  const sections = [{ id: 'one', type: 'section', v: 1, blocks: [{ ...panels, type }] }];
  const router = createMemoryRouter([{ path: '/', element: <BuilderCanvas frameUrl={frameUrl} pageKey="park" pageName="Park" marker="1.1" catalogue={catalogue} initial={{ sections }} /> }]);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>);
  return within(screen.getByRole('region', { name: 'Layers' }));
}

it('starts a rename ready to type and preserves the spelling chosen by the editor', () => {
  const layers = openBuilder();
  fireEvent.click(layers.getByRole('button', { name: 'Rename Section' }));
  const input = screen.getByRole('textbox', { name: 'Layer name' }) as HTMLInputElement;
  expect(input).toHaveFocus();
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, input.value.length]);
  fireEvent.change(input, { target: { value: '  iPhone guide  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
  expect(layers.getByRole('button', { name: 'Rename iPhone guide' })).toBeVisible();
  expect(screen.getByText('First heading')).toBeInTheDocument();
});

it('keeps Rename available while the canvas scrolls to a selected section', () => {
  const layers = openBuilder();
  const trigger = layers.getByRole('button', { name: 'Actions for Section' });
  trigger.focus();
  fireEvent.click(trigger);
  const canvas = document.querySelector('[data-builder-canvas]')!;
  fireEvent.scroll(canvas);
  expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
  fireEvent.scroll(trigger.closest('ul')!);
  expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 75, 44, 44));
  fireEvent.scroll(trigger.closest('ul')!);
  expect(screen.queryByRole('menu')).toBeNull();
});

it('holds a nested row still when opening its menu at the bottom of Layers', () => {
  const layers = openBuilder();
  const trigger = layers.getByRole('button', { name: 'Actions for Accordion' });
  const panel = trigger.closest<HTMLElement>('[data-layer-keys]')!;
  const row = trigger.closest('[data-layer-id]')!.firstElementChild!;
  vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 500));
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 468, 300, 40));
  const frames: FrameRequestCallback[] = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => frames.push(fn));
  fireEvent.click(trigger);
  frames.forEach(fn => fn(0));
  expect(panel.scrollTop).toBe(0);
  expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toBeVisible();
});

it('keeps a lower-case custom name independent from generated block names', () => {
  expect(layerName({ ...panels, advanced: { label: 'eBooks & FAQs' } })).toBe('eBooks & FAQs');
  expect(layerName(panels)).toBe('Accordion');
});

it.each([['accordion', 'question', 'Question'], ['tabs', 'tab', 'Name']])('edits the second %s title without changing its contents', (type, item, label) => {
  openBuilder(type);
  const toggle = screen.getByRole('button', { name: /Second heading/ });
  fireEvent.click(toggle);
  expect(screen.getByText('Second answer', { selector: '[data-editor-layer="body1"] span' })).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  const edit = screen.getByRole('button', { name: 'Edit ' + item + ' 2 title' });
  expect(edit).toBeVisible();
  fireEvent.click(edit);
  const input = within(screen.getByRole('dialog')).getByRole('textbox', { name: label });
  expect(input).toHaveFocus();
  expect(input).toHaveValue('Second heading');
  fireEvent.change(input, { target: { value: 'Is the gate open?' } });
  expect(toggle).toHaveTextContent('Is the gate open?');
  expect(screen.getByText('First heading', { selector: 'button' })).toBeInTheDocument();
  expect(screen.getByText('Second answer', { selector: '[data-editor-layer="body1"] span' })).toBeVisible();
});

it('keeps title controls out of previews and gives show more an edit button beside the toggle', () => {
  const block = { ...panels, type: 'show_more', props: { label: 'Read on' } };
  const { rerender } = render(<ContentBlock block={block} index={0} />);
  expect(screen.queryByRole('button', { name: 'Edit button labels' })).toBeNull();
  const select = vi.fn();
  rerender(<ContentBlock block={block} index={0} select={select} />);
  fireEvent.click(screen.getByRole('button', { name: 'Edit button labels' }));
  expect(select).toHaveBeenCalledWith('group');
  expect(screen.getByRole('button', { name: 'Read on' })).toHaveAttribute('aria-expanded', 'false');
});

it('makes the edit affordance visible on other folded list items', () => {
  const toggle = vi.fn();
  render(<ListItem name="card 1" title="Card 1" words="Visitors" open={false} toggle={toggle}
    first last move={vi.fn()} copy={vi.fn()} remove={vi.fn()}>Body</ListItem>);
  const row = screen.getByRole('button', { name: 'Visitors' });
  expect(row).toHaveAttribute('title', 'Edit card 1');
  expect(row.querySelectorAll('svg')).toHaveLength(2);
  fireEvent.click(row);
  expect(toggle).toHaveBeenCalledOnce();
});

const hero = { id: 'hero', label: 'Top banner', heading: 'Top banner', type: 'hero', locked: false, switch: { path: 'sections/hero/enabled', label: 'Show', value: true }, fields: [] };
const original = { key: 'about', name: 'About', sections: [hero], placeholders: [] } as unknown as AppPage;

it('only accepts title selections from the current visitor frame and origin', () => {
  vi.spyOn(builderApi, 'parts').mockRejectedValue(new Error('Offline fixture'));
  const origin = 'https://app.example.test';
  openBuilder('accordion', origin + '/builder-preview?page_frame=1');
  const frame = screen.getByTitle('Page canvas') as HTMLIFrameElement;
  const data = { type: 'sniff:builder-select', id: 'group', childId: 'body1' };
  fireEvent(window, new MessageEvent('message', { origin, source: window, data }));
  fireEvent(window, new MessageEvent('message', { origin: 'https://other.example.test', source: frame.contentWindow, data }));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent(window, new MessageEvent('message', { origin, source: frame.contentWindow, data }));
  expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('Second heading');
  fireEvent(window, new MessageEvent('message', { origin, source: frame.contentWindow, data: { ...data, childId: 'body0' } }));
  expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('First heading');
  expect(screen.getByRole('textbox', { name: 'Question' })).toHaveFocus();
});

it('edits the selected question of an original page and keeps its paired answer', () => {
  const layout: Design = { version: 1, order: ['hero', 'box'], hidden: [], names: {}, styles: {},
    blocks: [{ id: 'box', type: 'section', v: 1, blocks: [panels] }] };
  const change = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <NativeDesigner page={original} values={{ [DESIGN_PATH]: JSON.stringify(layout), 'sections/hero/enabled': true }} problems={{}} selection={{ kind: 'page' }} busy={false}
      onChange={change} onSelect={vi.fn()} onToggle={vi.fn()} openEditor={vi.fn()} canSave
      onTry={vi.fn()} onChooseStructure={vi.fn()} requestedLibrary={null} canvasBlock="group" canvasChild="body1" onCanvasHandled={vi.fn()} />
  </QueryClientProvider>);
  const input = screen.getByRole('textbox', { name: 'Question' });
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: 'Where is the park?' } });
  const saved = JSON.parse(change.mock.calls.at(-1)![1]) as Design;
  const group = saved.blocks[0]!.blocks![0]!;
  expect(group.props?.labels).toEqual(['First heading', 'Where is the park?']);
  expect(group.blocks).toEqual(blocks);
});

it('replaces a stale name for a custom section without changing an original section name', () => {
  const layout: Design = { version: 1, order: ['hero', 'box'], hidden: [], names: { hero: 'Top banner', box: 'Old name' }, styles: {},
    blocks: [{ id: 'box', type: 'section', v: 1, advanced: { label: 'Container' }, blocks: [{ id: 'first', type: 'heading', v: 1, props: { text: 'First' } }] }] };
  const change = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <NativeDesigner page={original} values={{ [DESIGN_PATH]: JSON.stringify(layout), 'sections/hero/enabled': true }} problems={{}} selection={{ kind: 'page' }} busy={false}
      onChange={change} onSelect={vi.fn()} onToggle={vi.fn()} openEditor={vi.fn()} canSave
      onTry={vi.fn()} onChooseStructure={vi.fn()} requestedLibrary={null} canvasBlock="" onCanvasHandled={vi.fn()} />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Rename Old name' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Layer name' }), { target: { value: 'eBooks' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
  const saved = JSON.parse(change.mock.calls.at(-1)![1]) as Design;
  expect(saved.names.hero).toBe('Top banner');
  expect(saved.names.box || layerName(saved.blocks[0]!)).toBe('eBooks');
  expect(saved.blocks[0]!.advanced?.label).toBe('eBooks');
});
