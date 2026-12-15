import { http } from '@/lib/http';
import type { ListResult } from '@/types';
import { builderPath } from './api';
import type { BuilderContent } from './layers';

export type LibraryKind = 'saved_section' | 'template';
export interface LibraryRow {
  id: number; key: string; name: string; description: string | null; state: string;
  live_version: number; draft_version: number | null; updated_date: string | null; in_bin: boolean;
}
export interface LibraryUse { checked: boolean; note: string | null; blocking: number; used: { kind: string; key: string; name: string | null; in_bin: boolean }[] }

export const LIBRARY = {
  saved_section: { one: 'Saved section', many: 'Saved sections', about: 'One section shown on many pages. Change it once and every page shows the change.' },
  template: { one: 'Template', many: 'Templates', about: 'A layout to start from. Each page gets its own copy, so later changes do not reach it.' },
} as const;
/** The server's own rule for a name (node-admin builder.validator.js libraryName). */
export const LIBRARY_NAME = /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9 '’-]{1,49}$/;
export const isLibraryKind = (kind: string | undefined): kind is LibraryKind => kind === 'saved_section' || kind === 'template';
export const libraryPath = (kind: LibraryKind, key?: string) => `${builderPath}/site/library/${kind}${key ? '/' + encodeURIComponent(key) : ''}`;
export const libraryKey = ['builder-library'];

const at = (kind: LibraryKind, key: string) => `/builder/library/${kind}/${encodeURIComponent(key)}`;
export const libraryApi = {
  list: (kind: LibraryKind, params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<ListResult<LibraryRow>>('/builder/library/' + kind, { params, signal }),
  create: (kind: LibraryKind, name: string, content?: BuilderContent) => http.post<{ key: string }>('/builder/library/' + kind, { name, description: '', ...(content ? { content } : {}) }, { quiet: true }),
  used: (kind: LibraryKind, key: string, signal?: AbortSignal) => http.get<LibraryUse>(at(kind, key) + '/used', { signal }),
  move: (kind: LibraryKind, key: string, to: 'bin' | 'restore') => http.post<LibraryRow>(`${at(kind, key)}/${to}`, {}, { quiet: true }),
};
