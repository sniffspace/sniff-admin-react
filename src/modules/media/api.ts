import { http } from '@/lib/http';
import type { ListResult, StatusDef } from '@/types';

/** One media item (the old admin's newsroom): what the app's "News room" page shows. */
export interface MediaItem {
  id: number;
  name: string;
  media_type: 'link' | 'pdf';
  /** The article address of a link item; '' when there is none. */
  link: string;
  /** The uploaded file's name on a PDF item. */
  pdf_name: string;
  /** Where "Read" goes in the app. */
  url: string | null;
  publish_date: string | null;
  description: string;
  /** The old admin's editor stored formatting in this text; left untouched it is kept as it is. */
  description_has_markup: boolean;
  image_name: string;
  image_url: string | null;
  image_title: string;
  image_alt: string;
  sort_order: number;
  enabled: boolean;
  created: string | null;
  updated: string | null;
  /** False when this server has not been told where the app keeps its files: uploads are then off. */
  uploads_ready?: boolean;
}
export interface MediaForm {
  name: string;
  publish_date: string;
  media_type: 'link' | 'pdf';
  link: string;
  description: string;
  image_title: string;
  image_alt: string;
  sort_order?: number;
  enabled: boolean;
}

const fileBody = (file: File) => {
  const data = new FormData();
  data.append('file', file);
  return data;
};

export const mediaKeys = { all: ['media'] as const, list: (key: string) => ['media', 'list', key] as const, one: (id: number) => ['media', 'one', id] as const };
export const mediaApi = {
  list: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<ListResult<MediaItem>>('/media', { params, signal }),
  one: (id: number, signal?: AbortSignal) => http.get<MediaItem>(`/media/${id}`, { signal }),
  create: (body: MediaForm) => http.post<{ id: number }>('/media', body),
  edit: (id: number, body: MediaForm) => http.put<{ id: number }>(`/media/${id}`, body),
  setStatus: (id: number, enabled: boolean) => http.patch<{ id: number; enabled: boolean }>(`/media/${id}/status`, { enabled }),
  remove: (id: number) => http.post<{ id: number }>(`/media/${id}/delete`, { confirm: 'DELETE' }),
  uploadImage: (id: number, file: File) => http.post<{ id: number; name: string; url: string | null }>(`/media/${id}/image`, fileBody(file)),
  uploadPdf: (id: number, file: File) => http.post<{ id: number; name: string; url: string | null }>(`/media/${id}/pdf`, fileBody(file)),
};

/**
 * Every status a media item can have: the word on its badge and the colour of the badge, the list row and
 * the colour key (owner, 3 Dec 2026). "Hidden" is amber, as it is for reviews.
 */
export const MEDIA_STATUS = {
  shown: { label: 'Shown', tone: 'success' },
  hidden: { label: 'Hidden', tone: 'warning' },
} as const satisfies Record<string, StatusDef>;

/**
 * A media item's status: shown in the app or hidden.
 *
 * @param {Pick<MediaItem, 'enabled'>} item - The media item.
 * @returns {StatusDef} The status's word and colour.
 */
export const mediaStatus = (item: Pick<MediaItem, 'enabled'>): StatusDef => (item.enabled ? MEDIA_STATUS.shown : MEDIA_STATUS.hidden);
