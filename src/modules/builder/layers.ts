export interface Layer {
  id: string;
  type: string;
  v: number;
  props?: Record<string, unknown>;
  style?: Record<string, unknown>;
  advanced?: Record<string, unknown>;
  blocks?: Layer[];
  from?: string;
}
export type MenuAudience = 'everyone' | 'signed_in' | 'signed_out';
export interface MenuLink { label: string; target: string; enabled?: boolean; page?: string; audience?: MenuAudience; children?: MenuLink[] }
export type SiteBrand = Partial<Record<'logo' | 'share_image', string>>;
export type SiteSocial = Partial<Record<'facebook' | 'instagram' | 'tiktok' | 'youtube', string>>;
export interface SiteNotice { enabled: boolean; text: string; link_text: string; url: string }
export interface MenuGroup { slot: string; title: string; links: MenuLink[] }
export interface BuilderContent { sections: Layer[]; old_app?: unknown; navigation?: MenuGroup[]; notice?: SiteNotice; brand?: SiteBrand; social?: SiteSocial; phone_menus?: boolean }
type Change = (siblings: Layer[], index: number) => Layer[];

/** Applies one change to the siblings containing the selected layer and preserves untouched branches. */
function changeLayer(nodes: Layer[], id: string, change: Change): Layer[] {
  for (const [index, node] of nodes.entries()) {
    if (node.id === id) return change(nodes, index);
    if (!node.blocks?.length) continue;
    const blocks = changeLayer(node.blocks, id, change);
    if (blocks !== node.blocks) return nodes.map((item) => item === node ? { ...node, blocks } : item);
  }
  return nodes;
}

/** Replaces or removes one layer without discarding imported page metadata. */
export function editLayer(content: BuilderContent, id: string, edit: (layer: Layer) => Layer | null): BuilderContent {
  const sections = changeLayer(content.sections, id, (nodes, index) => {
    const next = edit(nodes[index]!);
    return next ? nodes.map((item, position) => position === index ? next : item) : nodes.filter((_, position) => position !== index);
  });
  return sections === content.sections ? content : { ...content, sections };
}

/** Moves a layer within its own container, leaving the draft intact at either boundary. */
export function moveLayer(content: BuilderContent, id: string, distance: number): BuilderContent {
  const sections = changeLayer(content.sections, id, (nodes, index) => {
    const target = index + distance;
    if (target < 0 || target >= nodes.length || target === index) return nodes;
    const copy = [...nodes];
    copy.splice(target, 0, ...copy.splice(index, 1));
    return copy;
  });
  return sections === content.sections ? content : { ...content, sections };
}

/** Finds a selected layer in the draft, including nested containers. */
export function findLayer(nodes: Layer[], id: string): Layer | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = node.blocks && findLayer(node.blocks, id);
    if (found) return found;
  }
}

/**
 * Finds the container for a selected block when inserting its sibling.
 *
 * @param nodes - Top-level sections or nested blocks.
 * @param id - The selected block.
 * @returns Its containing layer, or undefined for a top-level entry.
 */
export function parentLayer(nodes: Layer[], id: string): Layer | undefined {
  for (const node of nodes) {
    if (node.blocks?.some((child) => child.id === id)) return node;
    const parent = node.blocks && parentLayer(node.blocks, id);
    if (parent) return parent;
  }
}
