import type { LayoutFile } from '../app-pages/nativeDesign';
import type { AppPage, AppPageListField } from '../app-pages/api';
import type { BlockField, Catalogue } from './api';
import { linkAddress, validAddress } from './linkAddress';

const record = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string';
const words = (v: unknown): v is string[] => Array.isArray(v) && v.every(text);
const reserved = new Set(['__proto__', 'prototype', 'constructor']);
const id = (v: unknown): v is string => text(v) && /^[A-Za-z0-9_-]{1,64}$/.test(v) && !reserved.has(v);
const plain = (v: unknown) => text(v) && !/[<>]/.test(v);
const address = (v: string) => validAddress(v) && linkAddress(v) === v;
const picture = (v: string) => !v || (/^https:\/\//i.test(v) ? address(v) :
  /^(?:[A-Za-z0-9][A-Za-z0-9 ._-]*\/)*[A-Za-z0-9][A-Za-z0-9 ._-]*\.(?:webp|png|jpe?g|gif|avif)$/i.test(v) && !v.includes('..'));
const style = (v: unknown) => record(v) && Object.values(v).every(token => text(token)
  || (record(token) && Object.entries(token).every(([k, item]) => ['desktop','phone','tablet'].includes(k) && text(item))));

/**
 * Checks supplied properties against the current block catalogue. Incomplete drafts may omit fields.
 *
 * @param props - Field values read from JSON.
 * @param specs - Descriptors for a layer or one entry of a repeated field.
 * @returns Whether the editor can safely open these values.
 */
function validProps(props: unknown, specs: Record<string, BlockField>): boolean {
  return record(props) && Object.entries(props).every(([key, value]) => {
    const spec = Object.hasOwn(specs, key) && specs[key];
    if (!spec) return false;
    if (value === null || value === '') return true;
    const { kind, max = Infinity, min = -Infinity } = spec;
    if (kind === 'int') return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
    if (kind === 'bool') return typeof value === 'boolean';
    if (kind === 'strings') return words(value) && value.length <= (spec.maxCount ?? Infinity) && value.every(v => plain(v) && v.length <= max);
    if (kind === 'items') return Array.isArray(value) && value.length <= max && value.every(v => validProps(v, spec.fields ?? {}));
    if (!text(value) || value.length > max) return false;
    if (kind === 'link') return address(value);
    if (kind === 'picture') return value.length <= 500 && picture(value);
    if (kind === 'video' || kind === 'embed') return /^https:\/\//i.test(value) && address(value);
    if (kind === 'choice') return Boolean(spec.values?.includes(value));
    return kind === 'rich' || plain(value);
  });
}

/**
 * Checks the entire tree before cloning it, including the outer section and server size limits.
 *
 * @param nodes - Untrusted top-level sections.
 * @param catalogue - Block types and versions available in this editor.
 * @returns The layer types by unique ID for checking section placement.
 */
function inspectTree(nodes: unknown, catalogue: Catalogue) {
  const types = new Map<string, string>();
  if (!Array.isArray(nodes) || nodes.length > 500) throw new Error('Choose a layout with up to 500 sections.');
  let count = 0;
  const visit = (node: unknown, depth: number) => {
    if (depth > 12 || count++ > 2000) throw new Error('This section has too many blocks or levels.');
    if (!record(node) || !id(node.id) || types.has(node.id) || !text(node.type) || !Object.hasOwn(catalogue, node.type))
      throw new Error('This template contains an unsupported or repeated block.');
    const spec = catalogue[node.type]!;
    if (typeof node.v !== 'number' || !spec.versions.includes(node.v)) throw new Error('This block version is unavailable in this editor.');
    if ((depth === 0) !== (node.type === 'section' || Boolean(spec.top)))
      throw new Error('Place blocks inside a section and keep sections at the top level.');
    types.set(node.id, node.type);
    if ((node.props !== undefined && !validProps(node.props, spec.fields)) ||
        (node.style !== undefined && !style(node.style)) || (node.from !== undefined && !id(node.from)))
      throw new Error('Check the fields and links in the ' + spec.label + ' block.');
    if (node.advanced !== undefined && (!record(node.advanced) || !Object.entries(node.advanced).every(([k, v]) =>
      k === 'hide_on' ? words(v) : plain(v)))) throw new Error('Check the advanced settings for this block.');
    if (node.blocks !== undefined) {
      if (!spec.holds || !Array.isArray(node.blocks)) throw new Error('Check which blocks can hold other blocks.');
      for (const child of node.blocks) visit(child, depth + 1);
    }
  };
  for (const node of nodes) { count = 0; visit(node, 0); }
  return types;
}

/**
 * Keeps text, legal lists and repeated cards in the shape used by the original page.
 *
 * @param field - List descriptor of the current page.
 * @param value - List read from the layout.
 * @returns Whether the entries can be opened by the list editor.
 */
function validList(field: AppPageListField, value: unknown) {
  if (field.of === 'text') return words(value);
  return Array.isArray(value) && value.every(row => {
    if (!record(row)) return false;
    if (field.of === 'block') {
      if (row.type === 'heading') return text(row.text);
      if (row.type === 'paragraph') return text(row.html);
      return (row.type === 'bullets' || row.type === 'ordered_list') && Array.isArray(row.items) &&
        row.items.every(item => record(item) && text(item.html) && words(item.children));
    }
    return (field.keys ?? []).every(spec => {
      const v = row[spec.key];
      if (v == null || v === '') return true;
      if (spec.kind === 'paragraphs') return words(v);
      if (spec.kind === 'number') return typeof v === 'number' || text(v);
      return text(v) && (spec.kind !== 'link' || address(v)) && (spec.kind !== 'picture' || picture(v));
    });
  });
}

/**
 * Validates a same-page restore separately from its portable copy.
 *
 * @param native - Original layout and fields.
 * @param catalogue - Supported blocks.
 * @param page - Current page schema if available.
 * @returns Whether all editable references and inputs can be restored together.
 */
function validOriginal(native: Record<string, unknown>, catalogue: Catalogue, page?: AppPage) {
  const { design: d, fields } = native;
  if (!record(fields) || !record(d) || d.version !== 1 || !words(d.order) || !words(d.hidden)
    || !record(d.names) || !record(d.styles) || new Set(d.order).size !== d.order.length) return false;
  const types = inspectTree(d.blocks, catalogue);
  const originals = new Set(page?.sections.map(s => s.id) ?? []);
  if (!originals.size) originals.add('page_body');
  const original = (key: string) => id(key) && (!page || originals.has(key));
  const known = (key: string) => original(key) || types.has(key);
  if (page && [...types.keys()].some(key => originals.has(key))) return false;
  if (!d.order.every(key => original(key) || types.get(key) === 'section' || types.get(key) === 'saved_section') ||
      !d.hidden.every(known) || !Object.entries(d.names).every(([key, name]) =>
        known(key) && text(name) && name.trim() && name.length <= 100 && plain(name)) ||
      !Object.entries(d.styles).every(([key, item]) => original(key) && style(item))) return false;
  if (d.hiddenFields !== undefined && !words(d.hiddenFields)) return false;
  for (const group of ['slots', 'rowSlots']) {
    const map = d[group];
    if (map === undefined) continue;
    if (!record(map) || new Set(Object.values(map)).size !== Object.keys(map).length) return false;
    for (const [key, v] of Object.entries(map)) {
      if (!text(v) || (group === 'slots' ? types.get(key) !== 'box' || !original(v)
        : types.get(key) !== 'section' || d.order.includes(key) || !/^sections\/[\w-]+\/data\/[\w/-]+\/\d+$/.test(v))) return false;
    }
  }
  if (d.cards !== undefined && (!record(d.cards) || !Object.values(d.cards).every(card => record(card)
    && Object.entries(card).every(([key, v]) => key === 'enabled' ? typeof v === 'boolean'
      : text(v) && (key === 'image' ? picture(v) : plain(v) && v.length <= 255))))) return false;
  if (!page) return true;
  for (const section of page.sections) {
    const flag = fields[section.switch.path];
    if (flag !== undefined && typeof flag !== 'boolean') return false;
  }
  return [...(page.page_fields ?? []), ...page.sections.flatMap(s => s.fields)].every(field => {
    const v = fields[field.path];
    if (v === undefined || field.locked) return true;
    if (field.kind === 'list') return validList(field, v);
    return text(v) && (field.kind !== 'link' || address(v)) && (field.kind !== 'picture' || picture(v));
  });
}

/**
 * Reads a portable layout without making any changes to the current draft.
 *
 * @param raw - File contents, already size checked.
 * @param catalogue - Supported blocks and editable properties.
 * @param key - Original page key when restoration is available.
 * @param page - Current schema for checking original fields.
 * @returns The checked file for preview or a confirmed replacement.
 */
export function parseLayout(raw: string, catalogue: Catalogue, key?: string, page?: AppPage): LayoutFile {
  let file: unknown;
  try {
    file = JSON.parse(raw, (name, value: unknown) => {
      if (reserved.has(name)) throw new Error();
      return value;
    });
  } catch { throw new Error('Choose a valid Sniffspace layout JSON file.'); }
  if (!record(file) || file.format !== 'sniffspace-layout' || file.version !== 1 || !Array.isArray(file.sections)
    || (file.name !== undefined && !text(file.name))) throw new Error('Choose a Sniffspace layout JSON file.');
  const same = key && record(file.native) && file.native.key === key;
  if (!same && !file.sections.length) throw new Error('This file has no sections to insert.');
  inspectTree(file.sections, catalogue);
  if (same && record(file.native) && !validOriginal(file.native, catalogue, page))
    throw new Error('This layout does not match the page. Check its layers, placement and fields.');
  return { ...file, name: file.name || 'Imported template' } as LayoutFile;
}
