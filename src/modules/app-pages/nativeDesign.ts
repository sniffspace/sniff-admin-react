import { buttonFields, youtubeId } from './editorUrls';
import type { AppPage, AppPageSection } from './api';
import { isList, type Value, type Values } from './pageParts';
import { copySources, wordsOf, withoutIds } from './listOps';
import { editLayer, findLayer, type Layer } from '../builder/layers';

export const DESIGN_PATH = 'page/builder_layout';

/**
 * Applies a field change and keeps saved visibility settings with their rows after reordering.
 * @param values - Current page fields in the editor.
 * @param path - The field to update.
 * @param value - The new field value, including stable local IDs on list entries.
 * @returns The updated fields and any adjusted visibility paths.
 */
export function withFieldChange(values: Values, path: string, value: Value): Values {
  const original = values[path];
  if (original === value) return values;
  const next = { ...values, [path]: value };
  const raw = values[DESIGN_PATH];
  if (!Array.isArray(original) || !Array.isArray(value) || typeof raw !== 'string' || (!raw.includes('"hiddenFields"') && !raw.includes('"rowSlots"'))) return next;
  const sameOrder = original.length === value.length && original.every((row, index) => {
    const following = value[index];
    return typeof row === 'string' || (following && typeof following !== 'string' && row._id === following._id);
  });
  if (sameOrder) return next;
  let design: Design;
  try { design = JSON.parse(raw); } catch { return next; }
  const previous = Array.isArray(design?.hiddenFields) ? design.hiddenFields : [];
  const indices = new Map<string, number>();
  value.forEach((row, index) => { if (typeof row !== 'string') indices.set(row._id, index); });
  const prefix = path + '/';
  const hiddenFields = previous.flatMap(hidden => {
    if (typeof hidden !== 'string') return [];
    if (!hidden.startsWith(prefix)) return [hidden];
    const [token, ...rest] = hidden.slice(prefix.length).split('/');
    if (token === undefined || !/^\d+$/.test(token)) return [hidden];
    const row = original[Number(token)];
    if (!row || typeof row === 'string') return [hidden];
    const index = indices.get(row._id);
    return index === undefined ? [] : [prefix + [index, ...rest].join('/')];
  });
  if (design.rowSlots) {
    const rowSlots = { ...design.rowSlots };
    const hosts = new Map(design.blocks.map(block => [block.id, block]));
    const removed = new Set<string>();
    const copies: Layer[] = [];
    const sources = new Set(original.flatMap(item => typeof item === 'string' ? [] : [item._id]));
    const duplicates = new Map<string, number>();
    value.forEach((row, index) => {
      if (typeof row === 'string' || sources.has(row._id)) return;
      const source = copySources.get(row);
      if (source) duplicates.set(source, index);
    });
    for (const [id, slot] of Object.entries(rowSlots)) {
      if (!slot.startsWith(prefix)) continue;
      const item = original[Number(slot.slice(prefix.length))];
      if (!item || typeof item === 'string') continue;
      const index = indices.get(item._id);
      if (index === undefined) {
        delete rowSlots[id];
        removed.add(id);
      } else rowSlots[id] = prefix + index;
      const duplicate = duplicates.get(item._id);
      const host = hosts.get(id);
      if (duplicate !== undefined && host) {
        const copy = cloneLayers([host])[0]!;
        copies.push(copy);
        rowSlots[copy.id] = prefix + duplicate;
      }
    }
    const blocks = [...design.blocks.filter(block => !removed.has(block.id)), ...copies];
    const exists = (id:string) => !removed.has(id) && (design.order.includes(id) || Boolean(findLayer(blocks,id)));
    const names = Object.fromEntries(Object.entries(design.names).filter(([id])=>exists(id)));
    const hidden = [...design.hidden.filter(exists), ...copies.map(copy=>copy.id)];
    next[DESIGN_PATH] = JSON.stringify({...design, rowSlots, blocks, names, hidden, hiddenFields});
  } else if (hiddenFields.length !== previous.length || hiddenFields.some((key, index) => key !== previous[index])) {
    next[DESIGN_PATH] = JSON.stringify({ ...design, hiddenFields });
  }
  return next;
}

export interface HomeCardStyle {title?:string;image?:string;enabled?:boolean;wording?:string}
export interface HomeCardSelection {key:string;name:string;image:string;value?:string}
export interface Design { rowSlots?:Record<string,string>;slots?:Record<string,string>;cards?:Record<string, HomeCardStyle>;hiddenFields?:string[];version:1;order:string[];blocks:Layer[];names:Record<string,string>;styles:Record<string,Record<string,unknown>>;hidden:string[] }
export interface LayoutFile { format:'sniffspace-layout';version:1;name:string;sections:Layer[];native?:{key:string;design:Design;fields:Record<string,unknown>} }
/**
 * Generates independent layer IDs even on local previews without randomUUID.
 *
 * @returns A builder ID in the existing 18-digit hexadecimal format.
 */
export const freshId = () => 'b_' + Array.from(crypto.getRandomValues(new Uint8Array(9)),
  byte => byte.toString(16).padStart(2, '0')).join('');
/**
 * Copies a layout without claiming the original fields used by older app versions.
 *
 * @param nodes - Layers to duplicate or insert.
 * @returns Independent layers with fresh identifiers at every depth.
 */
export function cloneLayers(nodes: Layer[]): Layer[] {
  return nodes.map(({ from: _from, blocks, ...attributes }) => ({
    ...structuredClone(attributes),
    id: freshId(),
    ...(blocks ? { blocks: cloneLayers(blocks) } : {}),
  }));
}

/**
 * Restores the saved layout and identifies legacy pages with an implicit original body.
 *
 * @param page - Current page and its built-in sections.
 * @param value - Serialised layout supplied by the page manager.
 * @returns The saved layer order, or the initial order for this page.
 */
export function designOf(page: AppPage, value: unknown): Design {
  const singleBody = !page.sections.length && ['not_found', 'sitemap', 'subscription_success'].includes(page.key);
  if (typeof value === 'string' && value) {
    try {
      const saved = JSON.parse(value);
      if (saved?.version === 1 && Array.isArray(saved.order) && Array.isArray(saved.blocks) &&
          saved.names && saved.styles && Array.isArray(saved.hidden)) {
        return singleBody && !saved.order.includes('page_body')
          ? {...saved, order:['page_body', ...saved.order]} : saved;
      }
    } catch {
      // A malformed draft must still leave the original page available.
    }
  }
  const order = singleBody ? ['page_body'] : page.sections.map(section => section.id);
  return {version:1, order, blocks:[], names:{}, styles:{}, hidden:[]};
}
/**
 * Preserves an editor's spelling and formats generated names for the Layers list.
 *
 * @param node - The block or section being named.
 * @returns Its name in the editor.
 */
export function layerName(node:Layer):string {
  const label=String(node.advanced?.label || node.props?.text || node.type.replaceAll('_',' '));
  if (node.type === 'home_feed' && !node.advanced?.label) return String(node.props?.source || 'Live homepage section');
  if (node.type === 'news_list' && !node.advanced?.label) return 'Blog articles';
  if(node.type==='section' && ['Text left, image right','Image left, text right'].includes(label) && node.blocks?.some(child=>child.type==='columns'))return 'Image and text';
  return node.advanced?.label ? label : label.charAt(0).toUpperCase()+label.slice(1);
}
/** Makes a usable block with visible initial content, ready to edit on the canvas. */
export function makeLayer(type:string,holds=false):Layer {
  const starter:Record<string,Record<string,unknown>>={
    home_feed: { source: 'Latest spaces', show_title: true, show_cta: true, show_subtitle: true },
    news_list:{show_title:true,show_cta:true},
    heading:{text:'New heading',level:2},text:{text:'Add your text here.'},rich_text:{html:'<p>Add your paragraph here.</p>'},
    picture:{src:'about-myth.webp',alt:'A dog exploring a Sniffspace'},button:{label:'Learn more',href:'/about-us'},link:{text:'Learn more',href:'/about-us'},
    table:{header:true,rows:[{cells:['Feature','Details']},{cells:['Item','Description']}]},
    list:{items:[{text:'First item'},{text:'Second item'}]},
    grid:{columns:3},columns:{count:2},accordion:{labels:['Question']},tabs:{labels:['First tab']},badge:{text:'New'},quote:{text:'Add your quotation.'}
  };
  const examples: Record<string, string[]> = {
    accordion: ['Add your answer here.'],
    tabs: ['Add the content for this tab.'],
    show_more: ['Add the text to reveal.'],
    carousel: ['First slide', 'Second slide'],
  };
  const blocks: Layer[] = (examples[type] ?? []).map(text => ({ id: freshId(), type: 'text', v: 1, props: { text } }));
  return {id:freshId(),v:1,type,...(starter[type] ? {props:{...starter[type]}} : {}),...(holds ? {blocks} : {})};
}
const sectionFor=(name:string,blocks:Layer[]):Layer=>({...makeLayer('section'),advanced:{label:name},blocks});

const homeFeeds = new Map([
  ['latest_spaces_section/space_cards', 'Latest spaces'],
  ['locations_section/location_cards', 'Locations'],
  ['activity_section/activity_cards', 'Activities'],
  ['stats_section/metric_cards', 'Statistics'],
  ['testimonials_section/testimonial_tabs', 'Testimonials'],
  ['faq_section/faq_tabs', 'FAQs'],
]);

/**
 * Keeps public collections connected to their source and exports static sections as blocks.
 * @param section - The original section and its approved field paths.
 * @param values - Unsaved editor values.
 * @param hiddenFields - Hidden elements in the source design.
 * @returns A portable section of independently addressable blocks.
 */
export function portableSection(section:AppPageSection,values:Values,hiddenFields: string[] = []):Layer {
  const attached = new Map<string,Layer[]>();
  const rawLayout = values[DESIGN_PATH];
  if (typeof rawLayout === 'string' && rawLayout.includes('"rowSlots"')) {
    const layout = designOf({sections:[section]} as AppPage, rawLayout);
    for (const layer of layout.blocks) {
      const path = layout.rowSlots?.[layer.id];
      if (path && layer.blocks) attached.set(path,layer.blocks);
    }
  }
  const tail = cloneLayers(attached.get('sections/' + section.id + '/enabled') ?? []);
  const source = homeFeeds.get(section.id + '/' + section.type);
  if (source) {
    const root = 'sections/' + section.id + '/data/';
    const wording = (key: string) => {
      const value = values[root + key];
      return typeof value === 'string' ? wordsOf(value) : '';
    };
    const shown = (key: string) => !hiddenFields.includes(root + key) && values[root + key] !== '';
    const props = {
      source, title: wording('title'), show_title: shown('title'),
      ...(source === 'Latest spaces' && { cta_label: wording('cta/label'), show_cta: shown('cta') && shown('cta/label') }),
      ...(source === 'Testimonials' && { subtitle: wording('subtitle'), show_subtitle: shown('subtitle') }),
      ...((source === 'Testimonials' || source === 'FAQs') && {
        guest_label: wording('tabs/0/label'), host_label: wording('tabs/1/label'),
      }),
    };
    return sectionFor(section.label, [{ ...makeLayer('home_feed'), props }, ...tail]);
  }
  if (section.id === 'blog_section' || section.type === 'article_cards') {
    const root = 'sections/' + section.id + '/data/';
    const title = values[root + 'title'];
    const cta = values[root + 'cta/label'];
    const props = {
      ...(typeof title === 'string' && title.trim() ? { title: wordsOf(title) } : {}),
      ...(typeof cta === 'string' && cta.trim() ? { cta_label: wordsOf(cta) } : {}),
      show_title: !hiddenFields.includes(root + 'title') && title !== '',
      show_cta: !hiddenFields.includes(root + 'cta') && !hiddenFields.includes(root + 'cta/label') && cta !== '',
    };
    return sectionFor(section.label, [{ ...makeLayer('news_list'), props }, ...tail]);
  }
  const hidden = new Set(hiddenFields);
  const visible = (path: string) => !hidden.has(path);
  const bannerKey = ['web_background_image', 'desktop_background_image', 'background_image', 'mobile_background_image']
    .map(key => section.fields.find(field => field.kind === 'picture' && field.path.endsWith('/' + key)
      && visible(field.path) && values[field.path])?.path).find(Boolean);
  const makeText=(v:unknown,heading=false):Layer[]=>{
    if(typeof v!=='string' || !v.trim())return [];
    return [{id:freshId(),v:1,type:heading?'heading':'rich_text',props:heading?{text:wordsOf(v),level:2}:{html:v}}];
  };
  const image=(src:unknown,alt:unknown):Layer[]=>typeof src==='string'&&src ? [{id:freshId(),type:'picture',v:1,props:{src,alt:typeof alt==='string'&&alt ? wordsOf(alt):section.label}}]:[];
  const hostHeading = section.id.replace(/_section$/, '');
  const headingPath = 'sections/headings_section/data/' + hostHeading;
  const children: Layer[] = visible(headingPath) ? makeText(values[headingPath], true) : [];
  const links = new Map<string, Layer>();
  const paired = new Set<string>();
  for (const field of section.fields) {
    if (field.kind !== 'link' || !visible(field.path)) continue;
    const current = values[field.path];
    const target = !current && field.path.endsWith('/button_url') ? '/create-account' : current;
    if (typeof target !== 'string' || !target.trim()) continue;
    const parent = field.path.substring(0, field.path.lastIndexOf('/') + 1);
    const key = field.path.slice(parent.length);
    const prefix = key.replace(/(?:url|href|route|link)$/, '');
    const related = buttonFields(section, field);
    const labelPath = (related.length > 1 ? related[0]?.path : undefined) ?? [prefix + 'label', prefix + 'text', 'button_label', 'button_text', 'label', 'text']
      .map(name => parent + name).find(path => visible(path) && typeof values[path] === 'string' && values[path]);
    const label = labelPath ? wordsOf(String(values[labelPath])) : field.label || target;
    links.set(field.path, label.length <= 80 ? { ...makeLayer('button'), props: { label, href: target } }
      : { ...makeLayer('link'), props: { text: label, href: target } });
    if (labelPath) paired.add(labelPath);
  }
  for(const f of section.fields) {
    const val=values[f.path];const key=f.path.split('/').pop() || '';
    if (!visible(f.path)) continue;
    if(!isList(f)){
      if(paired.has(f.path))continue;
      const link=links.get(f.path);
      if(link){children.push(link);continue;}
      if (f.kind === 'picture') {
        if (!/(?:^|_)background_image$/.test(key) || f.path === bannerKey) children.push(...image(val, section.heading));
      }
      else if(f.kind==='text'&&!/alt|image_title/.test(key))children.push(...makeText(val,['title','heading','kicker'].includes(key)));
      const after = attached.get(f.path);
      if (after) children.push(...cloneLayers(after));
      continue;
    }
    if(!Array.isArray(val))continue;
    if(f.of==='text'){children.push(...val.flatMap(v=>makeText(v)));continue;}
    const rows:Layer[]= [];
    for(const [i,raw] of val.entries()){
      if(!raw || typeof raw!=='object')continue;
      const row=raw as Record<string,unknown>;
      if(f.of==='block') {
        if(row.type==='heading')children.push(...makeText(row.text,true));
        else if(row.type==='paragraph')children.push(...makeText(row.html));
        else if(Array.isArray(row.items))children.push(...row.items.flatMap(item=>makeText(item?.html)));
        continue;
      }
      const rowPath = f.path + '/' + i;
      if (!visible(rowPath)) continue;
      const pictures: Layer[] = [];
      const video = visible(rowPath + '/youtube_url') && youtubeId(row.youtube_url);
      if (video) pictures.push({ ...makeLayer('video'), props: { source: 'youtube', video_id: video, title: String(row.title || 'Host video').slice(0, 150) } });
      const pictureKeys = new Set((f.keys ?? []).filter(spec => spec.kind === 'picture').map(spec => spec.key));
      if (!pictureKeys.size) pictureKeys.add(row.image ? 'image' : 'picture');
      for (const name of pictureKeys) {
        if (visible(rowPath + '/' + name)) pictures.push(...image(row[name], row[name + '_alt'] ?? row.image_alt ?? row.title));
      }
      const heading = visible(rowPath + '/title') ? row.title : undefined;
      const text = makeText(heading ?? (visible(rowPath + '/name') ? row.name : undefined),true);
      for(const spec of f.keys || []){
        if (!visible(rowPath + '/' + spec.key) || ['title','name'].includes(spec.key) || /(?:^|_)alt$|image_title/.test(spec.key)) continue;
        const value=row[spec.key];
        if (spec.kind === 'link' && spec.key === 'route' && typeof value === 'string' && value && typeof row.label === 'string' && visible(rowPath + '/label')) {
          text.push({...makeLayer('button'),props:{label:row.label,href:value}});
        }
        if (spec.kind === 'text' && !(spec.key === 'label' && row.route)) text.push(...makeText(value));
        if(spec.kind==='paragraphs' && Array.isArray(value))text.push(...value.flatMap(v=>makeText(v)));
      }
      const additions = attached.get(rowPath);
      if (additions) text.push(...cloneLayers(additions));
      const box={...makeLayer('box',true),blocks:text};
      if(key==='rows' && pictures.length)rows.push({...makeLayer('columns',true),props:{count:2,image_position:row.image_position ?? (i%2?'right':'left')},blocks:[...pictures,box]});
      else rows.push({...box,blocks:[...pictures,...text]});
    }
    const columns = section.type === 'video_cards' ? 4 : section.type === 'interest_cards' ? 3 : key === 'cards' ? 2 : 1;
    if (columns > 1 && rows.length) children.push({...makeLayer('grid',true),props:{columns},blocks:rows});
    else children.push(...rows);
  }
  return sectionFor(section.label,[...children,...tail]);
}
/**
 * Captures the visible contents of a layout, including original sections placed inside boxes.
 *
 * @param page - The source page.
 * @param values - Current editable fields.
 * @param design - Layer names, visibility, styles and placements.
 * @param node - The section or nested block to preserve.
 * @param fresh - Give each node a new identity for duplication on the same page.
 * @param sourceId - The original section ID before a portable copy received its new ID.
 * @returns A self-contained copy that has no dependency on the original placement.
 */
export function materialiseLayer(page: AppPage, values: Values, design: Design, node: Layer, fresh = false, sourceId?: string): Layer {
  const { blocks, ...fields } = node;
  const copy: Layer = structuredClone(fields);
  if (fresh) copy.id = freshId();
  const originalId = design.slots?.[node.id];
  const source = originalId && page.sections.find(section => section.id === originalId);
  const visible = source && !design.hidden.includes(source.id) && values[source.switch.path] !== false;
  const origin = sourceId ?? (source && visible ? source.id : undefined);
  const label = design.names[node.id] || (origin && design.names[origin]);
  const inherited = origin ? design.styles[origin] : undefined;
  const style = design.styles[node.id];
  if (label) copy.advanced = { ...copy.advanced, label };
  if (style || inherited) copy.style = structuredClone({ ...inherited, ...copy.style, ...style });
  if (!blocks && !originalId) return copy;
  const contents = source && visible
    ? portableSection(source, values, design.hiddenFields).blocks ?? [] : [];
  copy.blocks = [...contents, ...(blocks ?? []).map(child => materialiseLayer(page, values, design, child, fresh))];
  return copy;
}

export function exportDesign(page:AppPage,values:Values,d:Design,name:string,only?:string):LayoutFile {
  const fields=Object.fromEntries(Object.entries(values).filter(([k])=>k!==DESIGN_PATH).map(([k,v])=>[k,Array.isArray(v)?withoutIds(v):v]));
  const sections:Layer[]=[];
  const placed = new Set(Object.values(d.slots ?? {}));
  for(const id of only ? [only] : d.order){
    if(d.hidden.includes(id) || (!only && placed.has(id)))continue;
    const original=page.sections.find(s=>s.id===id);
    if(original && values[original.switch.path]===false)continue;
    const node=original ? portableSection(original,values,d.hiddenFields):findLayer(d.blocks,id);
    if(!node)continue;
    const layer = materialiseLayer(page, values, d, node, false, original?.id);
    sections.push(layer.type==='section'||layer.type==='saved_section'?layer:sectionFor(layerName(layer),[layer]));
  }
  return {format:'sniffspace-layout',version:1,name,sections,...(!only?{native:{key:page.key,design:d,fields}}:{})};
}
/**
 * Moves an original section into a box while retaining its live data and its original page position.
 *
 * @param design - Current page layout.
 * @param id - Original section ID.
 * @param label - Accessible name of the new box.
 * @param destination - A container ID or an empty string for the original page position.
 * @returns A revised design, or the existing design for an unavailable destination.
 */
export function placeOriginal(design: Design, id: string, label: string, destination: string): Design {
  const slots = { ...design.slots };
  const old = Object.keys(slots).find(key => slots[key] === id);
  if (destination && (!Array.isArray(findLayer(design.blocks, destination)?.blocks) || destination === old)) return design;
  let blocks = design.blocks;
  if (old) {
    delete slots[old];
    blocks = editLayer({ sections: blocks }, old, layer => layer.blocks?.length ? layer : null).sections;
  }
  if (destination) {
    const box: Layer = { ...makeLayer('box', true), advanced: { label: label.slice(0, 90) + ' container' } };
    slots[box.id] = id;
    blocks = editLayer({ sections: blocks }, destination, layer => ({ ...layer, blocks: [...layer.blocks ?? [], box] })).sections;
  }
  return { ...design, blocks, slots };
}

/**
 * Replaces a static original's visible position with independently editable blocks.
 *
 * @param design - Current document, including original positions.
 * @param section - The static source section to convert.
 * @param values - Current editor values including unsaved wording.
 * @returns A design that keeps the original available for restoration.
 */
export function convertOriginal(design: Design, section: AppPageSection, values: Values): Design {
  const copy = portableSection(section, values, design.hiddenFields);
  if (!copy.blocks?.length) return design;
  copy.advanced = { ...copy.advanced, label: design.names[section.id] || section.label };
  if (design.styles[section.id]) copy.style = design.styles[section.id];
  const hidden = [...new Set([...design.hidden, section.id])];
  const slot = Object.keys(design.slots ?? {}).find(key => design.slots?.[key] === section.id);
  if (slot) {
    const slots = { ...design.slots };
    delete slots[slot];
    const blocks = editLayer({ sections: design.blocks }, slot, layer => ({
      ...layer, style: { ...layer.style, ...copy.style }, blocks: [...copy.blocks ?? [], ...layer.blocks ?? []],
    })).sections;
    return { ...design, hidden, slots, blocks };
  }
  const order = [...design.order];
  const index = order.indexOf(section.id);
  order.splice(index < 0 ? order.length : index + 1, 0, copy.id);
  return { ...design, hidden, order, blocks: [...design.blocks, copy] };
}

/** Downloads a portable design without transmitting the draft outside the editor. */
export function downloadLayout(file:LayoutFile) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=(file.name.replace(/[^a-z0-9_-]+/gi,'-') || 'Sniffspace-template')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
