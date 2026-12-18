import type {BlockField,Catalogue} from './api';
import { panelTypes } from './layerInsertion';
import type {Layer} from './layers';

/** Lists only the settings that can affect this layer's current arrangement. */
export function layerFields(node:Layer,catalogue:Catalogue):Record<string,BlockField>{
  const fields=catalogue[node.type]?.fields??{};
  if (node.type === 'tabs' || node.type === 'accordion') {
    return Object.fromEntries(Object.entries(fields).filter(([key]) => key !== 'labels'));
  }
  if (node.type === 'home_feed') {
    const source = node.props?.source;
    const keys = new Set(['source', 'title', 'show_title']);
    if (source === 'Latest spaces') { keys.add('cta_label'); keys.add('show_cta'); }
    if (source === 'Testimonials') { keys.add('subtitle'); keys.add('show_subtitle'); }
    if (source === 'Testimonials' || source === 'FAQs') { keys.add('guest_label'); keys.add('host_label'); }
    return Object.fromEntries(Object.entries(fields).filter(([key]) => keys.has(key)));
  }
  if(node.type!=='columns')return fields;
  const imageCard=node.blocks?.some(child=>child.type==='picture') && (node.blocks?.length??0)===2;
  const result={...fields};
  if(imageCard){delete result.count;delete result.split;}
  if(node.blocks?.length!==2)delete result.split;
  if(!imageCard)delete result.image_position;
  return result;
}

/**
 * Says why a block's Content tab has no fields, so an empty panel never looks broken.
 *
 * @param type - The block's type.
 * @returns The words to show, or nothing for tabs and questions: those are edited right there.
 */
export function emptyNote(type: string): string | undefined {
  if (panelTypes.has(type)) return undefined;
  return type === 'columns' || type === 'grid'
    ? 'This block holds other blocks. How many columns it has is under Layout.'
    : 'Nothing to fill in here. Its size and look are under Layout and Style.';
}
