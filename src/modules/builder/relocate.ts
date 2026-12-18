import { editLayer, findLayer, parentLayer, type BuilderContent, type Layer } from './layers';

/**
 * Moves a subtree to an allowed container in one undoable change.
 *
 * @param content - The current draft.
 * @param id - The moving layer.
 * @param destination - The new parent, or an empty string for the page root.
 * @param index - Position in the destination after removal.
 * @param holds - Whether the catalogue allows a type to contain blocks.
 * @returns The moved tree, or the original document for an invalid move.
 */
export function relocateLayer(
  content: BuilderContent,
  id: string,
  destination: string,
  index: number,
  holds: (type: string) => boolean
): BuilderContent {
  const moving = findLayer(content.sections, id);
  const rootOnly = moving?.type === 'section' || moving?.type === 'saved_section';
  if (
    !moving ||
    rootOnly !== (destination === '') ||
    destination === id ||
    findLayer(moving.blocks ?? [], destination)
  )
    return content;
  const parent = destination ? findLayer(content.sections, destination) : undefined;
  if (destination && (!parent || !holds(parent.type))) return content;
  const height = (n: Layer): number => 1 + (n.blocks ?? []).reduce((max, c) => Math.max(max, height(c)), 0);
  const depth = (nodes: Layer[], at: number): number => {
    for (const n of nodes) {
      if (n.id === destination) return at;
      const found = n.blocks && depth(n.blocks, at + 1);
      if (found) return found;
    }
    return 0;
  };
  if (depth(content.sections, 1) + height(moving) > 13) return content;
  const insert = (layers: Layer[]) => {
    const next = [...layers];
    next.splice(Math.max(0, index), 0, moving);
    return next;
  };
  if (parent?.blocks?.includes(moving)) {
    return editLayer(content, destination, node => ({ ...node, blocks: insert(node.blocks!.filter(item => item !== moving)) }));
  }
  const remaining = editLayer(content, id, () => null);
  return destination
    ? editLayer(remaining, destination, (n) => ({ ...n, blocks: insert(n.blocks ?? []) }))
    : { ...remaining, sections: insert(remaining.sections) };
}

export type DropSide = 'before' | 'inside' | 'after';

/**
 * Moves a layer to the place marked by the drop line.
 *
 * @param content - The current draft.
 * @param id - The layer being dragged.
 * @param target - The layer under the pointer.
 * @param side - Above, inside or below the target.
 * @param holds - Whether the catalogue allows a type to contain blocks.
 * @returns The moved draft, or the same object when nothing would change.
 */
export function dropLayer(content: BuilderContent, id: string, target: string, side: DropSide, holds: (type: string) => boolean): BuilderContent {
  if (id === target) return content;
  if (side === 'inside') return relocateLayer(content, id, target, Number.MAX_SAFE_INTEGER, holds);
  const parent = parentLayer(content.sections, target);
  const siblings = parent?.blocks ?? content.sections;
  const from = siblings.findIndex(node => node.id === id);
  const index = siblings.filter(node => node.id !== id).findIndex(node => node.id === target) + Number(side === 'after');
  return index === from ? content : relocateLayer(content, id, parent?.id ?? '', index, holds);
}

/**
 * Reads the drop side from the pointer's place on a row and keeps only sides that would be accepted.
 *
 * @param content - The current draft.
 * @param id - The layer being dragged.
 * @param target - The layer under the pointer.
 * @param at - The pointer's height on the row, from 0 at the top to 1 at the bottom.
 * @param holds - Whether the catalogue allows a type to contain blocks.
 * @returns The side to mark, or null when the layer cannot be dropped here.
 */
export function dropSide(content: BuilderContent, id: string, target: string, at: number, holds: (type: string) => boolean): DropSide | null {
  const edge: DropSide = at < 0.5 ? 'before' : 'after';
  const node = findLayer(content.sections, target);
  // A child cannot sit beside a page section. An unchanged edge beside a nested box must stay put.
  const movingSection = content.sections.some(section => section.id === id);
  const inside = node && holds(node.type) && !movingSection &&
    (content.sections.includes(node) || (at > 0.25 && at < 0.75));
  const side = inside ? 'inside' : edge;
  return dropLayer(content, id, target, side, holds) === content ? null : side;
}
