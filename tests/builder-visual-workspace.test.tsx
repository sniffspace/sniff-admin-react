import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi, type Catalogue } from '../src/modules/builder/api';

it('adds a nested block, edits it on the canvas and saves the same revision', async () => {
  const save = vi.spyOn(builderApi, 'save').mockResolvedValue({ draft_token: '1.2' });
  const catalogue: Catalogue = {
    section: { versions: [1], label: 'Section', holds: true, fields: {} },
    heading: { versions: [1], label: 'Heading', holds: false, fields: { text: { label: 'the heading', kind: 'text', max: 300 } } },
  };
  const router = createMemoryRouter([
    { path: '/edit', element: <BuilderCanvas pageKey="guide" marker="1.1" catalogue={catalogue}
      frameUrl="https://app.example.test/builder-preview?page_frame=1" initial={{ sections: [] }} /> },
    { path: '/marketing/pages/guide', element: <p>Another screen</p> },
  ], { initialEntries: ['/edit'] });
  const user = userEvent.setup();
  try {
    render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
    await user.click(screen.getByRole('button', { name: 'Add block' }));
    const picker = screen.getByRole('dialog', { name: 'Add block' });
    await user.type(within(picker).getByRole('searchbox'), 'head');
    await user.click(within(picker).getByRole('button', { name: 'Heading' }));
    await user.clear(screen.getByRole('textbox', { name: 'Heading' }));
    await user.type(screen.getByRole('textbox', { name: 'Heading' }), 'A dog park');
    const frame = screen.getByTitle('Page canvas') as HTMLIFrameElement;
    const post = vi.spyOn(frame.contentWindow!, 'postMessage');
    const ready = (origin: string) => fireEvent(window, new MessageEvent('message', {
      source: frame.contentWindow, origin, data: { type: 'sniff:builder-ready' },
    }));
    ready('https://other.example.test');
    expect(post).not.toHaveBeenCalled();
    ready('https://app.example.test');
    await waitFor(() => expect(post).toHaveBeenCalled());
    const documentMessage = post.mock.calls.at(-1)![0] as { sections: { id: string; blocks: { id: string; props: { text: string } }[] }[] };
    const section = documentMessage.sections[0]!;
    expect(section.blocks[0]!.props.text).toBe('A dog park');
    fireEvent(window, new MessageEvent('message', { source: frame.contentWindow, origin: 'https://app.example.test',
      data: { type: 'sniff:builder-select', id: section.id } }));
    expect(screen.queryByRole('textbox', { name: 'Heading' })).toBeNull();
    fireEvent(window, new MessageEvent('message', { source: frame.contentWindow, origin: 'https://app.example.test',
      data: { type: 'sniff:builder-add', id: section.id } }));
    expect(screen.getByRole('dialog', { name: 'Add block' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Phone' }));
    expect(frame).toHaveAttribute('width', '390');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText(/^Draft saved/, { selector: '[role=status]' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/edit');
    expect(save).toHaveBeenCalledWith('guide', '1.1', { sections: documentMessage.sections });
  } finally { save.mockRestore(); }
});
