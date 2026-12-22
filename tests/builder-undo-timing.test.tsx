import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';
import { builderApi } from '@/modules/builder/api';

afterEach(() => vi.restoreAllMocks());

it.each([749, 750, 751])('keeps the correct undo and redo boundaries after a %i ms typing gap', gap => {
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('Offline fixture'));
  const fields = { text: { label: 'the text', kind: 'text', max: 300, required: true } };
  const catalogue = {
    section: { label: 'Section', holds: true, versions: [1], fields: {} },
    text: { label: 'Text', holds: false, versions: [1], fields },
  };
  const initial = { sections: [{ id: 'one', type: 'section', v: 1, blocks: [
    { id: 'copy', type: 'text', v: 1, props: { text: 'Garden' } },
  ] }] };
  const router = createMemoryRouter([{ path: '/', element: <BuilderCanvas pageKey="park" pageName="Park"
    marker="1.1" catalogue={catalogue} initial={initial} /> }]);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>);
  const layers = within(screen.getByRole('region', { name: 'Layers' }));
  fireEvent.click(layers.getByText('Garden'));
  const input = screen.getByRole('textbox', { name: 'Text' });
  const start = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
  fireEvent.change(input, { target: { value: 'Garden walk' } });
  clock.mockReturnValue(start + gap);
  fireEvent.change(input, { target: { value: 'Garden walk today' } });
  clock.mockRestore();
  fireEvent.keyDown(input, { key: 'Escape' });
  fireEvent.keyDown(document.body, { ctrlKey: true, key: 'z' });
  expect(layers.getByText(gap < 750 ? 'Garden' : 'Garden walk')).toBeVisible();
  fireEvent.keyDown(document.body, { ctrlKey: true, shiftKey: true, key: 'z' });
  expect(layers.getByText('Garden walk today')).toBeVisible();
});
