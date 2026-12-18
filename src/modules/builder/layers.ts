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
export interface FooterSettings {
  show_footer?: boolean;
  tab_explore?: string; tab_host?: string; tab_bookings?: string;
  tab_chats?: string; tab_profile?: string; tab_login?: string;
  show_logo?: boolean; show_columns?: boolean; show_copyright?: boolean; show_legal?: boolean;
  show_store?: boolean; show_google?: boolean; show_apple?: boolean; show_locations?: boolean; show_social?: boolean;
  logo?: string; logo_alt?: string; download_label?: string; copyright?: string;
  store_google_eyebrow?: string; store_google_name?: string; google_url?: string;
  store_apple_eyebrow?: string; store_apple_name?: string; apple_url?: string;
  popular_locations_title?: string; popular_locations_empty?: string; popular_locations_error?: string;
  popular_locations_loading?: string; support?: SiteNotice;
}
export interface BuilderContent { footer_settings?: FooterSettings; sections: Layer[]; old_app?: unknown; navigation?: MenuGroup[]; notice?: SiteNotice; brand?: SiteBrand; social?: SiteSocial; phone_menus?: boolean }
/**
 * Warns when publishing would show only the initial page heading.
 *
 * @param content - The exact page selected for publication.
 * @param fallback - The confirmation for a populated page.
 * @returns The message to show before publishing.
 */
export function publicationMessage(content: BuilderContent | undefined, fallback: string) {
  const section = content?.sections[0];
  if (content?.sections.length === 1 && section?.type === 'section' && !section.from
    && section.blocks?.length === 1 && section.blocks[0]?.type === 'heading') {
    return 'This page contains only a heading. Choose Cancel to add more content, or Publish to show just the heading.';
  }
  return fallback;
}

type Change = (siblings: Layer[], index: number) => Layer[];

/**
 * Keeps each accordion question or tab label with its own content. The renderer
 * reads parallel arrays, so an index alone cannot identify a moved answer.
 *
 * @param before - Original layer and its labels.
 * @param after - Edited layer, including any explicitly updated labels.
 * @returns The edited layer with matching labels in the new order.
 */
function alignPanels(before: Layer, after: Layer): Layer {
  if ((before.type !== 'tabs' && before.type !== 'accordion') || before.type !== after.type
    || before.props?.labels !== after.props?.labels || !after.blocks || before.blocks === after.blocks) return after;
  const original = before.blocks ?? [];
  if (original.length === after.blocks.length && original.every((child, i) => child.id === after.blocks?.[i]?.id)) return after;
  const names = Array.isArray(before.props?.labels) ? before.props.labels : [];
  const byId = new Map(original.map((child, i) => [child.id, names[i]]));
  const spare = names.slice(original.length);
  const labels = after.blocks.map((child, i) => (byId.has(child.id) ? byId.get(child.id) : spare.shift())
    ?? (before.type === 'tabs' ? 'Tab ' : 'Question ') + (i + 1));
  return { ...after, props: { ...after.props, labels: [...labels, ...spare] } };
}

/** Applies one change to the siblings containing the selected layer and preserves untouched branches. */
function changeLayer(nodes: Layer[], id: string, change: Change): Layer[] {
  for (const [index, node] of nodes.entries()) {
    if (node.id === id) return change(nodes, index);
    if (!node.blocks?.length) continue;
    const blocks = changeLayer(node.blocks, id, change);
    if (blocks !== node.blocks) return nodes.map((item) => item === node ? alignPanels(node, { ...node, blocks }) : item);
  }
  return nodes;
}

/** Replaces or removes one layer without discarding imported page metadata. */
export function editLayer(content: BuilderContent, id: string, edit: (layer: Layer) => Layer | null): BuilderContent {
  const sections = changeLayer(content.sections, id, (nodes, index) => {
    const next = edit(nodes[index]!);
    return next ? nodes.map((item, position) => position === index ? alignPanels(item, next) : item) : nodes.filter((_, position) => position !== index);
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

const DEVICES = ['phone', 'tablet', 'desktop'];

/**
 * Says whether a part is hidden on every device, so no visitor sees it.
 *
 * @param layer - Any part of a page.
 * @returns True when it is hidden on phones, tablets and desktops alike.
 */
export function hiddenEverywhere(layer: Layer): boolean {
  const hidden = layer.advanced?.hide_on;
  return Array.isArray(hidden) && DEVICES.every(device => hidden.includes(device));
}

/**
 * Shows a part on every device, or hides it from all of them.
 *
 * @param layer - The part to change.
 * @param shown - Whether visitors are to see it.
 * @returns The changed part. Its other settings stay as they are.
 */
export function showLayer(layer: Layer, shown: boolean): Layer {
  return { ...layer, advanced: { ...layer.advanced, hide_on: shown ? [] : [...DEVICES] } };
}
