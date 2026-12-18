import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { BlockFields } from '../src/modules/builder/BlockFields';
import { makeLayer } from '../src/modules/app-pages/nativeDesign';

vi.mock('../src/modules/builder/BuilderPictureField', () => ({
  BuilderPictureField: ({ label }: { label: string }) => <span>{label}</span>,
}));

const fields = {
  title: { kind: 'text', label: 'the title', max: 150 },
  source: { kind: 'choice', label: 'where the video is', values: ['youtube', 'vimeo', 'storage'] },
  video_id: { kind: 'pattern', label: 'the video id' },
  src: { kind: 'video', label: 'the video file' },
  poster: { kind: 'picture', label: 'the cover picture' },
};

/**
 * Keeps a controlled video block open while changing source and title.
 *
 * @returns The editor and its saved settings.
 */
function Editor() {
  const [values, setValues] = useState<Record<string, unknown>>(makeLayer('video').props ?? {});
  return <><BlockFields fields={fields} values={values} change={setValues} /><output data-testid="saved">{JSON.stringify(values)}</output></>;
}

test('one video address recognises share links and clears settings from the previous provider', () => {
  render(<Editor />);
  const address = screen.getByLabelText('Video address');
  const title = screen.getByLabelText('Video title');
  expect(title).toHaveAttribute('maxlength', '150');
  fireEvent.change(title, { target: { value: 'Garden tour' } });
  const saved = () => JSON.parse(screen.getByTestId('saved').textContent ?? '{}');
  for (const [url, source, id] of [
    ['https://youtu.be/Ab0_d987-6T?share=1', 'youtube', 'Ab0_d987-6T'],
    ['https://www.youtube.com/shorts/Ab0_d987-6T', 'youtube', 'Ab0_d987-6T'],
    ['https://player.vimeo.com/video/987654321', 'vimeo', '987654321'],
  ]) {
    fireEvent.change(address, { target: { value: url } });
    expect(saved()).toEqual({ source, video_id: id, title: 'Garden tour' });
  }
  const src = 'https://media.test/tour.mp4';
  fireEvent.change(address, { target: { value: src } });
  expect(saved()).toEqual({ source: 'storage', src, title: 'Garden tour' });
  fireEvent.change(address, { target: { value: 'https://youtube.com.example.test/Ab0_d987-6T' } });
  expect(address).toHaveAttribute('aria-invalid', 'true');
  expect(saved().video_id).toBeUndefined();
  fireEvent.change(address, { target: { value: '' } });
  expect(saved()).toEqual({ title: 'Garden tour' });
});
