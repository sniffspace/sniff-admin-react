import { expect, it } from 'vitest';
import { relocateLayer } from '../src/modules/builder/relocate';
import type { BuilderContent } from '../src/modules/builder/layers';

it('moves a block into an empty container without corrupting its children or allowing cycles', () => {
  const doc: BuilderContent = { sections: [{ type: 'section', v: 1, id: 'a', blocks: [{ type: 'box', id: 'box', v: 1, blocks: [{ type: 'heading', id: 'h', v: 1 }] }] }, { type: 'section', v: 1, id: 'b', blocks: [] }] };
  const accept = (type: string) => ['section','box'].includes(type);
  const moved = relocateLayer(doc, 'box', 'b', 0, accept);
  expect(moved.sections[0]!.blocks).toEqual([]);
  expect(moved.sections[1]!.blocks?.[0]?.blocks?.[0]?.id).toBe('h');
  expect(relocateLayer(doc, 'a', 'box', 0, accept)).toBe(doc);
  expect(relocateLayer(doc, 'box', 'h', 0, accept)).toBe(doc);
});
