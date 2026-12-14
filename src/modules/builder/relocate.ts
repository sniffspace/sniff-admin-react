import { editLayer, findLayer, type BuilderContent, type Layer } from './layers';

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
  const remaining = editLayer(content, id, () => null);
  const insert = (layers: Layer[]) => {
    const next = [...layers];
    next.splice(Math.max(0, index), 0, moving);
    return next;
  };
  return destination
    ? editLayer(remaining, destination, (n) => ({ ...n, blocks: insert(n.blocks ?? []) }))
    : { ...remaining, sections: insert(remaining.sections) };
}
