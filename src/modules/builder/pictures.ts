import { http } from '@/lib/http';
import { keepCropSource } from './cropSource';

/** One picture of the media library. */
export interface MediaPicture {
  id: number;
  url: string;
  width: number;
  height: number;
  title: string;
  alt_text: string;
}

export const PICTURE_TYPES = 'image/jpeg,image/png,image/webp,image/gif';

/**
 * Finds where a stored picture can be shown from.
 *
 * @param base - The media folder's address, or null before it is known.
 * @param value - A full web address, or a file name inside the media folder.
 * @returns The address to load, or nothing when the picture cannot be shown.
 */
export function pictureUrl(base: string | null, value: string): string {
  if (/^https:\/\//i.test(value)) return value;
  return value && base && !value.includes('..') ? base + value.split('/').map(encodeURIComponent).join('/') : '';
}

/**
 * Uploads a picture into the media library.
 *
 * @param file - The file chosen or dropped.
 * @param progress - Told how much of the file has been sent, from 0 to 100, or null when that is not known.
 * @returns The library's record of the picture, shared by the editor and the visitor app.
 * @throws When the file is not a picture, is too large, or the server refuses it.
 */
export async function uploadPicture(file: File, progress?: (value: number | null) => void): Promise<MediaPicture> {
  if (!file.size || file.size > 15 * 1024 * 1024 || !/\.(png|jpe?g|gif|webp)$/i.test(file.name)) {
    throw new Error('Choose a JPG, PNG, GIF or WebP picture up to 15 MB.');
  }
  const body = new FormData();
  body.append('file', file);
  return keepCropSource(file, http.post<MediaPicture>('/builder/media', body, { quiet: true, timeoutMs: 120000, onUploadProgress: progress }));
}
