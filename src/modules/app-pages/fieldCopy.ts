import type { AppPageField, AppPageListField, AppPageSection } from './api';
import type { Values } from './pageParts';
import { buttonFields } from './editorUrls';
import { wordsOf, type LocalList } from './listOps';
import { makeLayer } from './nativeDesign';
import type { Layer } from '../builder/layers';

/**
 * Resolves the actual list containing a paragraph, including the body of a single card.
 *
 * @param field - List definition with per-list and per-body limits.
 * @param items - Current draft rows.
 * @param path - Full paragraph path from the canvas.
 * @returns A scoped copy operation or nothing for a stale or non-paragraph target.
 */
export function paragraphTarget(field: AppPageListField, items: LocalList, path: string) {
  if (field.locked || !path.startsWith(field.path + '/')) return;
  const parts = path.slice(field.path.length + 1).split('/');
  const [row, key, part] = parts;
  if (!row || !/^(0|[1-9]\d*)$/.test(row)) return;
  const index = Number(row);
  const item = items[index];
  if (typeof item === 'string' && parts.length === 1 && field.of === 'text') {
    return {
      full: field.fixed || (field.max != null && items.length >= field.max),
      copy: () => [...items.slice(0, index + 1), item, ...items.slice(index + 1)] as string[],
    };
  }
  if (parts.length !== 3 || !item || typeof item === 'string' || !key || !part || !/^(0|[1-9]\d*)$/.test(part)) return;
  const spec = field.keys?.find(property => property.key === key && property.kind === 'paragraphs' && !property.locked);
  const body = (item as Record<string, unknown>)[key];
  const at = Number(part);
  if (!spec || !Array.isArray(body) || typeof body[at] !== 'string') return;
  return {
    full: spec.max != null && body.length >= spec.max,
    copy: () => items.map((value, i) => i === index
      ? { ...item, [key]: [...body.slice(0, at + 1), body[at], ...body.slice(at + 1)] }
      : value) as LocalList,
  };
}

/**
 * Copies one built-in component into an editable block, keeping paired button text and URL together.
 *
 * @param section - Original host.
 * @param field - Chosen field.
 * @param values - Current draft.
 * @returns A standalone block for content that can be shown independently.
 */
export function fieldBlock(section: AppPageSection, field: AppPageField, values: Values): Layer | undefined {
  const value = values[field.path];
  if (section.locked || field.locked || typeof value !== 'string' || !value.trim()) return;
  const pair = buttonFields(section, field);
  if (pair.some(item => item.locked)) return;
  const address = pair.find(item => item.kind === 'link');
  if (address) {
    const href = values[address.path];
    const text = pair.find(item => item.kind === 'text');
    const label = text ? wordsOf(String(values[text.path] ?? '')) : field.label;
    if (typeof href !== 'string' || !href || !label || label.length > 300) return;
    return label.length <= 80 ? { ...makeLayer('button'), props: { label, href } }
      : { ...makeLayer('link'), props: { text: label, href } };
  }
  if (field.kind === 'picture') return { ...makeLayer('picture'), props: { src: value, alt: section.label } };
  if (/(?:^|[/_])(alt|image_title)$/.test(field.path)) return;
  if (/\/(title|heading|kicker)$/.test(field.path) && wordsOf(value).length <= 300) {
    return { ...makeLayer('heading'), props: { text: wordsOf(value), level: 2 } };
  }
  if (field.format === 'html') return { ...makeLayer('rich_text'), props: { html: value } };
  if (value.length <= 5000) return { ...makeLayer('text'), props: { text: value } };
}
