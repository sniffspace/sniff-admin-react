import { http } from '@/lib/http';
import type { ListResult } from '@/types';

export interface Redirect {
  id: number;
  from_path: string;
  to: { type: 'page' | 'address'; key?: string | null; name?: string | null; address: string | null; missing?: boolean; in_bin?: boolean };
  status_code: number;
  created_date: string | null;
  in_bin: boolean;
}
export interface RedirectInput { from_path: string; to_page?: string; to_path?: string; status_code: number }
export interface RedirectPage { key: string; name: string; slug: string }

const path = '/builder/redirects';
export const redirectsKey = ['builder-redirects'];
export const redirectsApi = {
  list: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<ListResult<Redirect>>(path, { params, signal }),
  pages: async (signal?: AbortSignal) => (await http.get<ListResult<RedirectPage>>('/builder/pages', { params: { page: 1, per_page: 100, sort: 'name', order: 'asc' }, signal })).rows,
  save: (id: number | undefined, input: RedirectInput) => id ? http.put<Redirect>(`${path}/${id}`, input, { quiet: true }) : http.post<Redirect>(path, input, { quiet: true }),
  move: (id: number, to: 'bin' | 'restore') => http.post<Redirect>(`${path}/${id}/${to}`, {}, { quiet: true }),
};
