import type { AppPage } from './api';
import { isList, selectionOfPath, type Selection, type Values } from './pageParts';
import { liveTargets } from './liveTargets';
import type { ContentChoice } from '../builder/blockChoices';
import type { Design } from './nativeDesign';

/**
 * Addresses a native field using the same path as a click in the visitor frame.
 *
 * @param page - The open editor record.
 * @param values - The current draft including local row identities.
 * @param design - Visible sections and custom names.
 * @param open - Opens the field in the existing editor.
 * @returns Search choices for editable content, including fields missing from the preview.
 */
export function originalChoices(page: AppPage, values: Values, design: Design, open: (choice: Selection) => void): ContentChoice[] {
  const labels = new Map(page.sections.map(section => [section.id, design.names[section.id] || section.label]));
  const fields = new Map([...(page.page_fields ?? []), ...page.sections.flatMap(section => section.fields)]
    .map(field => [field.path, field]));
  return liveTargets(page, values).flatMap(target => {
    if (target.kind === 'row') return [];
    const field = fields.get(target.field);
    const section = target.field.startsWith('sections/') ? target.field.split('/')[1] : undefined;
    if (section && design.hidden.includes(section)) return [];
    const group = section ? labels.get(section) : 'Page settings';
    const property = field && isList(field) ? field.keys?.find(item => item.key === target.key)?.label : undefined;
    const position = target.index === undefined ? '' : String(target.index + 1);
    const context = [group, field?.label, position, property].filter(Boolean).join(' · ');
    const picture = target.kind === 'picture';
    const value = picture ? target.text.split(/[?#]/)[0]?.split('/').pop() : target.text;
    return [{
      key: target.path, context, picture,
      value: value || (picture ? 'Add a picture' : target.kind === 'section' ? 'Section settings' : 'Add text'),
      open: () => {
        const part = selectionOfPath(page, values, target.path);
        if (part) open(part.kind === 'entry' && target.key ? { ...part, property: target.key } : part);
      },
    }];
  });
}
