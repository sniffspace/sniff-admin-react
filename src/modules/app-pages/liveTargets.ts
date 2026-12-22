import type { AppPage } from './api';
import { isList, type Values, type Value } from './pageParts';
import { wordsOf, type LocalList } from './listOps';
import { cleanHtml } from './richHtml';
import { paragraphTarget } from './fieldCopy';

export type LiveTarget = {
  movable?: boolean;
  path: string; text: string; max: number; editable: boolean; field: string;
  index?: number; entryId?: string; duplicateLabel?: string; insertInRow?: boolean; key?: string; paragraph?: number; html?: string; kind?: 'picture' | 'row' | 'section' | 'video';
};

/** Maps each selectable visitor element to a field, including repeated cards and nested paragraphs. */
export function liveTargets(page: AppPage, values: Values): LiveTarget[] {
  const targets: LiveTarget[] = [];
  for (const field of [...(page.page_fields ?? []), ...page.sections.flatMap(section => section.locked ? [] : section.fields)]) {
    if (field.locked || field.path.startsWith('page/managed_content/text/seo_')) continue;
    const items = values[field.path];
    const add = (value: unknown, max = 20000, rich = false, index?: number, key?: string, paragraph?: number, kind?: LiveTarget['kind']) => {
      if (typeof value !== 'string') return;
      const item = index !== undefined && Array.isArray(items) ? items[index] : undefined;
      const entryId = item && typeof item === 'object' ? item._id : undefined;
      const path = [field.path,index,key,paragraph].filter(part => part !== undefined).join('/');
      const canCopy = entryId && isList(field) && !field.fixed && Array.isArray(items)
        && (field.max == null || items.length < field.max);
      const paragraphItem = isList(field) && Array.isArray(items) && (paragraph !== undefined || field.of === 'text')
        ? paragraphTarget(field, items, path) : undefined;
      const duplicateLabel = paragraphItem ? (!paragraphItem.full ? 'Duplicate paragraph' : undefined)
        : canCopy && isList(field) ? 'Duplicate ' + (field.entry || 'item').toLowerCase() : undefined;
      const insertInRow = entryId && isList(field) && field.of === 'object' && !field.fixed && !field.path.endsWith('/ctas');
      const movable = entryId && isList(field) && !field.fixed && Array.isArray(items) && items.length > 1;
      targets.push({ ...(movable && {movable:true}), ...(insertInRow ? { insertInRow:true } : {}), ...(duplicateLabel ? { duplicateLabel } : {}), path, text: rich ? wordsOf(value) : value, max, editable: !rich && !kind, field:field.path,
        index,entryId,key,paragraph,kind,...(rich ? {html:cleanHtml(value)} : {})});
    };
    const value = items;
    if (!isList(field)) {
      if (field.kind === 'text') add(value, field.max, field.format === 'html');
      if (field.kind === 'picture') add(value, undefined, false, undefined, undefined, undefined, 'picture');
      continue;
    }
    if (!Array.isArray(value)) continue;
    value.forEach((row, index) => {
      if (typeof row === 'string') { add(row, undefined, field.format === 'html', index); return; }
      if (field.of === 'block') {
        if ('type' in row && row.type === 'heading') add(row.text, 300, false, index, 'text');
        if ('type' in row && row.type === 'paragraph') add(row.html, undefined, true, index, 'html');
      } else {
        for (const spec of field.keys ?? []) {
          if (spec.locked) continue;
          const item = (row as Record<string, unknown>)[spec.key];
          if (spec.kind === 'link' && spec.key === 'youtube_url') add(item, spec.max, false, index, spec.key, undefined, 'video');
          if (spec.kind === 'text') add(item, spec.max, spec.format === 'html', index, spec.key);
          if (spec.kind === 'picture') add(item ?? '', undefined, false, index, spec.key, undefined, 'picture');
          if (spec.kind === 'paragraphs' && Array.isArray(item)) item.forEach((part, n) => add(part, undefined, true, index, spec.key, n));
        }
      }
      add('', undefined, false, index, undefined, undefined, 'row');
    });
  }
  for (const section of page.sections) {
    if (!section.locked && section.switch) targets.push({path:section.switch.path,field:section.switch.path,text:'',max:0,editable:false,kind:'section'});
  }
  return targets;
}

/** Replaces one value and retains the identities and content of the surrounding rows. */
export function replaceTarget(values: Values, target: LiveTarget, text: string): Value | undefined {
  if (target.index === undefined) return text;
  const list = values[target.field];
  if (!Array.isArray(list) || target.index >= list.length) return;
  const row = list[target.index];
  if (target.entryId && (!row || typeof row === 'string' || target.entryId !== row._id)) return;
  return list.map((item, index) => {
    if (index !== target.index) return item;
    if (typeof item === 'string') return text;
    if (!target.key) return item;
    if (target.paragraph === undefined) return { ...item, [target.key]: text };
    const parts = (item as Record<string, unknown>)[target.key];
    if (!Array.isArray(parts)) return item;
    return { ...item, [target.key]: parts.map((part,n) => n === target.paragraph ? text : part) };
  }) as LocalList;
}

/** Accepts plain text or sanitised HTML only for the kind of field selected on the page. */
export function liveChange(values: Values, target: LiveTarget, value: string, format: 'text' | 'html' = 'text'): Value | undefined {
  if (target.kind || (format === 'html' ? target.html === undefined : !target.editable)) return;
  const text = format === 'html' ? cleanHtml(value) : value;
  if (text.length > target.max) return;
  return replaceTarget(values,target,text);
}
