import { layerName } from '../app-pages/nativeDesign';
import type { Layer } from './layers';

export type Step = { id: string; label: string };

/**
 * Locates a block in its current section, including original sections placed in a container.
 *
 * @param nodes - Top-level blocks or a container's direct children.
 * @param id - Selected or dragged-over layer.
 * @param slots - Original sections placed inside custom containers.
 * @param labels - Names for original sections and renamed layers.
 * @returns Parent sections in display order, ending with the selected layer.
 */
export function layerPath(nodes: Layer[], id: string, slots?: Record<string, string>, labels?: Record<string, string>): Step[] {
  if (!id) return [];
  for (const node of nodes) {
    const step = { id: node.id, label: labels?.[node.id] || layerName(node) };
    if (node.id === id) return [step];
    if (slots?.[node.id] === id) return [step, { id, label: labels?.[id] || id }];
    const branch = node.blocks?.length && layerPath(node.blocks, id, slots, labels);
    if (branch && branch.length) return [step, ...branch];
  }
  return [];
}
