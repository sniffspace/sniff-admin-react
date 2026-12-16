import type { BuilderContent, Layer } from './layers';

/** The group of the ready-made layouts that are a whole page (builder.pageTemplates.js). */
export const PAGE_TEMPLATES = 'Page templates';

const isTitle = (node?: Layer) => node?.type === 'heading' && node.props?.level === 1;
const hasTitle = (nodes: Layer[]): boolean => nodes.some(node => isTitle(node) || hasTitle(node.blocks ?? []));

/**
 * Whether a page still has only the title the server gives a page when it is made.
 *
 * @param content - The page as it stands in the editor.
 * @returns False as soon as anything else is on it.
 */
export function isNewPage({ sections, old_app }: BuilderContent): boolean {
  if (old_app) return false;
  const [start, ...others] = sections;
  if (!start) return true;
  const title = start.blocks?.[0];
  return !others.length && start.type === 'section' && !start.from && !start.props && !start.style
    && !start.advanced && start.blocks?.length === 1 && isTitle(title)
    && !title?.style && !title?.advanced && !title?.from;
}

/**
 * Starts a new page from a whole page layout. The layout takes the place of the starting title, which
 * would otherwise stay as a second main heading, and the page's own name becomes the layout's title.
 *
 * @param content - The page as it stands in the editor.
 * @param sections - The layout, with ids that are ready to insert.
 * @returns The started page, or null when the layout must be inserted beside what is there.
 */
export function startPage(content: BuilderContent, sections: Layer[]): BuilderContent | null {
  if (!isNewPage(content) || !hasTitle(sections)) return null;
  const name = content.sections[0]?.blocks?.[0]?.props?.text;
  const titled = (nodes: Layer[]): Layer[] => nodes.map(node => ({
    ...node,
    ...(isTitle(node) && name ? { props: { ...node.props, text: name } } : {}),
    ...(node.blocks ? { blocks: titled(node.blocks) } : {}),
  }));
  return { ...content, sections: titled(sections) };
}
