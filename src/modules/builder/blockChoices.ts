import { layerName } from '../app-pages/nativeDesign';
import type { Layer } from './layers';

export interface ContentChoice {
  key: string;
  context: string;
  value: string;
  picture?: boolean;
  open: () => void;
}

/**
 * Lists editable blocks by their visible wording and position, including nested columns.
 *
 * @param nodes - Blocks in display order.
 * @param select - Opens the exact block in the settings panel.
 * @param parent - The containing layer name.
 * @returns One choice per block, including blocks without any wording yet.
 */
export function blockChoices(nodes: Layer[], select: (id: string) => void, parent = ''): ContentChoice[] {
  return nodes.flatMap((node, index): ContentChoice[] => {
    const label = layerName(node);
    const props = node.props ?? {};
    const words = [props.title, props.text, props.label, props.alt, props.caption, props.html, props.cta_label, props.subtitle, props.guest_label, props.host_label]
      .filter(item => typeof item === 'string').join(' ').replace(/<[^>]*>/g, ' ').trim();
    const context = [parent, (index + 1) + '. ' + label].filter(Boolean).join(' › ');
    return [{ key: node.id, context, value: words || label, picture: node.type === 'picture', open: () => select(node.id) },
      ...blockChoices(node.blocks ?? [], select, context)];
  });
}
