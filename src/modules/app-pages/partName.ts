import type { AppPage } from './api';
import { buttonFields } from './editorUrls';
import { wordsOf } from './listOps';
import type { LocalBlock, LocalEntry } from './listOps';
import { entryName, isList } from './pageParts';
import type { Selection, Values } from './pageParts';

/**
 * Names a part of the page and says where it is, for the heading of its form.
 *
 * @param page - The page being edited.
 * @param values - Its values now, so an entry of a list is named by its own words.
 * @param selection - The part chosen.
 * @returns The part's name and the place it belongs to.
 */
export function partName(page: AppPage, values: Values, selection: Selection): { title: string; where: string } {
  const whole = { title: 'Page settings', where: page.name };
  if (selection.kind === 'page') return whole;
  if (selection.kind === 'field' && !selection.section) return { ...whole, title: page.page_fields?.find((item) => item.path === selection.path)?.label ?? whole.title };
  const section = page.sections.find((item) => item.id === selection.section);
  if (!section) return whole;
  const field = selection.kind === 'section' ? undefined : section.fields.find((item) => item.path === selection.path);
  if (!field) return { title: section.label, where: 'Section' };
  if (!isList(field)) return { title: buttonFields(section, field).length > 1 ? 'Button and link' : field.label, where: section.label };
  if (field.of === 'text') return { title: field.label, where: section.label };
  const entries = Array.isArray(values[field.path]) ? (values[field.path] as (LocalEntry | LocalBlock)[]) : [];
  const index = selection.kind === 'entry' ? entries.findIndex((entry) => entry._id === selection.id) : -1;
  const entry = entries[index];
  if (!entry) return { title: section.label, where: 'Section' };
  return { title: entryName(field, entry, index, wordsOf), where: `${section.label} · ${field.label}, ${index + 1} of ${entries.length}` };
}
