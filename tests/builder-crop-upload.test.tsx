import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { http } from '@/lib/http';
import { session } from '@/lib/session';
import { appPagesApi } from '@/modules/app-pages/api';
import { PictureCrop } from '@/modules/builder/PictureCrop';
import { uploadPicture } from '@/modules/builder/pictures';
import { cropSource, keepCropSource } from '@/modules/builder/cropSource';

const picture = 'https://pictures.invalid/park.webp';
const file = new File(['original'], 'park.png', { type: 'image/png' });
const create = vi.fn(() => 'blob:fixture');
const revoke = vi.fn();

/**
 * Opens the crop dialogue in a newly mounted editor, as when returning to picture settings.
 *
 * @param url - The saved address of the picture.
 * @returns The crop preview.
 */
function preview(url = picture) {
  render(<PictureCrop url={url} disabled={false} apply={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Position and crop' }));
  return screen.getByAltText('Crop preview');
}

beforeEach(() => {
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, role: { id: 1 }, permissions: ['builder.edit'] }));
  vi.stubGlobal('URL', class extends URL {
    static override createObjectURL = create;
    static override revokeObjectURL = revoke;
  });
  vi.spyOn(http, 'post').mockResolvedValue({ id: 1, url: picture, value: picture, width: 500, height: 300 });
});

afterEach(() => {
  session.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each(['library', 'original page'])('crops a fresh %s upload even if its host cannot supply a canvas image', async origin => {
  if (origin === 'library') await uploadPicture(file);
  else await appPagesApi.picture('home', 'first/picture', file);
  expect(create).not.toHaveBeenCalled();
  expect(preview()).toHaveAttribute('src', 'blob:fixture');
  expect(create).toHaveBeenCalledWith(file);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(revoke).toHaveBeenCalledWith('blob:fixture');
  fireEvent.click(screen.getByRole('button', { name: 'Position and crop' }));
  expect(create).toHaveBeenCalledTimes(2);
  expect(http.post).toHaveBeenCalledTimes(1);
});

it('crops the new copy after replacing a picture and releases the preview on unmount', async () => {
  await uploadPicture(file);
  const replacement = new File(['replacement'], 'new.webp', { type: 'image/webp' });
  await uploadPicture(replacement);
  const view = render(<PictureCrop url={picture} disabled={false} apply={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Position and crop' }));
  expect(create).toHaveBeenCalledWith(replacement);
  view.unmount();
  expect(revoke).toHaveBeenCalledWith('blob:fixture');
});

it('does not mix up pictures or reuse a local file for an unrelated URL', async () => {
  await uploadPicture(file);
  const other = 'https://pictures.invalid/elsewhere.webp';
  expect(preview(other)).toHaveAttribute('src', other);
  expect(create).not.toHaveBeenCalled();
});

it('keeps the previous file after an unsuccessful replacement', async () => {
  await uploadPicture(file);
  vi.mocked(http.post).mockRejectedValueOnce(new Error('Offline'));
  await expect(uploadPicture(new File(['bad'], 'other.png'))).rejects.toThrow('Offline');
  preview();
  expect(create).toHaveBeenCalledWith(file);
});

it('uses only the returned file name when an original page has no remote preview URL', async () => {
  await keepCropSource(file, Promise.resolve({ url: null, value: 'saved-park.webp' }));
  expect(cropSource('saved-park.webp')).toBe(file);
  expect(cropSource('park.png')).toBeUndefined();
});

it('evicts the oldest files when the number or size limit is exceeded', async () => {
  for (let i = 1; i <= 9; i++) await keepCropSource(file, Promise.resolve({ url: picture + i }));
  expect(cropSource(picture + 1)).toBeUndefined();
  expect(cropSource(picture + 2)).toBe(file);
  const large = new File([], 'park.png');
  Object.defineProperty(large, 'size', { value: 32 * 1024 * 1024 });
  await keepCropSource(large, Promise.resolve({ url: picture }));
  expect(cropSource(picture + 9)).toBeUndefined();
  expect(cropSource(picture)).toBe(large);
  await keepCropSource(file, Promise.resolve({ url: picture + 10 }));
  expect(cropSource(picture)).toBeUndefined();
  expect(cropSource(picture + 10)).toBe(file);
});

it('forgets previous uploads when another admin signs in', async () => {
  await uploadPicture(file);
  session.clear();
  localStorage.setItem('sniff-admin-token', 'next');
  expect(preview()).toHaveAttribute('src', picture);
  expect(create).not.toHaveBeenCalled();
});

it('does not transfer a late upload to the next session', async () => {
  const pending = uploadPicture(file);
  session.clear();
  localStorage.setItem('sniff-admin-token', 'next');
  await pending;
  expect(preview()).toHaveAttribute('src', picture);
  expect(create).not.toHaveBeenCalled();
});

it('limits how many files the editor holds for cropping', async () => {
  await uploadPicture(file);
  for (let i = 1; i <= 8; i++) {
    vi.mocked(http.post).mockResolvedValueOnce({ url: picture + '?' + i });
    await uploadPicture(file);
  }
  expect(preview()).toHaveAttribute('src', picture);
  expect(create).not.toHaveBeenCalled();
});
