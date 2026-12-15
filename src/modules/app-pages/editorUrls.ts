import type { AppPageField, AppPageSection } from './api';

/**
 * Extracts a public video ID for the preview, without loading third-party content.
 *
 * @param input - Address supplied by the editor.
 * @returns A YouTube video ID or an empty string.
 */
export function youtubeId(input: unknown): string {
  if (typeof input !== 'string') return '';
  const address = input.trim();
  if (address.length > 500 || !/^https:\/\//i.test(address) || /[\s\\<>"']/.test(address)) return '';
  try {
    const url = new URL(address);
    if (url.port || url.username || url.password) return '';
    const host = url.hostname.replace(/^(www|m)\./, '');
    const path = url.pathname.replace(/\/$/, '');
    if (host === 'youtu.be') return /^\/([\w-]{11})$/.exec(path)?.[1] ?? '';
    if (host === 'youtube-nocookie.com') return /^\/embed\/([\w-]{11})$/.exec(path)?.[1] ?? '';
    if (host !== 'youtube.com') return '';
    if (path !== '/watch') return /^\/(?:embed|shorts|live)\/([\w-]{11})$/.exec(path)?.[1] ?? '';
    const ids = url.searchParams.getAll('v');
    return ids.length === 1 && /^[\w-]{11}$/.test(ids[0] ?? '') ? ids[0]! : '';
  } catch {
    return '';
  }
}

/**
 * Checks a button destination before the draft is submitted.
 *
 * @param input - User-entered address.
 * @returns A validation message or an empty string.
 */
export function destinationProblem(input: string): string {
  const value = input.trim();
  const error = 'Use a page starting with /, an https:// link, #section, mailto: or tel:.';
  if (!value) return '';
  if (value.length > 500 || /[\s\\<>"'\x60]/.test(value)) return error;
  if (/^(?:\/(?!\/)|#[a-z][\w-]{0,63}$|tel:\+?[\d()-]{3,20}$|mailto:[^@:/?#]+@[^@:/?#]+\.[^@:/?#]+$)/i.test(value)) return '';
  try {
    const url = new URL(value);
    if (/^https:\/\/[^/]/i.test(value) && url.hostname && !url.username && !url.password) return '';
  } catch {
    return error;
  }
  return error;
}

/**
 * Groups each link with its own wording even when a section has multiple buttons.
 *
 * @param section - Current section and its available editor fields.
 * @param field - Selected button label or address.
 * @returns The paired fields in display order, or the selected field alone.
 */
export function buttonFields(section: AppPageSection, field: AppPageField): AppPageField[] {
  const base = 'sections/' + section.id + '/data/';
  const fields = section.fields.filter((item): item is AppPageField => item.kind !== 'list');
  const pairs = [
    ['primary_cta', 'button_url'], ['cta', 'button_url'], ['cta_label', 'button_url'],
    ['cta/label', 'button_url'], ['read_more_label', 'route'], ['link_label', 'link_url'],
  ];
  for (const item of fields) {
    if (item.path.endsWith('/cta/route')) {
      const parent = item.path.slice(base.length, -5);
      pairs.push([parent + 'label', parent + 'route']);
    }
  }
  for (const [label, url] of pairs) {
    if (field.path !== base + label && field.path !== base + url) continue;
    const words = fields.find(item => item.path === base + label && item.kind === 'text');
    const destination = fields.find(item => item.path === base + url && item.kind === 'link');
    if (words && destination) return [words, destination];
  }
  return [field];
}
