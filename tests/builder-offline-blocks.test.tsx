import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import type { Catalogue } from '../src/modules/builder/api';
const catalogue: Catalogue = {
  section: { versions: [1], label: 'Section', holds: true, fields: {} },
  heading: { versions: [1], label: 'Heading', holds: false, fields: { text: { label: 'the heading', kind: 'text', max: 300 } } },
};

/**
 * Opens a local block editor with a single nested heading and no network requests.
 *
 * @param sharedPart - The optional shared area the editor controls.
 * @returns The keyboard and pointer driver for this draft.
 */
function editor(sharedPart?: 'header' | 'footer') {
  const router = createMemoryRouter([{ path: '/edit', element: <BuilderCanvas
    pageKey="guide" pageName="Park guide" marker="1.1" catalogue={catalogue} sharedPart={sharedPart}
    initial={{ sections: [{ id: 'hero', type: 'section', v: 1, blocks: [
      { id: 'title', type: 'heading', v: 1, props: { text: 'Neighbourhood guide' } },
    ] }] }}
  /> }], { initialEntries: ['/edit'] });
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
  return userEvent.setup();
}
it('keeps added blocks visible and editable in a disconnected blank page editor',async()=>{
  const user=editor();
  const canvas=within(screen.getByRole('region',{name:'Page canvas'}));
  expect(canvas.getByText('Neighbourhood guide')).toBeVisible();
  await user.click(canvas.getByRole('button',{name:'Edit Neighbourhood guide'}));
  // The panel is named for the kind of block, and described by that block's own words.
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Heading settings');
  expect(screen.getByRole('dialog')).toHaveAccessibleDescription('Neighbourhood guide');
  expect(screen.queryAllByRole('dialog')).toHaveLength(1);
});
