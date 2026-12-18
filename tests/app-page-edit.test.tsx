import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import AppPageEditPage from '@/modules/app-pages/AppPageEditPage';
import studio from '@/modules/builder/Studio.module.css';
import { AuthProvider } from '@/context/AuthContext';

/* Pages builder (owner, 8 Dec 2026: all of a page's content can be changed, the way a page builder works).
   The page is drawn as the app lays it out; choosing a part - on the page or in Layers - opens its form in
   the side panel, and the page shows each change straight away. Cards and a legal text's blocks are added,
   copied, moved and deleted there. Everything is kept as one draft: Save draft stays in the builder,
   Publish saves first and then asks. A problem is named under its own box, which is opened for it. */
const TITLE = 'sections/hero_section/data/title';
const DESCRIPTION = 'sections/hero_section/data/description';
const KICKER = 'sections/hero_section/data/kicker';
const BANNER = 'sections/hero_section/data/desktop_background_image';
const SWITCH = 'sections/hero_section/enabled';
const CARDS = 'sections/value_section/data/cards';
const BLOCKS = 'sections/article_section/data/blocks';
const shown = <T,>(value: T, extra: Record<string, unknown> = {}) => ({ value, current: value, start: value, edited: false, ...extra });
const CARD_KEYS = [
  { key: 'title', kind: 'text', format: 'text', label: 'Title', required: true, max: 80 },
  { key: 'body', kind: 'text', format: 'html', label: 'Text', required: true, max: 20000 },
  { key: 'image', kind: 'picture', label: 'Picture', required: true },
];
const PAGE_OF = () => ({
  key: 'about', name: 'About Us', group: 'Content pages', path: '/about-us', draft_token: '2.1', status: 'draft', live: null,
  draft: { version: 2, revision: 1, note: 'Old note', edit_count: 1, stale_count: 0, updated_by_name: 'A', updated_date: '2026-12-08 10:00:00' },
  page_fields: [{ path: 'page/mobile_header_title', label: "Title in the phone's top bar", kind: 'text', format: 'text', required: true, max: 80, locked: false, lock_reason: null, ...shown('About') }],
  sections: [
    {
      id: 'hero_section', label: 'Top banner', description: 'The picture and words across the top of the page.', heading: 'About Us', type: 'hero', locked: false,
      switch: { path: SWITCH, ...shown(true) },
      fields: [
        { path: KICKER, label: 'Line above the title', kind: 'text', format: 'text', required: false, max: 80, locked: true, lock_reason: 'This line is built into the app.', ...shown('Safe') },
        { path: TITLE, label: 'Title', kind: 'text', format: 'text', required: true, max: 80, locked: false, lock_reason: null, ...shown('About Us') },
        {
          path: DESCRIPTION, label: 'Description', kind: 'text', format: 'html', multiline: true, required: true, max: 20000, locked: false, lock_reason: null,
          ...shown('<p>Discover the story.</p>', { draft: '<p>Discover <strong>our</strong> story.<img src="x" onerror="window.__xss=1"></p>', start: '<p>Discover <strong>our</strong> story.<img src="x" onerror="window.__xss=1"></p>', edited: true }),
        },
        { path: BANNER, label: 'Background picture (computers)', kind: 'picture', required: true, locked: false, lock_reason: null, url: 'https://app.test/p/banner.webp', current_url: 'https://app.test/p/banner.webp', ...shown('banner.webp') },
      ],
    },
    {
      id: 'value_section', label: 'Vision and mission', heading: '', type: '', locked: false,
      switch: { path: 'sections/value_section/enabled', ...shown(true) },
      fields: [
        {
          path: CARDS, label: 'Cards', kind: 'list', entry: 'Card', of: 'object', fixed: false, min: 1, max: 24, keys: CARD_KEYS, locked: false, lock_reason: null, edited: false,
          value: [{ origin: 0, title: 'Vision', body: '<p>To create parks.</p>', image: 'vision.webp' }, { origin: 1, title: 'Mission', body: '<p>To connect dogs.</p>', image: 'mission.webp' }],
        },
      ],
    },
    {
      id: 'article_section', label: 'Page text', heading: '', type: '', locked: false,
      switch: { path: 'sections/article_section/enabled', ...shown(true) },
      fields: [
        {
          path: BLOCKS, label: 'Text', kind: 'list', entry: 'Block', of: 'block', fixed: false, min: 1, max: 1000, locked: false, lock_reason: null, edited: false,
          value: [{ type: 'heading', text: '1. About' }, { type: 'paragraph', html: '<p>We connect <strong>dog owners</strong>.</p>' }, { type: 'bullets', items: [{ html: '<p>Safe</p>', children: [] }] }],
        },
      ],
    },
  ],
  changes: [{ path: DESCRIPTION, section: 'Top banner', label: 'Description', kind: 'text', format: 'html', from: '<p>Discover the story.</p>', to: '<p>Discover <strong>our</strong> story.</p>' }],
  history: [], placeholders: ['{{SUPPORT_EMAIL}}'], uploads_ready: true, table_ready: true, picture_base: 'https://app.test/p/',
});
const PERMISSIONS = ['pages.view', 'pages.edit'];
let calls: { method: string; path: string; body: unknown }[];
let page: ReturnType<typeof PAGE_OF> | Record<string, unknown>;
let saveAnswer: { status: number; body: unknown };

// The editor (ProseMirror) measures where the caret is; jsdom draws nothing, so its ranges have no
// boxes at all. Give them empty ones - the measurements are not what these tests check.
if (!Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}

beforeEach(() => {
  calls = [];
  page = PAGE_OF();
  saveAnswer = { status: 200, body: { success: '1', message: 'The draft was saved.', type: 'page_draft_saved', data: { draft_token: '2.2', edit_count: 2, cleaned: [] } } };
  localStorage.setItem('sniff-admin-token', 't');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator', permissions: PERMISSIONS }));
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^.*\/api/, '');
    const method = init?.method ?? 'GET';
    calls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (method === 'PUT') return json(saveAnswer.status, saveAnswer.body);
    if (method === 'POST' && path.endsWith('/publish')) {
      page = { ...page, draft_token: 'none', draft: null, changes: [], status: 'live', live: { version: 3, published_by_name: 'A', published_date: '2026-12-08 11:00:00' } };
      return json(200, { success: '1', message: 'Published.', type: 'page_published', data: { version: 3 } });
    }
    const data = path.startsWith('/auth/me') ? { user: { id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator' }, permissions: PERMISSIONS } : page;
    return json(200, { success: '1', message: '', data });
  });
});
afterEach(() => vi.unstubAllGlobals());

const mount = () => {
  const router = createMemoryRouter(
    [
      { path: '/marketing/pages/:key/edit', element: <AppPageEditPage /> },
      { path: '/marketing/pages/:key', element: <p>The page itself</p> },
    ],
    { initialEntries: ['/marketing/pages/about/edit'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
};
const saved = () => calls.filter((call) => call.method === 'PUT').map((call) => call.body as { draft_token: string; note: string; edits: { path: string; value: unknown }[] });
/** The form of the chosen part: the one tool open in the side panel. */
const properties = () => within(screen.getByRole('dialog'));
const layers = () => within(screen.getByRole('navigation', { name: 'Layers' }));
const canvasPart = (name: string | RegExp) => screen.getByRole('button', { name, pressed: false });
const opened = async () => screen.findByRole('heading', { level: 1, name: 'About Us' });

describe('Pages builder', () => {
  // The old stylesheet turned Layers into a drawer at 1100 px and below, so a tablet or a small laptop showed no layers at all.
  it('keeps Layers in the side panel at every width', async () => {
    mount();
    await opened();
    expect(screen.getByRole('navigation', { name: 'Layers' }).className).toBe(studio.sideBody);
  });

  it('opens on the page drawn as the app lays it out, starting from the draft; formatted words are cleaned; the page settings hold the note', async () => {
    mount();
    await opened();
    const our = screen.getByText('our');
    expect(our.tagName).toBe('STRONG');
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
    expect(document.querySelector('img[src="https://app.test/p/banner.webp"]')).not.toBeNull();
    expect(document.querySelector('img[src="https://app.test/p/mission.webp"]')).not.toBeNull();
    expect(screen.getByText('Vision')).toBeInTheDocument();
    expect(screen.getByText('1. About')).toBeInTheDocument();
    // The page opens with its Layers; nothing is being edited until a part is chosen.
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(layers().getByRole('button', { name: 'Page settings' }));
    expect(properties().getByRole('heading', { name: 'Page settings' })).toBeInTheDocument();
    expect(properties().getByRole('textbox', { name: 'Note for this draft' })).toHaveValue('Old note');
    expect(properties().getByRole('textbox', { name: "Title in the phone's top bar" })).toHaveValue('About');
    expect(layers().getByRole('switch', { name: 'Show Top banner in the app' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Draft saved');
  });

  it('a part chosen on the page opens in Properties; what is typed shows on the page at once; a locked part is shown, never offered', async () => {
    mount();
    await opened();
    await userEvent.click(canvasPart('Title'));
    const title = properties().getByRole('textbox', { name: 'Title' });
    expect(title).toHaveValue('About Us');
    await waitFor(() => expect(title).toHaveFocus());
    await userEvent.type(title, ' Team');
    expect(screen.getByText('About Us Team')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Unsaved changes');
    await userEvent.click(canvasPart('Line above the title'));
    expect(properties().queryByRole('textbox')).not.toBeInTheDocument();
    expect(properties().getByText('This line is built into the app.')).toBeInTheDocument();
  });

  it('Save draft sends every change from the page file - the draft’s own included - with the note and the draft it started from, and stays in the builder', async () => {
    const router = mount();
    await opened();
    await userEvent.click(canvasPart('Title'));
    const title = properties().getByRole('textbox', { name: 'Title' });
    await userEvent.clear(title);
    await userEvent.type(title, 'About Sniffspace');
    fireEvent.click(layers().getByRole('switch', { name: 'Show Top banner in the app' }));
    expect(screen.getAllByText('Hidden in the app').length).toBeGreaterThan(0);
    await userEvent.click(layers().getByRole('button', { name: 'Page settings' }));
    const note = properties().getByRole('textbox', { name: 'Note for this draft' });
    await userEvent.clear(note);
    await userEvent.type(note, 'New title');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toEqual({
      draft_token: '2.1',
      note: 'New title',
      edits: [
        { path: SWITCH, value: false },
        { path: TITLE, value: 'About Sniffspace' },
        { path: DESCRIPTION, value: '<p>Discover <strong>our</strong> story.<img src="x" onerror="window.__xss=1"></p>' },
      ],
    });
    expect(router.state.location.pathname).toBe('/marketing/pages/about/edit');
  });

  it('a card is copied, moved and deleted, and the list is sent whole, without the builder’s own ids', async () => {
    mount();
    await opened();
    await userEvent.click(canvasPart('Card 2: Mission'));
    expect(properties().getByRole('textbox', { name: 'Title' })).toHaveValue('Mission');
    expect(properties().getByRole('button', { name: 'Move down' })).toBeDisabled();
    await userEvent.click(properties().getByRole('button', { name: 'Duplicate' }));
    expect(properties().getByRole('heading', { name: 'Card 3: Mission' })).toBeInTheDocument();
    const copy = properties().getByRole('textbox', { name: 'Title' });
    await userEvent.clear(copy);
    await userEvent.type(copy, 'Values');
    await userEvent.click(properties().getByRole('button', { name: 'Move up' }));
    await userEvent.click(properties().getByRole('button', { name: 'Move up' }));
    expect(properties().getByRole('button', { name: 'Move up' })).toBeDisabled();
    expect(layers().getAllByRole('button', { name: /^Card \d/ }).map((button) => button.textContent)).toEqual(['Card 1: Values', 'Card 2: Vision', 'Card 3: Mission']);
    await userEvent.click(layers().getByRole('button', { name: 'Card 2: Vision' }));
    await userEvent.click(properties().getByRole('button', { name: 'Delete' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    expect(properties().getByRole('heading', { name: 'Card 2: Mission' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]!.edits.find((edit) => edit.path === CARDS)?.value).toEqual([
      { origin: 1, title: 'Values', body: '<p>To connect dogs.</p>', image: 'mission.webp' },
      { origin: 1, title: 'Mission', body: '<p>To connect dogs.</p>', image: 'mission.webp' },
    ]);
  });

  it('the last card can’t be deleted: the section is switched off instead', async () => {
    page = PAGE_OF();
    const cards = (page.sections as { fields: { value: unknown[] }[] }[])[1]!.fields[0]!;
    cards.value = cards.value.slice(0, 1);
    mount();
    await opened();
    await userEvent.click(canvasPart('Card 1: Vision'));
    expect(properties().getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(properties().getByText('Keep at least one card. To hide the cards, switch the section off instead.')).toBeInTheDocument();
  });

  it('a block of a legal text changes kind keeping its words, and a new block is added after it', async () => {
    mount();
    await opened();
    await userEvent.click(canvasPart('Heading: 1. About'));
    await userEvent.selectOptions(properties().getByRole('combobox', { name: 'Block type' }), 'paragraph');
    await userEvent.click(properties().getByRole('button', { name: 'Heading' }));
    const heading = properties().getByRole('textbox', { name: 'Heading' });
    await userEvent.type(heading, '2. Hosts');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]!.edits.find((edit) => edit.path === BLOCKS)?.value).toEqual([
      { type: 'paragraph', html: '<p>1. About</p>' },
      { type: 'heading', text: '2. Hosts' },
      { type: 'paragraph', html: '<p>We connect <strong>dog owners</strong>.</p>' },
      { type: 'bullets', items: [{ html: '<p>Safe</p>', children: [] }] },
    ]);
  });

  it('only one formatted-text editor is open at a time, so a page of hundreds of parts stays quick', async () => {
    mount();
    await opened();
    const editors = () => document.querySelectorAll('.ProseMirror').length;
    // A whole section lists its parts as buttons; it opens no editor of its own.
    await userEvent.click(screen.getByRole('button', { name: 'Section: Page text', pressed: false }));
    await waitFor(() => expect(properties().getByText('Text (3)')).toBeTruthy());
    expect(editors()).toBe(0);
    // Each of these edits formatted words: choosing it opens its editor and closes the one before.
    for (const part of ['Description', /^Paragraph: We connect/, /^Bullet list/]) {
      await userEvent.click(canvasPart(part));
      await waitFor(() => expect(editors()).toBe(1));
    }
    // Plain words need no editor, so none is left running.
    await userEvent.click(canvasPart('Heading: 1. About'));
    await waitFor(() => expect(editors()).toBe(0));
  });

  // BUG-3416: closing the form while it held the keyboard dropped the focus on the page body, so the
  // next Tab started again from the top of the admin.
  it('closing the form gives the keyboard back to the part that was chosen on the page', async () => {
    mount();
    await opened();
    await userEvent.click(canvasPart('Heading: 1. About'));
    await userEvent.click(properties().getByRole('button', { name: 'Back to canvas' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Heading: 1. About', pressed: true })));
  });

  it('choosing in Layers moves the keyboard into the form, even one with no box to type in, and closing it back to the row', async () => {
    mount();
    await opened();
    const row = layers().getByRole('button', { name: /^Page text/ });
    await userEvent.click(row);
    await waitFor(() => expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement));
    expect(screen.getByRole('button', { name: 'Section: Page text', pressed: true })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row).toHaveFocus();
  });

  it('a part chosen on the page that opens a box still puts the cursor in that box', async () => {
    mount();
    await opened();
    await userEvent.click(canvasPart('Heading: 1. About'));
    await waitFor(() => expect(document.activeElement).toBe(properties().getByRole('textbox', { name: 'Heading' })));
  });

  it('a part left empty is named under its own box before anything is sent: its part is opened and the box gets the focus', async () => {
    mount();
    await opened();
    await userEvent.click(canvasPart('Card 1: Vision'));
    await userEvent.clear(properties().getByRole('textbox', { name: 'Title' }));
    await userEvent.click(layers().getByRole('button', { name: 'Page settings' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(saved()).toHaveLength(0);
    expect(await properties().findByText('Please enter the title, or delete the card.')).toBeInTheDocument();
    const title = properties().getByRole('textbox', { name: 'Title' });
    expect(title).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.getByText(/1 part needs fixing before the draft can be saved/)).toBeInTheDocument();
    await userEvent.type(title, 'Vision');
    expect(properties().queryByText('Please enter the title, or delete the card.')).not.toBeInTheDocument();
  });

  it('a problem the server finds inside a list opens that entry with the message under its box', async () => {
    saveAnswer = { status: 400, body: { success: '0', message: 'Please check the highlighted fields.', type: 'validation', data: { field: `${CARDS}/1/title`, errors: { [`${CARDS}/1/title`]: 'Use {{SUPPORT_EMAIL}} as it is written.' } } } };
    mount();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await properties().findByText('Use {{SUPPORT_EMAIL}} as it is written.')).toBeInTheDocument();
    expect(properties().getByRole('heading', { name: 'Card 2: Mission' })).toBeInTheDocument();
    expect(properties().getByRole('textbox', { name: 'Title' })).toHaveAttribute('aria-invalid', 'true');
  });

  it('a draft someone else saved meanwhile (409) is said plainly; what was typed stays', async () => {
    saveAnswer = { status: 409, body: { success: '0', message: 'Someone else changed this page after you opened it. Open it again to see their changes, then make yours.', type: 'changed', data: null } };
    mount();
    await opened();
    await userEvent.click(canvasPart('Title'));
    await userEvent.type(properties().getByRole('textbox', { name: 'Title' }), '!');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText(/Someone else changed this page after you opened it\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open it again' })).toBeInTheDocument();
    expect(properties().getByRole('textbox', { name: 'Title' })).toHaveValue('About Us!');
  });

  it('Publish saves what is on the screen first, then asks, then publishes and stays in the editor', async () => {
    const router = mount();
    await opened();
    await userEvent.click(canvasPart('Title'));
    await userEvent.type(properties().getByRole('textbox', { name: 'Title' }), '!');
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(saved()).toHaveLength(1));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Publish “About Us”?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.path === '/pages/about/publish')).toBe(true));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(router.state.location.pathname).toBe('/marketing/pages/about/edit');
    expect(await screen.findByText('Published', { selector: '[role=status]' })).toBeInTheDocument();
  });

  it('before the table exists nothing can be changed: the page says why and offers no save', async () => {
    page = { ...PAGE_OF(), table_ready: false };
    mount();
    expect(await screen.findByText(/the Page manager’s table is not set up/)).toBeInTheDocument();
    // P1.5: the notice names the SQL that adds the page builder's columns to dtm_page; the old table is gone.
    expect(screen.getAllByText(/sniff-node\/scripts\/page-builder-tables-2026-12-09\.sql/).length).toBe(1);
    expect(screen.queryByText(/app-page-content-table/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument();
  });
});
