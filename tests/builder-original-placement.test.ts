import { describe, expect, it } from 'vitest';
import { placeOriginal, type Design } from '../src/modules/app-pages/nativeDesign';
import { findLayer } from '../src/modules/builder/layers';

describe('original section placement', () => {
  it('moves the same source between containers and returns it to page level', () => {
    const initial: Design = { version: 1, names: {}, styles: {}, order: ['intro', 'row'], hidden: [], blocks: [
      { id: 'row', type: 'section', v: 1, blocks: [{ id: 'grid', type: 'grid', v: 1, blocks: [] }] }
    ] };
    const placed = placeOriginal(initial, 'intro', 'Introduction', 'row');
    const box = Object.keys(placed.slots!)[0]!;
    expect(findLayer(placed.blocks, box)?.type).toBe('box');
    expect(findLayer(placed.blocks, box)?.advanced?.label).toBe('Introduction container');
    const moved = placeOriginal(placed, 'intro', 'Introduction', 'grid');
    expect(Object.values(moved.slots!)).toEqual(['intro']);
    expect(findLayer(moved.blocks, 'grid')?.blocks).toHaveLength(1);
    expect(placed.blocks[0]!.blocks).toHaveLength(2);
    const restored = placeOriginal(moved, 'intro', 'Introduction', '');
    expect(Object.keys(restored.slots ?? {})).toHaveLength(0);
    expect(restored.blocks).toEqual(initial.blocks);
    expect(restored.order).toEqual(initial.order);
  });
});
