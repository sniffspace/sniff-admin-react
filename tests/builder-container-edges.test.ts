import { expect, it } from 'vitest';
import { dropSide, dropLayer } from '@/modules/builder/relocate';

const text = { id: 'text', type: 'heading', v: 1, props: { text: 'Heading' } };
const box = { id: 'box', type: 'box', v: 1, blocks: [] };
const last = { id: 'last', type: 'heading', v: 1, props: { text: 'Last' } };
const content = { sections: [{ id: 'container', type: 'section', v: 1, blocks: [text, box, last] }] };

/**
 * Recognises containers in the page fixture.
 *
 * @param type - Layer type.
 * @returns Whether this layer can hold another block.
 */
const holds = (type: string) => type === 'section' || type === 'box';

it('does not put an adjacent block inside the box when its existing edge was chosen', () => {
  expect(dropSide(content, 'text', 'box', 0.1, holds)).toBeNull();
  expect(dropSide(content, 'last', 'box', 0.9, holds)).toBeNull();
});

it('keeps centre drops inside and other edge drops alongside the box', () => {
  expect(dropSide(content, 'text', 'box', 0.5, holds)).toBe('inside');
  expect(dropSide(content, 'text', 'box', 0.9, holds)).toBe('after');
  expect(dropSide(content, 'last', 'box', 0.1, holds)).toBe('before');
  const updated = dropLayer(content, 'text', 'box', 'after', holds);
  expect(updated.sections[0]?.blocks?.map(block => block.id)).toEqual(['box', 'text', 'last']);
});
