import type { AppPage, AppPageSection } from './api';
import { isList, type Value, type Values } from './pageParts';
import { wordsOf, withoutIds } from './listOps';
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
  if (!Array.isArray(original) || !Array.isArray(value) || typeof raw !== 'string' || !raw.includes('"hiddenFields"')) return next;
  const sameOrder = original.length === value.length && original.every((row, index) => {
    const following = value[index];
    return typeof row === 'string' || (following && typeof following !== 'string' && row._id === following._id);
  });
  if (sameOrder) return next;
  let design: Design;
  try { design = JSON.parse(raw); } catch { return next; }
  const previous = design?.hiddenFields;
  if (!Array.isArray(previous)) return next;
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
  if (hiddenFields.length !== previous.length || hiddenFields.some((key, index) => key !== previous[index])) {
    next[DESIGN_PATH] = JSON.stringify({ ...design, hiddenFields });
  }
  return next;
}

export interface HomeCardStyle {title?:string;image?:string;enabled?:boolean;wording?:string}
export interface HomeCardSelection {key:string;name:string;image:string;value?:string}
export interface Design { slots?:Record<string,string>;cards?:Record<string, HomeCardStyle>;hiddenFields?:string[];version:1;order:string[];blocks:Layer[];names:Record<string,string>;styles:Record<string,Record<string,unknown>>;hidden:string[] }
export interface LayoutFile { format:'sniffspace-layout';version:1;name:string;sections:Layer[];native?:{key:string;design:Design;fields:Record<string,unknown>} }
export const freshId = () => 'b_'+crypto.randomUUID().replaceAll('-','').slice(0,18);
export const cloneLayers = (nodes:Layer[]):Layer[] => nodes.map(node=>({...structuredClone(node),id:freshId(),...(node.blocks ? {blocks:cloneLayers(node.blocks)} : {})}));

/** Reads the active design or derives an ordered layer for every existing section. */
export function designOf(page:AppPage,value:unknown):Design {
  if(typeof value==='string' && value)try{const d=JSON.parse(value);if(d?.version===1 && Array.isArray(d.order) && Array.isArray(d.blocks) && d.names && d.styles && Array.isArray(d.hidden))return d;}catch{/* The original page stays available. */}
  return {version:1,order:page.sections.map(s=>s.id),blocks:[],names:{},styles:{},hidden:[]};
}
export function layerName(node:Layer):string {const label=String(node.advanced?.label || node.props?.text || node.type.replaceAll('_',' '));
  if(node.type==='section' && ['Text left, image right','Image left, text right'].includes(label) && node.blocks?.some(child=>child.type==='columns'))return 'Image and text';
  return label.charAt(0).toUpperCase()+label.slice(1);}
/** Makes a usable block with visible initial content, ready to edit on the canvas. */
export function makeLayer(type:string,holds=false):Layer {
  const starter:Record<string,Record<string,unknown>>={
    heading:{text:'New heading',level:2},text:{text:'Add your text here.'},rich_text:{html:'<p>Add your paragraph here.</p>'},
    picture:{src:'about-myth.webp',alt:'A dog exploring a Sniffspace'},button:{label:'Learn more',href:'/about-us'},link:{text:'Learn more',href:'/about-us'},
    table:{header:true,rows:[{cells:['Feature','Details']},{cells:['Item','Description']}]},
    grid:{columns:3},columns:{count:2},accordion:{labels:['Question']},tabs:{labels:['First tab']},badge:{text:'New'},quote:{text:'Add your quotation.'}
  };
  return {id:freshId(),v:1,type,...(starter[type] ? {props:{...starter[type]}} : {}),...(holds ? {blocks:[]} : {})};
}
const sectionFor=(name:string,blocks:Layer[]):Layer=>({...makeLayer('section'),advanced:{label:name},blocks});

/** Converts an original page section into a portable layout using visitor assets and editable content. */
export function portableSection(section:AppPageSection,values:Values):Layer {
  const makeText=(v:unknown,heading=false):Layer[]=>{
    if(typeof v!=='string' || !v.trim())return [];
    return [{id:freshId(),v:1,type:heading?'heading':'rich_text',props:heading?{text:wordsOf(v),level:2}:{html:v}}];
  };
  const image=(src:unknown,alt:unknown):Layer[]=>typeof src==='string'&&src ? [{id:freshId(),type:'picture',v:1,props:{src,alt:typeof alt==='string'&&alt ? wordsOf(alt):section.label}}]:[];
  const children:Layer[]=[];
  const links = new Map<string, Layer>();
  const paired = new Set<string>();
  for (const field of section.fields) {
    if (field.kind !== 'link') continue;
    const target = values[field.path];
    if (typeof target !== 'string' || !target.trim()) continue;
    const parent = field.path.substring(0, field.path.lastIndexOf('/') + 1);
    const key = field.path.slice(parent.length);
    const prefix = key.replace(/(?:url|href|route|link)$/, '');
    const labelPath = [prefix + 'label', prefix + 'text', 'button_label', 'button_text', 'label', 'text']
      .map(name => parent + name).find(path => typeof values[path] === 'string' && values[path]);
    const label = labelPath ? wordsOf(String(values[labelPath])) : field.label || target;
    links.set(field.path, label.length <= 80 ? { ...makeLayer('button'), props: { label, href: target } }
      : { ...makeLayer('link'), props: { text: label, href: target } });
    if (labelPath) paired.add(labelPath);
  }
  for(const f of section.fields) {
    const val=values[f.path];const key=f.path.split('/').pop() || '';
    if(!isList(f)){
      if(paired.has(f.path))continue;
      const link=links.get(f.path);
      if(link){children.push(link);continue;}
      if(f.kind==='picture') {if(!/mobile|tablet|web_background/.test(key))children.push(...image(val,section.heading));}
      else if(f.kind==='text'&&!/alt|image_title/.test(key))children.push(...makeText(val,['title','heading','kicker'].includes(key)));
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
      const pictures=image(row.image ?? row.picture,row.image_alt ?? row.title);
      const text=makeText(row.title ?? row.name,true);
      for(const spec of f.keys || []){
        if(['title','name'].includes(spec.key) || /alt|image_title/.test(spec.key))continue;
        const value=row[spec.key];
        if(spec.kind==='text')text.push(...makeText(value));
        if(spec.kind==='paragraphs' && Array.isArray(value))text.push(...value.flatMap(v=>makeText(v)));
      }
      const box={...makeLayer('box',true),blocks:text};
      if(key==='rows' && pictures.length)rows.push({...makeLayer('columns',true),props:{count:2,image_position:row.image_position ?? (i%2?'right':'left')},blocks:[...pictures,box]});
      else rows.push({...box,blocks:[...pictures,...text]});
    }
    if(key==='cards' && rows.length)children.push({...makeLayer('grid',true),props:{columns:2},blocks:rows});else children.push(...rows);
  }
  return sectionFor(section.label,children);
}
export function exportDesign(page:AppPage,values:Values,d:Design,name:string,only?:string):LayoutFile {
  const fields=Object.fromEntries(Object.entries(values).filter(([k])=>k!==DESIGN_PATH).map(([k,v])=>[k,Array.isArray(v)?withoutIds(v):v]));
  const sections:Layer[]=[];
  const placed = new Set(Object.values(d.slots ?? {}));
  const materialise = (node: Layer): Layer => {
    const copy = structuredClone(node);
    if (!node.blocks) return copy;
    const originalId = d.slots?.[node.id];
    const source = page.sections.find(section => section.id === originalId);
    const contents = source && !d.hidden.includes(source.id) && values[source.switch.path] !== false ? portableSection(source, values).blocks ?? [] : [];
    copy.blocks = [...contents, ...node.blocks.map(materialise)];
    return copy;
  };
  for(const id of only ? [only] : d.order){
    if(d.hidden.includes(id) || (!only && placed.has(id)))continue;
    const original=page.sections.find(s=>s.id===id);
    if(original && values[original.switch.path]===false)continue;
    const node=original ? portableSection(original,values):findLayer(d.blocks,id);
    if(!node)continue;
    const layer=materialise(node);
    if(d.names[id])layer.advanced={...layer.advanced,label:d.names[id]};
    if(d.styles[id])layer.style={...layer.style,...d.styles[id]};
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
  const copy = portableSection(section, values);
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
