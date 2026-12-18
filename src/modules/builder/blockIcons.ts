import {
  Bookmark, ChevronsDown, CirclePlay, Columns2, GalleryHorizontalEnd, Grid2X2, Hash, Heading, House, Image, Images,
  LayoutGrid, Link2, List, ListCollapse, Menu, Minus, Newspaper, PanelTop, PanelsTopLeft, Pilcrow, Quote, Square,
  SquareMousePointer, Star, Table2, Tag, Type, UnfoldVertical, type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  section: PanelTop, columns: Columns2, grid: LayoutGrid, box: Square, spacer: UnfoldVertical, divider: Minus,
  heading: Heading, text: Type, rich_text: Pilcrow, button: SquareMousePointer, link: Link2, list: List, quote: Quote, badge: Tag,
  picture: Image, gallery: Images, carousel: GalleryHorizontalEnd, video: CirclePlay, icon: Star,
  tabs: PanelsTopLeft, accordion: ListCollapse, show_more: ChevronsDown, table: Table2,
  home_feed: House, news_list: Newspaper, count: Hash, saved_section: Bookmark, menu: Menu,
};

/**
 * Gives a block the same picture wherever it is named: when it is added, in Layers and over its settings.
 *
 * @param type - The block's type, as the server names it.
 * @returns Its icon. A block this admin does not know yet gets a plain grid.
 */
export function blockIcon(type: string): LucideIcon {
  return ICONS[type] ?? Grid2X2;
}

/**
 * Names a kind of block the way the Add block panel does.
 *
 * @param type - The block's type.
 * @param label - The name the server gives that type, once it has answered.
 * @returns "Slider" for a carousel, "Rich text" for rich_text.
 */
export function blockName(type: string, label?: string): string {
  const name = label || type.replaceAll('_', ' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Names one entry of a list after the list: "Items" holds an "Item", "Entries" an "Entry".
 *
 * @param list - The list's own name, as the server gives it.
 * @returns The name of one entry. A list without a plural name keeps it.
 */
export function oneOfMany(list: string): string {
  return /ies$/i.test(list) ? list.replace(/ies$/i, 'y') : list.replace(/([^s])s$/i, '$1');
}

/**
 * Says which block of its kind a panel is about, when the block has words or a name of its own.
 *
 * @param kind - The kind's name, as blockName gives it.
 * @param own - The block's own name or first words.
 * @returns The words to show under the kind, or nothing when they would only repeat it.
 */
export function blockDetail(kind: string, own: string): string | undefined {
  return own && own.toLowerCase() !== kind.toLowerCase() ? own : undefined;
}
