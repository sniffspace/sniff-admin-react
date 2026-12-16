import { builderApi, type Catalogue } from './api';
import type { Layer } from './layers';

const missing = 'A saved section is no longer available. Choose a published section and try again.';

/**
 * Resolves shared references for renderers that receive self-contained sections.
 *
 * @param page - The target original screen or site part.
 * @param sections - The layout, which can reference the same section more than once.
 * @param catalogue - The block versions the editor can safely insert.
 * @returns Published content in the source order, ready for cloning with fresh IDs.
 */
export async function copyPublishedSections(page: string, sections: Layer[], catalogue: Catalogue): Promise<Layer[]> {
  const keys = new Set<string>();
  for (const node of sections) {
    if (node.type !== 'saved_section') continue;
    const key = node.props?.key;
    if (typeof key !== 'string' || !/^[a-z0-9_-]{1,100}$/.test(key)) throw new Error(missing);
    keys.add(key);
  }
  if (!keys.size) return sections;
  if (keys.size > 50) throw new Error('Insert up to 50 different saved sections at a time.');
  const { saved } = await builderApi.parts(page, [...keys].join(','));
  let count = 0;
  /**
   * Bounds the work of expanding multiple references before cloning the layout.
   *
   * @param node - A block in the expanded layout.
   * @param depth - Its depth below the top level.
   */
  function validate(node: Layer, depth: number): void {
    if (depth > 12 || ++count > 2000) throw new Error('Insert a smaller group of sections at a time.');
    if (!node || node.type === 'saved_section' || !Object.hasOwn(catalogue, node.type) ||
        !catalogue[node.type]?.versions.includes(node.v) || (depth === 0) !== (node.type === 'section') ||
        (node.blocks !== undefined && !Array.isArray(node.blocks))) {
      throw new Error('A section contains an unsupported block. Check the saved section before inserting it.');
    }
    for (const child of node.blocks ?? []) validate(child, depth + 1);
  }
  const result: Layer[] = [];
  for (const node of sections) {
    const key = node.type === 'saved_section' ? String(node.props?.key) : '';
    const part = saved && Object.hasOwn(saved, key) ? saved[key] as { sections?: Layer[] } | null : null;
    const items = node.type === 'saved_section' ? part?.sections : [node];
    if (!Array.isArray(items) || !items.length) throw new Error(missing);
    if (result.length + items.length > 500) throw new Error('Insert up to 500 sections at a time.');
    for (const item of items) {
      validate(item, 0);
      if (node.type !== 'saved_section' || !node.advanced) {
        result.push(item);
        continue;
      }
      // A copied section must never be shown to a wider audience than its reference.
      const advanced = { ...item.advanced };
      const audience = node.advanced.show_to;
      if (audience !== undefined && audience !== 'everyone') {
        if ((audience !== 'signed_in' && audience !== 'signed_out') ||
            (advanced.show_to !== undefined && advanced.show_to !== 'everyone' && advanced.show_to !== audience)) {
          throw new Error('The section and its copy have conflicting visibility settings. Check who can see them.');
        }
        advanced.show_to = audience;
      }
      if (node.advanced.hide_on !== undefined) {
        const devices = node.advanced.hide_on;
        if (!Array.isArray(devices) || devices.some(device => !['phone', 'tablet', 'desktop'].includes(device))) {
          throw new Error('Check the device settings for this section.');
        }
        advanced.hide_on = [...new Set([...(Array.isArray(advanced.hide_on) ? advanced.hide_on : []), ...devices])];
      }
      result.push({ ...item, advanced });
    }
  }
  return result;
}
