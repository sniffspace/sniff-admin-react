import { useEffect, useMemo, useState } from 'react';
import { builderApi } from '../builder/api';
import type { Layer } from '../builder/layers';
import type { Design } from './nativeDesign';

type Parts = Record<string, unknown>;

/**
 * Previews the live contents of a reference without copying any children to the draft.
 * @param layout - Editor layout, including position and visibility.
 * @param saved - Verified parts returned by the canvas service.
 * @returns Standalone sections and any unavailable references.
 */
export function projectLinks(layout: Design, saved: Parts) {
  const ids = new Map<string, string[]>();
  const unavailable: string[] = [];
  const blocks = layout.blocks.flatMap(node => {
    if (node.type !== 'saved_section') return [node];
    const key = String(node.props?.key ?? '');
    const rows = Object.hasOwn(saved, key) ? (saved[key] as {sections?: Layer[]})?.sections : undefined;
    const children: string[] = [];
    ids.set(node.id, children);
    if (!Array.isArray(rows) || !rows.length || rows.some(item => item?.type !== 'section')) {
      unavailable.push(node.id);
      return [];
    }
    let serial = 0;
    const child = (item:Layer):Layer => ({
      ...item, id:node.id + '_preview_' + ++serial, ...(item.blocks ? {blocks:item.blocks.map(child)} : {}),
    });
    return rows.flatMap(item => {
      const audience = node.advanced?.show_to;
      const advanced = {...item.advanced};
      if (audience && audience !== 'everyone') {
        if (advanced.show_to && advanced.show_to !== 'everyone' && advanced.show_to !== audience) return [];
        advanced.show_to = audience;
      }
      if (Array.isArray(node.advanced?.hide_on)) {
        advanced.hide_on = [...new Set([...(Array.isArray(advanced.hide_on) ? advanced.hide_on : []), ...node.advanced.hide_on])];
      }
      const section = child(item);
      if (!children.length) section.id = node.id;
      children.push(section.id);
      return [{...section, advanced, ...(node.style ? {style:{...item.style,...node.style}} : {})}];
    });
  });
  const map = (keys:string[]) => keys.flatMap(id => ids.get(id) ?? [id]);
  return { layout:{...layout, blocks, order:map(layout.order), hidden:map(layout.hidden)}, unavailable };
}

/**
 * Resolves published links only when their keys change. Text edits reuse the current response.
 * @param page - Original screen key.
 * @param raw - Serialised editor layout.
 * @returns The preview projection or null for pages without links.
 */
export function useLinkedLayout(page:string, raw:unknown) {
  const layout = useMemo(() => {
    if (typeof raw !== 'string' || !raw.includes('saved_section')) return null;
    try {
      const parsed:Design = JSON.parse(raw);
      return Array.isArray(parsed?.blocks) && Array.isArray(parsed.order) && Array.isArray(parsed.hidden) ? parsed : null;
    } catch { return null; }
  },[raw]);
  const keys = [...new Set(layout?.blocks.flatMap(item=>item.type==='saved_section' && typeof item.props?.key==='string' &&
    /^[a-z0-9_-]{1,100}$/.test(item.props.key) ? [item.props.key] : []) ?? [])].sort().join(',');
  const scope = page + ':' + keys;
  const [resolved,setResolved] = useState<{scope:string; saved:Parts}>();
  useEffect(()=>{
    if (!keys) return;
    const request = new AbortController();
    const finish = (saved:Parts) => { if (!request.signal.aborted) setResolved({scope,saved}); };
    void builderApi.parts(page,keys,request.signal).then(data=>finish(data.saved ?? {}),()=>finish({}));
    return ()=>request.abort();
  },[page,keys,scope]);
  return useMemo(()=>{
    if (!keys || !layout) return null;
    const ready = resolved?.scope === scope;
    const view = projectLinks(layout, ready ? resolved.saved : {});
    return {value:JSON.stringify(view.layout), missing:ready && view.unavailable.length>0};
  },[layout,keys,resolved,scope]);
}
