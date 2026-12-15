import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { builderApi, type Catalogue } from '@/modules/builder/api';
import { DesignLibrary } from '@/modules/builder/DesignLibrary';
import { http } from '@/lib/http';

const sections = [{ id: 'main', type: 'section', v: 1, blocks: [
  { id: 'heading', type: 'heading', v: 1, props: { text: 'A day out with your dog' } },
  { id: 'intro', type: 'rich_text', v: 1, props: { html: '<p>Bring a friend.</p>' } },
] }];
const articles = [{ id: 's1', type: 'section', v: 1, blocks: [
  { id: 'news', type: 'news_list', v: 1, props: { title: 'Dog stories' } },
] }];
const catalogue = Object.fromEntries(['heading', 'rich_text', 'section', 'news_list'].map(type =>
  [type, { label: type, versions: [1], fields: {} }])) as Catalogue;

/**
 * Opens the real library with an offline saved-template service.
 * @param broken - Whether the saved record has lost its content.
 * @returns The preview, insert and close callbacks and version reads.
 */
function library(broken = false) {
  const onTry = vi.fn();
  const onInsert = vi.fn();
  const onClose = vi.fn();
  const versions: string[] = [];
  vi.spyOn(builderApi, 'layoutTemplates').mockResolvedValue([{ key: 'intro', name: 'Welcome', sections }]);
  vi.spyOn(http, 'get').mockImplementation(async <T,>(url: string) => {
    if (url.includes('/versions/')) {
      versions.push(url);
      return { content: { sections: broken ? [] : articles } } as T;
    }
    return { rows: [{ name: 'Saved Blog', key: 'my_blog', live_version: 2, draft_version: 3 }], total_pages: 1 } as T;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>
    <DesignLibrary mode="templates" catalogue={catalogue} initialName="Welcome" canSave onClose={onClose}
      onTry={onTry} onAdd={vi.fn()} onInsert={onInsert} makeFile={() => ({ format: 'sniffspace-layout', version: 1, name: 'Intro', sections })} />
  </QueryClientProvider>);
  return { onTry, onInsert, onClose, versions };
}

afterEach(() => { vi.restoreAllMocks(); });

it('previews real content on hover without changing the canvas and reuses the saved draft on deliberate selection', async () => {
  const ui = userEvent.setup();
  const { onTry, onInsert, onClose, versions } = library();
  const preset = await screen.findByRole('button', { name: 'Welcome' }, { timeout: 10000 });
  await ui.hover(preset);
  const preview = await screen.findByRole('region', { name: 'Template preview' });
  expect(await within(preview).findByText('A day out with your dog')).toBeVisible();
  expect(preview).toHaveTextContent('Bring a friend.');
  expect(preview).not.toHaveTextContent('<p>');
  expect(versions).toHaveLength(0);
  const saved = await screen.findByRole('button', { name: 'Saved Blog' }, { timeout: 10000 });
  await ui.hover(saved);
  expect(await within(preview).findByText('Dog stories', {}, { timeout: 5000 })).toBeVisible();
  expect(versions).toEqual(['/builder/template/my_blog/versions/3']);
  expect(onInsert).not.toHaveBeenCalled();
  expect(onTry).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  await ui.click(saved);
  await waitFor(() => expect(onTry).toHaveBeenCalledTimes(1));
  expect(onTry.mock.calls[0]?.[0][0].blocks[0].type).toBe('news_list');
  expect(onTry.mock.calls[0]?.[1]).toBe('Saved Blog');
  expect(versions).toHaveLength(1);
  expect(onInsert).not.toHaveBeenCalled();
});

it('keeps the library open for an empty saved record and supports keyboard inspection', async () => {
  const ui = userEvent.setup();
  const { onTry, onClose } = library(true);
  await ui.click(await screen.findByRole('button', { name: 'Saved Blog' }, { timeout: 10000 }));
  expect(await screen.findByRole('alert')).toHaveTextContent('no visible sections');
  await ui.tab({ shift: true });
  expect(await screen.findByText('A day out with your dog')).toBeVisible();
  expect(onClose).not.toHaveBeenCalled();
  expect(onTry).not.toHaveBeenCalled();
});
