import type { Catalogue } from './api';

const GROUPS: readonly { name: string; types: readonly string[] }[] = [
  { name: 'Layout', types: ['section', 'columns', 'grid', 'box', 'spacer', 'divider'] },
  { name: 'Text and buttons', types: ['heading', 'text', 'rich_text', 'button', 'link', 'list', 'quote', 'badge'] },
  { name: 'Pictures and video', types: ['picture', 'gallery', 'carousel', 'video', 'icon'] },
  { name: 'Interactive', types: ['tabs', 'accordion', 'show_more', 'table'] },
  { name: 'Live from the site', types: ['home_feed', 'news_list', 'count'] },
  { name: 'Saved', types: ['saved_section'] },
];

type Block = [type: string, spec: Catalogue[string]];

/**
 * Sorts blocks into the groups the panel shows, each in the order people reach for them.
 *
 * @param blocks - The blocks to show, as the server offers them.
 * @returns The groups that have something in them. A block this admin does not know yet is kept under More.
 */
export function groupBlocks(blocks: Block[]): { name: string; blocks: Block[] }[] {
  const known = new Set(GROUPS.flatMap(group => group.types));
  const byType = new Map(blocks);
  const named = GROUPS.map(({ name, types }) => ({
    name,
    blocks: types.flatMap((type): Block[] => { const spec = byType.get(type); return spec ? [[type, spec]] : []; }),
  }));
  return [...named, { name: 'More', blocks: blocks.filter(([type]) => !known.has(type)) }].filter(group => group.blocks.length > 0);
}
