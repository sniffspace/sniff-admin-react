// The rest of the publish check (design 14): size, links to pages visitors can't open, and search titles.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi, type Catalogue, type PublishAnswer } from '../src/modules/builder/api';
import type { BuilderContent, Layer } from '../src/modules/builder/layers';
import { checkPage, serverProblems, siteLinks } from '../src/modules/builder/pageCheck';

const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  heading: { label: 'Heading', holds: false, versions: [1], fields: { text: { label: 'the text', kind: 'text', max: 300, required: true } } },
  rich_text: { label: 'Rich text', holds: false, versions: [1], fields: { html: { label: 'the text', kind: 'rich' } } },
  button: { label: 'Button', holds: false, versions: [1], fields: { label: { label: 'the label', kind: 'text', required: true }, href: { label: 'the link', kind: 'link' } } },
  gallery: { label: 'Gallery', holds: false, versions: [1], fields: { items: { label: 'the pictures', kind: 'items', fields: { href: { label: 'the link', kind: 'link' } } } } },
};
const node = (id: string, type: string, props: Record<string, unknown> = {}): Layer => ({ id, type, v: 1, props });
const page = (...blocks: Layer[]): BuilderContent => ({ sections: [{ id: 'one', type: 'section', v: 1, blocks: [node('h', 'heading', { text: 'Quiet park', level: 1 }), ...blocks] }] });
const fine: PublishAnswer = { links: [], seo: { title: true, description: true, same_title: [] } };

it('collects the links to this site from fields, lists and formatted text, once for each block and address', () => {
  const links = siteLinks(page(
    node('b', 'button', { label: 'Go', href: '/parks' }),
    node('r', 'rich_text', { html: '<p><a href="/parks">A</a> <a href="/parks">B</a> <a href="https://example.org/x">C</a> <a href="#top">D</a> <a href="//evil.example">E</a></p>' }),
    node('g', 'gallery', { items: [{ href: '/map?a=1' }, { href: 'mailto:a@example.org' }] }),
  ), catalogue);
  expect(links).toEqual([{ id: 'b', address: '/parks' }, { id: 'r', address: '/parks' }, { id: 'g', address: '/map?a=1' }]);
});

it('stops a page on a link to a page in the bin, and only advises on the rest', () => {
  const { errors, warnings } = serverProblems({
    links: [{ address: '/old', problem: 'bin', name: 'Old parks' }, { address: '/new', problem: 'unpublished', name: 'New parks' }, { address: '/nowhere', problem: 'unknown', name: null }],
    seo: { title: false, description: false, same_title: ['About us', 'Garden'] },
  }, [{ id: 'a', address: '/old' }, { id: 'b', address: '/old' }, { id: 'c', address: '/new' }, { id: 'd', address: '/nowhere' }]);
  expect(errors.map(error => error.id)).toEqual(['a', 'b']);
  expect(errors[0]!.message).toContain('Old parks');
  expect(warnings.map(warning => warning.id)).toEqual(['c', 'd', '', '', '']);
  expect(warnings.map(warning => warning.message).join(' ')).toMatch(/New parks.*not published.*\/nowhere.*title.*description.*About us and Garden/s);
  expect(serverProblems(fine, [])).toEqual({ errors: [], warnings: [] });
});

it('asks to split a section over 4 MB, at the exact limit and in real bytes', () => {
  const sized = (bytes: number, filler: string) => {
    const content = page(node('r', 'rich_text', { html: '' }));
    const room = bytes - new TextEncoder().encode(JSON.stringify(content.sections[0])).length;
    content.sections[0]!.blocks![1]!.props!.html = filler.repeat(room / new TextEncoder().encode(filler).length);
    return content;
  };
  const limit = 4 * 1024 * 1024;
  expect(checkPage(sized(limit, 'a'), catalogue).errors).toEqual([]);
  const [error] = checkPage(sized(limit + 1, 'a'), catalogue).errors;
  expect(error).toMatchObject({ id: 'one' });
  expect(error!.message).toMatch(/4 MB.*split/i);
  const big = sized(limit - 1, 'a');
  big.sections = Array.from({ length: 4 }, (_, i) => ({ ...big.sections[0]!, id: 's' + i }));
  expect(checkPage(big, catalogue).errors.some(item => /12 MB/.test(item.message))).toBe(true);
});

/** Opens the editor on one page and returns the calls that reach the server. */
function open(content: BuilderContent, props: Partial<Parameters<typeof BuilderCanvas>[0]> = {}) {
  const router = createMemoryRouter([{ path: '/edit', element: <BuilderCanvas pageKey="park" pageName="Park" marker="1.1" canPublish catalogue={catalogue} initial={content} {...props} /> }, { path: '*', element: <p>Elsewhere</p> }], { initialEntries: ['/edit'] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
}
const publish = () => screen.getByRole('button', { name: 'Publish' });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions: ['builder.view', 'builder.edit'] }));
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('not needed'));
});
afterEach(() => vi.restoreAllMocks());

it('does not ask to publish while a link goes to a page in the bin, and opens that block', async () => {
  const check = vi.spyOn(builderApi, 'publishCheck').mockResolvedValue({ ...fine, links: [{ address: '/old', problem: 'bin', name: 'Old parks' }] });
  open(page(node('b', 'button', { label: 'Go', href: '/old' })));
  await userEvent.click(publish());
  const problem = await screen.findByRole('button', { name: /Old parks/ });
  expect(check.mock.calls[0]!.slice(0, 2)).toEqual(['park', ['/old']]);
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await userEvent.click(problem);
  expect(await screen.findByDisplayValue('/old')).toBeInTheDocument();
});

it('shows the advice in the publish question', async () => {
  vi.spyOn(builderApi, 'publishCheck').mockResolvedValue({ links: [{ address: '/nowhere', problem: 'unknown', name: null }], seo: { title: true, description: true, same_title: ['About us'] } });
  open(page(node('b', 'button', { label: 'Go', href: '/nowhere' }), node('c', 'button', { label: 'Here', href: '/nowhere' })));
  await userEvent.click(publish());
  const dialog = within(await screen.findByRole('alertdialog'));
  expect(dialog.getAllByText(/\/nowhere/), 'the same advice is said once').toHaveLength(1);
  expect(dialog.getByText(/About us/)).toBeInTheDocument();
});

it('still lets a page be published when the check itself fails', async () => {
  vi.spyOn(builderApi, 'publishCheck').mockRejectedValue(new Error('down'));
  const send = vi.spyOn(builderApi, 'publish').mockResolvedValue({ version: 1 });
  open(page());
  await userEvent.click(publish());
  const dialog = within(await screen.findByRole('alertdialog'));
  expect(dialog.getByText(/could not be checked/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Publish' }));
  await waitFor(() => expect(send).toHaveBeenCalledWith('park', '1.1'));
});

it('reads a very long run of letters at once and still finds American spellings beside it', () => {
  const started = performance.now();
  const { warnings } = checkPage(page(node('r', 'rich_text', { html: '<p>' + 'a'.repeat(200_000) + ' color www.center.com a@color.org /gray/ Gray.</p>' })), catalogue);
  expect(performance.now() - started).toBeLessThan(2000);
  expect(warnings.map(warning => /"(\w+)" is the American/.exec(warning.message)?.[1])).toEqual(['color', 'Gray']);
});

it('does not ask the server about a Saved section', async () => {
  const check = vi.spyOn(builderApi, 'publishCheck').mockResolvedValue(fine);
  open(page(node('b', 'button', { label: 'Go', href: '/old' })), { entryKind: 'saved_section' });
  await userEvent.click(publish());
  expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  expect(check).not.toHaveBeenCalled();
});

it('names the errors of the page itself first, without asking the server', async () => {
  const check = vi.spyOn(builderApi, 'publishCheck').mockResolvedValue(fine);
  open(page(node('b', 'button', { label: '' })));
  await userEvent.click(publish());
  expect(await screen.findByRole('button', { name: /enter the label/ })).toBeInTheDocument();
  expect(check).not.toHaveBeenCalled();
});
