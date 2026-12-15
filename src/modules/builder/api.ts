import { http } from '@/lib/http';
import type { ListResult } from '@/types';
import type { BuilderContent, FooterSettings, MenuGroup, SiteNotice } from './layers';

export interface BuilderRow {
  id: number; key: string; name: string; slug: string; state: string; live_version: number; draft_version: number | null; serve_from_builder: number;
}
export interface BuilderEntry {
  in_bin?:boolean;
  editor_frame_url?: string | null;
  public_url?: string | null;
  picture_base?: string | null;
  exists: boolean; name: string; address: string; content_type: string; serve_from_builder: boolean;
  live_version: number; draft: { version: number; hash: string } | null; draft_token: string;
  scheduled: { version: number; publish_at: string }[];
}
export interface BlockField {
  label: string; kind: string; required?: boolean; max?: number; min?: number; maxCount?: number;
  values?: string[]; fields?: Record<string, BlockField>;
}
export interface BlockSpec { label: string; holds: boolean; fields: Record<string, BlockField>; top?: boolean; versions: number[] }
export type Catalogue = Record<string, BlockSpec>;
const entry = (key: string) => `/builder/page/${encodeURIComponent(key)}`;
export const builderPath = '/marketing/pages';
export const builderApi = {
  list: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<ListResult<BuilderRow>>('/builder/pages', { params, signal }),
  parts: (key: string, saved: string, signal?: AbortSignal) => http.get<{header: unknown;footer: unknown;saved: Record<string,unknown>}>('/builder/canvas-parts',{params:{key,saved},signal}),
  savedSections: (search: string, page: number, signal?: AbortSignal) => http.get<ListResult<{key:string;name:string;live_version:number}>>('/builder/library/saved_section', {params:{...(search ? {search} : {}),page,per_page:25,sort:'name',order:'asc'},signal}),
  menus: (signal?: AbortSignal) => http.get<{ site_header: MenuGroup[]; site_footer: MenuGroup[]; footer_settings?: FooterSettings; notice: SiteNotice }>('/builder/site-menus', {signal}),
  shared: (key: string, signal?: AbortSignal) => http.get<BuilderEntry>('/builder/shared_part/'+encodeURIComponent(key), {signal}),
  sharedVersion: (key: string, version: number, signal?: AbortSignal) => http.get<{hash:string;content:BuilderContent}>('/builder/shared_part/'+encodeURIComponent(key)+'/versions/'+version,{signal}),
  saveShared: (key: string, draft_token: string, content: BuilderContent) => http.put<{draft_token:string}>('/builder/shared_part/'+encodeURIComponent(key)+'/draft',{draft_token,content},{quiet:true}),
  publishShared: (key: string, draft_token: string) => http.post<{version:number}>('/builder/shared_part/'+encodeURIComponent(key)+'/publish',{draft_token},{quiet:true}),
  create: (name: string, slug: string) => http.post<{ key: string }>('/builder/pages', { name, slug }, { quiet: true }),
  entry: (key: string, signal?: AbortSignal) => http.get<BuilderEntry>(entry(key), { signal }),
  version: (key: string, version: number, signal?: AbortSignal) => http.get<{ hash: string; content: BuilderContent }>(`${entry(key)}/versions/${version}`, { signal }),
  catalogue: (signal?: AbortSignal) => http.get<Catalogue>('/builder/blocks', { signal }),
  layoutTemplates: (signal?: AbortSignal) => http.get<{key:string;name:string;category?:string;description?:string;sections:BuilderContent['sections'];variants?:{key:string;name:string;sections:BuilderContent['sections']}[]}[]>('/builder/layout-templates',{signal}),
  styles: (signal?: AbortSignal) => http.get<Record<string, string[]>>('/builder/styles', { signal }),
  save: (key: string, draft_token: string, content: BuilderContent) => http.put<{ draft_token: string }>(`${entry(key)}/draft`, { draft_token, content }, { quiet: true }),
  pageLocation:(key:string,in_bin:boolean,draft_token:string,live_version:number)=>http.put(entry(key)+'/location',{in_bin,draft_token,live_version},{quiet:true}),
  publish: (key: string, draft_token: string) => http.post<{ version: number }>(`${entry(key)}/publish`, { draft_token }, { quiet: true }),
  preview: (key: string) => http.post<{ preview_url: string | null; expires_at: string }>(`${entry(key)}/preview`, {}, { quiet: true }),
};
