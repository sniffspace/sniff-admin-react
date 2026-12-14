import { describe, expect, it } from 'vitest';
import { editLayer, moveLayer, type BuilderContent } from '../src/modules/builder/layers';

const content: BuilderContent = { old_app: { screen: 'example' }, sections: [
  { id: 's', type: 'section', v: 1, blocks: [
    { id: 'a', type: 'heading', v: 1, props: { text: 'Existing heading' }, from: 'original-title' },
    { id: 'b', type: 'text', v: 1, props: { text: 'First visit' } },
  ] },
] };

describe('editing the layer tree', () => {
  it('moves a nested layer without losing its original mapping or mutating the previous draft', () => {
    const changed = moveLayer(content, 'b', -1);
    expect(changed.sections[0]?.blocks?.map((node) => node.id)).toEqual(['b', 'a']);
    expect(changed.old_app).toBe(content.old_app);
    expect(changed.sections[0]?.blocks?.[1]).toBe(content.sections[0]?.blocks?.[0]);
    expect(content.sections[0]?.blocks?.[0]?.id).toBe('a');
    expect(moveLayer(content, 'a', -1)).toBe(content);
  });
  it('edits a single nested block without rebuilding unknown blocks or changing order', () => {
    const changed = editLayer(content, 'a', (node) => ({ ...node, props: { ...node.props, text: 'New heading' } }));
    expect(changed.sections[0]?.blocks?.[0]?.from).toBe('original-title');
    expect(changed.sections[0]?.blocks?.[1]).toBe(content.sections[0]?.blocks?.[1]);
    expect(editLayer(content, 'missing', () => null)).toBe(content);
  });
});
