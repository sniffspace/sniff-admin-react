import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { HomeCardPopup } from '@/modules/app-pages/HomeCardPopup';
import type { HomeCardStyle } from '@/modules/app-pages/nativeDesign';

/**
 * Renders the card popup with its controlled draft, as in the page editor.
 * @param picture - The original remote picture, or an empty string for a bundled activity picture.
 * @returns The user interaction driver for the popup.
 */
function openCard(picture: string) {
  const client = new QueryClient();
  /**
   * Keeps the draft visible so the test can check what the page editor would save.
   * @returns The card dialog and its current draft.
   */
  function CardEditor() {
    const [style, setStyle] = useState<HomeCardStyle>({ title: 'My garden' });
    return <QueryClientProvider client={client}>
      <HomeCardPopup card={{ key: 'activity_section.fetch', name: 'Fetch', image: picture }}
        style={style} base={null} change={setStyle} close={() => {}} />
      <output aria-label="Saved card settings">{JSON.stringify(style)}</output>
    </QueryClientProvider>;
  }
  render(<CardEditor />);
  return userEvent.setup();
}

it.each(['https://images.example.test/fetch.webp', ''])('removes and restores the original activity picture (%s)', async (picture) => {
  const user = openCard(picture);
  await user.click(screen.getByRole('button', { name: 'Remove picture' }));
  expect(JSON.parse(screen.getByLabelText('Saved card settings').textContent!)).toEqual({ title: 'My garden', image: '' });
  expect(screen.queryByRole('button', { name: 'Remove picture' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Use original picture' }));
  expect(JSON.parse(screen.getByLabelText('Saved card settings').textContent!)).toEqual({ title: 'My garden' });
  expect(screen.getByRole('button', { name: 'Remove picture' })).toBeVisible();
});
