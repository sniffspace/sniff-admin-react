import { useQuery } from '@tanstack/react-query';
import { http } from '@/lib/http';
import type { AppPage } from './api';

export interface BrochureFields {
  title: string;
  download_url: string;
  image: string;
  file_size: string;
}
export interface Brochure extends BrochureFields {
  id: number;
  revision: string;
}
export type BrochureList = { rows: Brochure[]; archived?: Brochure[] };
type Result = { id: number } & (BrochureList | { refresh_required: true });
export type BrochureProblems = Partial<Record<keyof BrochureFields, string>>;
export const brochureKey = ['published-brochures'] as const;
const endpoint = '/pages/brochure/items';

/**
 * Loads live brochures separately so a catalogue refresh cannot replace the page draft.
 * @param enabled - Whether the editor can manage the Brochure page.
 * @returns Current rows and the controls to retry a failed read.
 */
export function useBrochures(enabled: boolean) {
  return useQuery({
    queryKey: brochureKey, enabled, retry: false, refetchOnWindowFocus: false,
    queryFn: ({ signal }) => http.get<BrochureList>(endpoint, { signal }),
  });
}

/**
 * Saves the reviewed item against the revision that was opened.
 * @param fields - The reviewed text and file addresses.
 * @param original - The existing row for an edit, absent when adding.
 * @param file - Optional local PDF, sent only on publication.
 * @param progress - Reports the transfer before storage and database confirmation.
 * @returns The updated catalogue or a request to reload after a successful write.
 */
export function publishBrochure(fields: BrochureFields, original?: Brochure, file?: File, progress?: (value: number | null) => void) {
  if (file) {
    const body = new FormData();
    body.append('title', fields.title);
    body.append('image', fields.image);
    body.append('file', file);
    const options = { quiet: true, onUploadProgress: progress, timeoutMs: 120_000 };
    if (!original) return http.post<Result>(endpoint, body, options);
    body.append('revision', original.revision);
    return http.put<Result>(endpoint + '/' + original.id, body, options);
  }
  return original
    ? http.put<Result>(endpoint + '/' + original.id, { ...fields, revision: original.revision }, { quiet: true })
    : http.post<Result>(endpoint, fields, { quiet: true });
}

/**
 * Changes the catalogue without deleting a historical document or resetting downloads.
 * @param item - Previously reviewed catalogue record.
 * @param archived - Whether to hide it from the public list.
 * @returns The refreshed catalogue or confirmation that a reload is required.
 */
export function changeVisibility(item: Brochure, archived: boolean) {
  return http.put<Result>(endpoint + '/' + item.id + '/visibility', { archived, revision: item.revision }, { quiet: true });
}

/**
 * Checks basic file details locally. The API verifies the submitted document itself.
 * @param file - The selected PDF.
 * @returns A validation message or an empty string.
 */
export function brochureFileProblem(file: File) {
  if (!file.size || file.size > 10 * 1024 * 1024) return 'Choose a non-empty PDF of up to 10 MB.';
  if (file.type !== 'application/pdf' || !/^[^./\\][^/\\]{0,250}\.pdf$/i.test(file.name) ||
      /\.(?:php\d?|phtml|js|html?|svg|exe|bat|cmd|sh|ps1|com|scr|msi|vbs|jar|zip)\./i.test(file.name)) {
    return 'Choose a PDF with a .pdf file name.';
  }
  return '';
}

/**
 * Excludes bundled card copies from the editor controls while keeping saved fallback edits intact.
 * @param page - Complete page used to calculate and save draft changes.
 * @returns The page with only the visitor form and shared labels in the brochure section.
 */
export function brochureEditorPage(page: AppPage) {
  if (page.key !== 'brochure') return page;
  const fallback = new Set(['cards', 'title', 'mobile_title', 'image', 'file_size', 'file_type']);
  return { ...page, sections: page.sections.map(section => section.id !== 'brochure_download_section' ? section : {
    ...section, fields: section.fields.filter(field => !fallback.has(field.path.split('/').at(-1) ?? '')),
  }) };
}

/**
 * Allows direct HTTPS file addresses for new files. Legacy names remain plain text.
 * @param text - Trimmed address.
 * @param cover - Whether the file is a cover picture.
 * @returns Whether the address can be presented as a link.
 */
export function brochureAddress(text: string, cover = false) {
  if (!/^https:\/\/[^\s\\<>?#@]+$/i.test(text) || !/^[!-~]+$/.test(text) || text.length > (cover ? 100 : 255)) return false;
  try {
    const url = new URL(text);
    return Boolean(url.hostname && !url.username && !url.password && (cover ? /\.(?:png|webp|jpe?g|avif)$/i : /\.pdf$/i).test(url.pathname));
  } catch {
    return false;
  }
}

/**
 * Validates only the replacement file values when a record retains older stored filenames.
 * @param fields - Normalised input values.
 * @param original - Previously published row, if any.
 * @param upload - Whether the server will derive the address and size from an uploaded document.
 * @returns Messages by field for the review step.
 */
export function brochureProblems(fields: BrochureFields, original?: Brochure, upload = false): BrochureProblems {
  const errors: BrochureProblems = {};
  const { title, download_url: pdf, image, file_size: size } = fields;
  if (!title || title.length > 255) errors.title = 'Enter a title of up to 255 characters.';
  else if (/[^ -~\u00a0-\u00ff]|[<>]/u.test(title)) errors.title = 'Use plain text without angle brackets, emoji or special symbols.';
  if (!upload && (!pdf || (pdf !== original?.download_url && !brochureAddress(pdf)))) errors.download_url = 'Enter a direct HTTPS address ending in .pdf.';
  if (image && image !== original?.image && !brochureAddress(image, true)) errors.image = 'Use a direct HTTPS address for a JPG, PNG, WebP or AVIF picture.';
  if (!upload && !(size === '0' && original?.file_size === size && pdf === original.download_url)
      && (!/^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/.test(size) || Number(size) < 0.01)) {
    errors.file_size = 'Enter 0.01 to 999.99 MB, with up to two decimal places.';
  }
  return errors;
}
