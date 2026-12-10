import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import AppPagesPage from '@/modules/app-pages/AppPagesPage';
import AppPageDetailPage from '@/modules/app-pages/AppPageDetailPage';
import { AuthProvider } from '@/context/AuthContext';

/* Pages - the Page manager (owner, 8 Dec 2026). What an admin is told when the server cannot
   read the pages yet or the table has not been created, that nothing can be changed then, and that
   a formatted (HTML) change is shown formatted - with anything the app cannot show taken out. */
const PERMISSIONS = ['pages.view', 'pages.edit'];
const ROW = { id: 1, key: 'about', name: 'About Us', group: 'Content pages', path: '/about-us', status: 'original', live: null, draft: null };
const PAGE = {
  key: 'about', name: 'About Us', group: 'Content pages', path: '/about-us', draft_token: 'none', status: 'original', live: null, draft: null,
  sections: [], changes: [], history: [], placeholders: ['{{SUPPORT_EMAIL}}'], uploads_ready: true, table_ready: true,
};
/** Two sections as the server names them: the top banner and a legal text with one heading. */
const SECTIONS = () => [
  {
    id: 'hero_section', label: 'Top banner', description: 'The picture and words across the top of the page.', heading: 'About Us', type: 'hero_copy', locked: false,
    switch: { path: 'sections/hero_section/enabled', value: true, current: true, start: true, edited: false },
    fields: [
      { path: 'sections/hero_section/data/title', label: 'Title', kind: 'text', format: 'text', value: 'About Us', current: 'About Us', start: 'About Us', edited: false, required: true, max: 80, locked: false, lock_reason: null } as Record<string, unknown> & { path: string },
    ],
  },
  {
    id: 'article_section', label: 'Page text', description: 'The page’s text: its headings, paragraphs and lists.', heading: '', type: '', locked: false,
    switch: { path: 'sections/article_section/enabled', value: true, current: true, start: true, edited: false },
    fields: [
      { path: 'sections/article_section/data/blocks/0/text', label: 'Heading', group: '1. About', kind: 'text', format: 'text', value: '1. About', current: '1. About', start: '1. About', edited: false, required: true, max: 80, locked: false, lock_reason: null },
      { path: 'sections/article_section/data/blocks/1/text', label: 'Paragraph 1', group: '1. About', kind: 'text', format: 'html', value: '<p>We connect <strong>dog owners</strong>.</p>', current: '<p>We connect <strong>dog owners</strong>.</p>', start: '<p>We connect <strong>dog owners</strong>.</p>', edited: false, required: true, max: 20000, locked: false, lock_reason: null },
    ],
  },
];
let list: Record<string, unknown>;
let page: Record<string, unknown>;

beforeEach(() => {
  list = { rows: [ROW], total: 1, page: 1, per_page: 25, total_pages: 1, content_ready: true, uploads_ready: true, table_ready: true };
  page = PAGE;
  localStorage.setItem('sniff-admin-token', 't');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator', permissions: PERMISSIONS }));
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = String(input).replace(/^.*\/api/, '');
    const data = path.startsWith('/auth/me')
      ? { user: { id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator' }, permissions: PERMISSIONS }
      : path.startsWith('/pages/about')
        ? page
        : list;
    return new Response(JSON.stringify({ success: '1', message: '', data }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const mount = (at: string) => {
  const router = createMemoryRouter(
    [
      { path: '/marketing/pages', element: <AppPagesPage /> },
      { path: '/marketing/pages/:key', element: <AppPageDetailPage /> },
    ],
    { initialEntries: [at] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
};

describe('Pages', () => {
  it('the list says plainly when the pages cannot be read and when changes cannot be saved yet', async () => {
    list = { ...list, content_ready: false, table_ready: false };
    mount('/marketing/pages');
    expect(await screen.findByText(/The Page manager can’t read the app’s pages yet\. Ask a developer to set LIVE_BACKEND_BASE_URL to the app server’s address\./)).toBeInTheDocument();
    expect(screen.getByText(/Changes can’t be saved yet: the Page manager’s table is not set up on this database\./)).toBeInTheDocument();
    expect(screen.queryByText(/APP_CONTENT_DIR/)).not.toBeInTheDocument();
    // P1.5: the notice names the SQL that adds the page builder's columns to dtm_page; the old table is gone.
    expect(screen.getAllByText(/sniff-node\/scripts\/page-builder-tables-2026-12-09\.sql/).length).toBe(1);
    expect(screen.queryByText(/app-page-content-table/)).not.toBeInTheDocument();
  });

  it('the list shows neither notice when the server is ready', async () => {
    mount('/marketing/pages');
    expect(await screen.findByText('About Us')).toBeInTheDocument();
    // Called "Pages" (owner, 8 Dec 2026: "App pages rename to pages"), at /marketing/pages.
    expect(screen.getByRole('heading', { level: 1, name: 'Pages' })).toBeInTheDocument();
    expect(document.title).toBe('Pages · SniffSpace Admin');
    expect(screen.getByRole('link', { name: 'About Us' })).toHaveAttribute('href', '/marketing/pages/about');
    expect(screen.queryByText(/can’t read the app’s pages/)).not.toBeInTheDocument();
    expect(screen.queryByText(/table is not set up/)).not.toBeInTheDocument();
  });

  it('before the table exists a page opens to read: the notice says why, and nothing offers a change', async () => {
    page = { ...PAGE, table_ready: false };
    mount('/marketing/pages/about');
    expect(await screen.findByText(/Changes can’t be saved yet: the Page manager’s table is not set up on this database\./)).toBeInTheDocument();
    // P1.5: the notice names the SQL that adds the page builder's columns to dtm_page; the old table is gone.
    expect(screen.getAllByText(/sniff-node\/scripts\/page-builder-tables-2026-12-09\.sql/).length).toBe(1);
    expect(screen.queryByText(/app-page-content-table/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Edit/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Publish|Restore|Discard/ })).not.toBeInTheDocument();
  });

  it('a formatted change is shown formatted, and what the app cannot show is taken out', async () => {
    page = {
      ...PAGE,
      status: 'draft',
      draft_token: '2.1',
      draft: { version: 2, revision: 1, note: '', edit_count: 1, stale_count: 0, updated_by_name: 'A', updated_date: '2026-12-08 10:00:00' },
      changes: [
        { path: 'sections/body/data/blocks/0/text', section: 'Body', label: 'Paragraph 1', kind: 'text', format: 'html', from: '<p>Old words</p>', to: '<p>New <strong>bold</strong> words<img src="x" onerror="window.__xss=1"><script>window.__xss=2</script> <a href="javascript:alert(1)">bad</a></p>' },
        { path: 'sections/hero/data/title', section: 'Hero', label: 'Title', kind: 'text', format: 'text', from: 'About Us', to: '<b>not a tag here</b>' },
      ],
    };
    mount('/marketing/pages/about');
    const bold = await screen.findByText('bold');
    expect(bold.tagName).toBe('STRONG');
    expect(screen.getByText('Old words').tagName).toBe('P');
    const list = bold.closest('ol') as HTMLElement;
    expect(list.querySelector('img, script')).toBeNull();
    expect(screen.getByText('bad').getAttribute('href')).toBeNull();
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
    expect(screen.getByText('<b>not a tag here</b>')).toBeInTheDocument();
  });
  it('a page opens on the page drawn as the app lays it out: each section by its name, a legal text as a document; nothing can be chosen here', async () => {
    page = { ...PAGE, page_fields: [], picture_base: null, sections: SECTIONS() };
    mount('/marketing/pages/about');
    expect(await screen.findByRole('region', { name: 'Top banner' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Page content' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: 'Page text' })).toBeInTheDocument();
    expect(screen.getByText('About Us', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('1. About', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('dog owners').tagName).toBe('STRONG');
    expect(screen.queryByText('Hidden in the app')).not.toBeInTheDocument();
    // The view page only shows: no part of the page is a button to choose.
    expect(screen.queryByRole('button', { name: 'Title' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Phone' }));
    expect(screen.getByRole('button', { name: 'Phone' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: 'Edit page' })).toHaveAttribute('href', '/marketing/pages/about/edit');
    await userEvent.click(screen.getByRole('tab', { name: /History/ }));
    expect(within(screen.getByRole('tabpanel')).getByText('The original words')).toBeInTheDocument();
  });

  it('with a draft waiting: it opens on the changes to publish, saying which cards were added or moved; the content shows the draft, and what the app shows now on request', async () => {
    const sections = SECTIONS();
    const title = sections[0]!.fields[0]!;
    Object.assign(title, { draft: 'About Sniffspace', start: 'About Sniffspace', edited: true });
    page = {
      ...PAGE, page_fields: [], picture_base: null, sections, status: 'draft', draft_token: '2.1',
      draft: { version: 2, revision: 1, note: 'New title', edit_count: 2, stale_count: 0, updated_by_name: 'A', updated_date: '2026-12-08 10:00:00' },
      changes: [
        { path: title.path, section: 'Top banner', label: 'Title', kind: 'text', format: 'text', from: 'About Us', to: 'About Sniffspace' },
        { path: 'sections/value_section/data/cards', section: 'Vision and mission', label: 'Card 3 (Values)', kind: 'text', change: 'added', from: '', to: 'Values' },
        { path: 'sections/value_section/data/cards', section: 'Vision and mission', label: 'Card 2 (Mission)', kind: 'text', change: 'moved', from: 'Position 2', to: 'Position 1' },
      ],
    };
    mount('/marketing/pages/about');
    expect(await screen.findByRole('tab', { name: /Changes to publish/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('3 changes to publish')).toBeInTheDocument();
    expect(screen.getByText('Card 3 (Values) (added)')).toBeInTheDocument();
    expect(screen.getByText('(not there)')).toBeInTheDocument();
    expect(screen.getByText('Card 2 (Mission) (moved)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Page content' }));
    expect(screen.getByRole('button', { name: 'With the draft' })).toHaveAttribute('aria-pressed', 'true');
    const changed = screen.getByText('About Sniffspace', { selector: 'p' });
    expect(changed.parentElement).toHaveTextContent('Changed: About Sniffspace');
    await userEvent.click(screen.getByRole('button', { name: 'In the app now' }));
    expect(screen.getByText('About Us', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText('About Sniffspace', { selector: 'p' })).not.toBeInTheDocument();
    expect(screen.queryByText('Changed:')).not.toBeInTheDocument();
  });
  it('a page shows the app’s own page in a frame: the draft by default when one waits, what the app shows now on request, on a computer or a phone', async () => {
    const live = 'http://localhost:8081/about-us';
    const drafted = `${live}?page_preview=778f80810b23e8b44190f421381d5917`;
    page = {
      ...PAGE, page_fields: [], picture_base: null, sections: SECTIONS(), status: 'draft', draft_token: '2.1',
      draft: { version: 2, revision: 1, note: '', edit_count: 1, stale_count: 0, updated_by_name: 'A', updated_date: '2026-12-08 10:00:00' },
      changes: [], preview: { app_url: live, draft_url: drafted, ticket: '778f80810b23e8b44190f421381d5917' },
    };
    mount('/marketing/pages/about');
    await userEvent.click(await screen.findByRole('tab', { name: 'Page content' }));
    const frame = screen.getByTitle('About Us with the draft, on a computer');
    expect(frame.tagName).toBe('IFRAME');
    // The frame shows the page alone (no site header or footer); the address bar and the link give the whole page.
    expect(frame).toHaveAttribute('src', `${drafted}&page_frame=1`);
    // The app's own page, not the admin's drawing of it.
    expect(screen.queryByRole('region', { name: 'Top banner' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open in a new tab/ })).toHaveAttribute('href', drafted);
    expect(screen.getByRole('link', { name: /Open in a new tab/ })).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: /Open in a new tab/ })).toHaveAttribute('rel', 'noopener noreferrer');
    await userEvent.click(screen.getByRole('button', { name: 'In the app now' }));
    expect(screen.getByTitle('About Us as the app shows it now, on a computer')).toHaveAttribute('src', `${live}?page_frame=1`);
    await userEvent.click(screen.getByRole('button', { name: 'Phone' }));
    const phone = screen.getByTitle('About Us as the app shows it now, on a phone');
    expect(phone).toHaveStyle({ width: '390px' });
    // The page's address opens the page in the app.
    expect(screen.getByRole('link', { name: '/about-us' })).toHaveAttribute('href', live);
  });

  it('without the app’s address the page is drawn by the admin, and says how to see the app’s own page', async () => {
    page = { ...PAGE, page_fields: [], picture_base: null, sections: SECTIONS(), preview: { app_url: null, draft_url: null, ticket: null } };
    mount('/marketing/pages/about');
    expect(await screen.findByRole('region', { name: 'Top banner' })).toBeInTheDocument();
    expect(screen.getByText(/FRONTEND_BASE_URL/)).toBeInTheDocument();
    expect(screen.queryByTitle(/on a computer/)).not.toBeInTheDocument();
  });
});
