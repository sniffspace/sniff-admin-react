import { expect, it } from 'vitest';
import { makeLayer } from '../src/modules/app-pages/nativeDesign';
import { editLayer, moveLayer, type Layer } from '../src/modules/builder/layers';
import { insertionChoices, insertLayers } from '../src/modules/builder/layerInsertion';
import { relocateLayer } from '../src/modules/builder/relocate';

const text = (id: string): Layer => ({ id, type: 'text', v: 1, props: { text: id } });
const panels = (type: string): Layer => ({
  id: 'guide', type, v: 1, props: { labels: ['Arrival', 'Departure'] }, blocks: [text('early'), text('late')],
});

it.each(['tabs', 'accordion', 'show_more', 'carousel'])('starts %s with visible content in both editors', type => {
  const node = makeLayer(type, true);
  expect(node.blocks?.[0]?.type).toBe('text');
  expect(node.blocks?.[0]?.props?.text).toBeTruthy();
  if (type === 'carousel') expect(node.blocks).toHaveLength(2);
});

it.each(['accordion', 'tabs'])('keeps %s names paired with their content through delete, reorder and drag', type => {
  const source = { sections: [panels(type)] };
  const removed = editLayer(source, 'early', () => null);
  expect(removed.sections[0]?.props?.labels).toEqual(['Departure']);
  const moved = moveLayer(source, 'late', -1);
  expect(moved.sections[0]?.props?.labels).toEqual(['Departure', 'Arrival']);
  const dragged = relocateLayer(source, 'late', 'guide', 0, () => true);
  expect(dragged.sections[0]?.props?.labels).toEqual(['Departure', 'Arrival']);
  expect(source.sections[0]?.props?.labels).toEqual(['Arrival', 'Departure']);
});

it.each(['tabs', 'accordion'])('makes every new child in %s visible and preserves existing labels', type => {
  const tree = { blocks: [panels(type)], order: ['guide'] };
  const inserted = insertLayers(tree, [text('another')], { id: 'early', side: 'after' });
  expect(inserted.blocks[0]?.props?.labels).toEqual(['Arrival', expect.stringMatching(/\S/), 'Departure']);
  const duplicated = editLayer({ sections: tree.blocks }, 'guide', node => ({
    ...node, blocks: [node.blocks![0]!, text('copy'), node.blocks![1]!],
  }));
  expect(duplicated.sections[0]?.props?.labels).toHaveLength(3);
});

it.each(['tabs', 'accordion'])('adds a block beside the content of one panel of %s, not as a panel of its own', type => {
  const tree = { blocks: [panels(type)], order: ['guide'] };
  const once = insertLayers(tree, [text('extra')], { id: 'late', side: 'with' });
  const group = once.blocks[0]?.blocks?.[1];
  expect(once.blocks[0]?.props?.labels).toEqual(['Arrival', 'Departure']);
  expect(once.blocks[0]?.blocks).toHaveLength(2);
  expect(group?.type).toBe('box');
  expect(group?.blocks?.map(block => block.id)).toEqual(['late', 'extra']);
  // The second one joins the same group instead of nesting a group in a group.
  const twice = insertLayers(once, [text('more')], { id: group!.id, side: 'with' });
  expect(twice.blocks[0]?.blocks?.[1]?.blocks?.map(block => block.id)).toEqual(['late', 'extra', 'more']);
  expect(tree.blocks[0]?.blocks?.[1]?.id).toBe('late');
  // The place is offered by the panel's own name.
  expect(insertionChoices(tree, {}, false).filter(choice => choice.point.side === 'with').map(choice => choice.text)).toEqual(['In Arrival', 'In Departure']);
  expect(insertionChoices(tree, {}, true).some(choice => choice.point.side === 'with')).toBe(false);
});

it('leaves untouched labels and non-interactive containers alone during text changes', () => {
  const node = panels('tabs');
  const next = editLayer({ sections: [node] }, 'early', () => text('early'));
  expect(next.sections[0]?.props).toBe(node.props);
  const section = { ...node, type: 'section' };
  expect(moveLayer({ sections: [section] }, 'late', -1).sections[0]?.props).toBe(section.props);
});
