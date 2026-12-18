import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { http } from '../src/lib/http';
import type { BlockField } from '../src/modules/builder/api';
import { BlockFields } from '../src/modules/builder/BlockFields';
import { MediaGallery, MediaRights } from '../src/modules/builder/MediaGallery';

const PICTURE: Record<string, BlockField> = {
  src: { label: 'the picture', kind: 'picture', required: true },
  alt: { label: 'a description of the picture', kind: 'text', max: 300 },
};
const GALLERY: Record<string, BlockField> = { items: { label: 'the pictures', kind: 'items', max: 3, fields: PICTURE } };
const library = [
  { id: 1, url: 'https://pics.example.test/gate.webp', width: 1200, height: 800, title: 'Gate', alt_text: 'A dog at a gate' },
  { id: 2, url: 'https://pics.example.test/park.webp', width: 900, height: 600, title: 'Park', alt_text: '' },
  { id: 3, url: 'https://pics.example.test/river.webp', width: 900, height: 600, title: 'River', alt_text: 'Two dogs swimming' },
];
const file = (name: string, type: string) => new File(['picture'], name, { type });

beforeEach(() => { vi.spyOn(http, 'get').mockResolvedValue({ rows: library, total: 3, total_pages: 1 }); });
afterEach(() => { vi.restoreAllMocks(); });

/**
 * Holds the block's values the way an editor does, and shows them back as JSON for the checks.
 *
 * @param props - The block's fields and what it holds at first.
 * @returns The block's form.
 */
function Form({ fields, start }: { fields: Record<string, BlockField>; start: Record<string, unknown> }) {
  const [values, setValues] = useState(start);
  return <><BlockFields fields={fields} values={values} change={setValues} /><output aria-label="Saved">{JSON.stringify(values)}</output></>;
}
const open = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const saved = () => JSON.parse(screen.getByLabelText('Saved').textContent!);

it('chooses a picture in the media library window, with the description it was given there', async () => {
  const user = userEvent.setup();
  open(<Form fields={PICTURE} start={{}} />);
  const opener = screen.getByRole('button', { name: 'Media library' });
  await user.click(opener);
  const window = screen.getByRole('dialog', { name: 'Media library' });
  await user.click((await within(window).findAllByRole('button', { name: 'Use picture' }))[0]!);
  expect(saved()).toEqual({ src: library[0]!.url, alt: 'A dog at a gate' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(opener).toHaveFocus();
});

it('keeps a description that was typed by hand when the picture is changed', async () => {
  const user = userEvent.setup();
  open(<Form fields={PICTURE} start={{ src: 'old.webp', alt: 'My own words' }} />);
  await user.click(screen.getByRole('button', { name: 'Media library' }));
  await user.click((await screen.findAllByRole('button', { name: 'Use picture' }))[2]!);
  expect(saved()).toEqual({ src: library[2]!.url, alt: 'My own words' });
});

it('uploads a picture that is dropped on the control, and says why another file is refused', async () => {
  const post = vi.spyOn(http, 'post').mockResolvedValue({ id: 9, url: 'https://pics.example.test/new.webp', width: 640, height: 480, title: '', alt_text: '' });
  open(<Form fields={PICTURE} start={{}} />);
  const control = screen.getByRole('group', { name: 'Picture' });
  fireEvent.drop(control, { dataTransfer: { files: [file('notes.pdf', 'application/pdf')] } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose a JPG, PNG, GIF or WebP picture up to 15 MB.');
  expect(post).not.toHaveBeenCalled();
  fireEvent.drop(control, { dataTransfer: { files: [file('dog.png', 'image/png')] } });
  await waitFor(() => expect(saved()).toEqual({ src: 'https://pics.example.test/new.webp' }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
});

it('adds several library pictures to a gallery at once, up to what the gallery holds', async () => {
  const user = userEvent.setup();
  open(<Form fields={GALLERY} start={{ items: [{ src: 'first.webp', alt: 'First' }] }} />);
  await user.click(screen.getByRole('button', { name: 'Add several pictures' }));
  const window = screen.getByRole('dialog', { name: 'Add pictures' });
  const select = await within(window).findAllByRole('button', { name: /^Select / });
  expect(select.map(button => button.getAttribute('aria-label'))).toEqual(['Select Gate', 'Select Park', 'Select River']);
  await user.click(select[2]!);
  await user.click(select[0]!);
  expect(select[2]).toHaveAttribute('aria-pressed', 'true');
  // Two places are left in this gallery, so a third picture cannot be picked.
  expect(select[1]).toBeDisabled();
  await user.click(within(window).getByRole('button', { name: 'Add 2 pictures' }));
  expect(saved().items).toEqual([
    { src: 'first.webp', alt: 'First' },
    { src: library[2]!.url, alt: 'Two dogs swimming' },
    { src: library[0]!.url, alt: 'A dog at a gate' },
  ]);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Add several pictures' })).toBeDisabled();
});

it('uploads straight into the library for an admin who may edit, and not for one who may only look', async () => {
  const user = userEvent.setup();
  const post = vi.spyOn(http, 'post').mockResolvedValue({ ...library[1], id: 12 });
  const { unmount } = open(<MediaGallery />);
  await screen.findAllByText('Gate');
  expect(screen.queryByRole('button', { name: 'Upload picture' })).toBeNull();
  unmount();
  open(<MediaRights.Provider value={{ edit: true, publish: false }}><MediaGallery /></MediaRights.Provider>);
  await screen.findAllByText('Gate');
  await user.upload(screen.getByLabelText('Choose a picture file'), file('new.jpg', 'image/jpeg'));
  expect(await screen.findByText('Picture uploaded.')).toBeVisible();
  expect(post.mock.calls[0]?.[0]).toBe('/builder/media');
});
