import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { NativeDesigner } from '@/modules/app-pages/NativeDesigner';
import { DESIGN_PATH, designOf, type Design } from '@/modules/app-pages/nativeDesign';
import { editsOf } from '@/modules/app-pages/pageParts';
import { insertLayers } from '@/modules/builder/layerInsertion';
import type { AppPage } from '@/modules/app-pages/api';
import type { Layer } from '@/modules/builder/layers';

const page = { key: 'about', name: 'About', sections: [], placeholders: [] } as unknown as AppPage;
const parts = ['First', 'Middle', 'Last'];
const headings = parts.map(id => ({ id, type: 'heading', v: 1, props: { text: id } }));

/**
 * Moves a real Layers row, serialises the draft request and opens the saved layout.
 *
 * @param sections - Starting sections.
 * @param from - Accessible title of the dragged layer.
 * @param target - Accessible title at the pointer.
 * @param y - Pointer height within a 40 pixel row.
 * @returns The editor layout reopened from the submitted field.
 */
function savedMove(sections: Layer[], from: string, target: string, y: number) {
  const layout: Design = { version: 1, order: sections.map(s => s.id), blocks: sections, hidden: [], names: {}, styles: {} };
  const values = { [DESIGN_PATH]: JSON.stringify(layout) };
  const change = vi.fn();
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <NativeDesigner page={page} values={values} problems={{}} selection={{kind:'page'}} busy={false}
      onChange={change} onSelect={vi.fn()} onToggle={vi.fn()} openEditor={vi.fn()} canSave
      onTry={vi.fn()} onChooseStructure={vi.fn()} requestedLibrary={null} canvasBlock="" onCanvasHandled={vi.fn()} />
  </QueryClientProvider>);
  if (sections.length === 1) fireEvent.click(screen.getByRole('button', {name: 'Parts of Container'}));
  const source = screen.getByRole('button', {name: 'Actions for ' + from}).closest('li')!;
  const button = screen.getByRole('button', {name: 'Actions for ' + target});
  const row = button.closest('li')!.firstElementChild!;
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 40 } as DOMRect);
  const data = new Map<string, string>();
  const transfer = { setData: (key: string, value: string) => data.set(key, value), getData: (key: string) => data.get(key) ?? '' };
  fireEvent.dragStart(source, { dataTransfer: transfer });
  for (const name of ['dragover', 'drop']) {
    const event = new MouseEvent(name, { bubbles: true, cancelable: true, clientY: 100 + y });
    Object.defineProperty(event, 'dataTransfer', { value: transfer });
    fireEvent(row, event);
  }
  fireEvent.dragEnd(source);
  expect(change).toHaveBeenCalledTimes(1);
  const [path, raw] = change.mock.calls[0]!;
  expect(path).toBe(DESIGN_PATH);
  const draft = editsOf(page, { ...values, [path]: raw });
  view.unmount();
  return designOf(page, JSON.parse(JSON.stringify(draft))[0].value);
}

it.each([
  ['First', 'Last', 3, ['Middle', 'First', 'Last']],
  ['Last', 'First', 37, ['First', 'Last', 'Middle']],
] as const)('saves the chosen side of %s moved towards %s for sections and siblings', (from, target, y, expected) => {
  const nested = savedMove([{ id:'box', type:'section', v:1, advanced:{ label:'Container' }, blocks:headings }], from, target, y);
  expect(nested.blocks[0]!.blocks!.map(item => item.id)).toEqual(expected);
  const sections = headings.map(item => ({ id:item.id, type:'section', v:1, advanced:{ label:item.id }, blocks:[] }));
  expect(savedMove(sections, from, target, y).order).toEqual(expected);
});

it('keeps a full section after the visible host of a relocated card, not its old page position', () => {
  const layout: Design = { version:1, order:['cards','middle','host','end'], names:{}, styles:{}, hidden:[],
    slots:{slot:'cards'}, blocks:[{id:'host',type:'section',v:1,blocks:[{id:'slot',type:'box',v:1,blocks:[]}]}] };
  const updated = insertLayers(layout, [{ id:'addition',type:'section',v:1,blocks:[] }],
    { id:'sections/cards/data/items/0',side:'inside' }, true);
  expect(updated.order).toEqual(['cards','middle','host','addition','end']);
});
