import { describe, expect, it } from 'vitest';
import type { AppPage, AppPageListField } from '@/modules/app-pages/api';
import {
  blankBlock,
  blankEntry,
  convertBlock,
  copyOf,
  htmlToParagraphs,
  htmlToPoints,
  insertAfter,
  moveEntry,
  pointsToHtml,
  removeEntry,
  withIds,
  withoutIds,
} from '@/modules/app-pages/listOps';
import type { LocalBlock, LocalEntry } from '@/modules/app-pages/listOps';
import { editsOf, isChanged, problemsOf, selectionOfPath, startOf, currentOf, pictureSrc } from '@/modules/app-pages/pageParts';

/* Pages builder (owner, 8 Dec 2026: all of a page's content can be changed, not only its titles) - the
   rules behind the screen, with no screen: what the builder starts from, how a card, row, step or block
   is added, copied, moved and deleted, what is sent as the draft, and which problems are named before
   anything is sent. */
const CARDS = 'sections/value_section/data/cards';
const ROWS = 'sections/story_rows_section/data/rows';
const BODY = 'sections/intro_section/data/body';
const BLOCKS = 'sections/article_section/data/blocks';
const TITLE = 'sections/value_section/data/title';
const shown = <T,>(value: T, start: T = value) => ({ value, current: value, start, edited: value !== start });
const cards: AppPageListField = {
  path: CARDS, label: 'Cards', kind: 'list', entry: 'Card', of: 'object', fixed: false, min: 1, max: 24, locked: false, lock_reason: null, edited: false,
  keys: [
    { key: 'title', kind: 'text', format: 'text', label: 'Title', required: true, max: 80 },
    { key: 'body', kind: 'text', format: 'html', label: 'Text', required: true, max: 20000 },
  ],
  value: [{ origin: 0, title: 'Vision', body: '<p>To create parks.</p>' }, { origin: 1, title: 'Mission', body: '<p>To connect dogs.</p>' }],
};
const rows: AppPageListField = {
  path: ROWS, label: 'Rows', kind: 'list', entry: 'Row', of: 'object', fixed: false, min: 1, max: 24, locked: false, lock_reason: null, edited: false,
  keys: [
    { key: 'number', kind: 'number', label: 'Number', required: true },
    { key: 'title', kind: 'text', format: 'text', label: 'Title', required: true, max: 80 },
    { key: 'image', kind: 'picture', label: 'Picture', required: true },
    { key: 'icon', kind: 'icon', label: 'Icon', required: true, options: ['paw-icon', 'safe-icon'] },
    { key: 'body', kind: 'paragraphs', format: 'html', label: 'Paragraphs', required: true, max: 20 },
    { key: 'link_url', kind: 'link', label: 'Link address', required: false, max: 500 },
  ],
  value: [{ origin: 0, title: 'Myth', image: 'about-myth.webp', icon: 'safe-icon', body: ['<p>One.</p>', '<p>Two.</p>'], link_url: '/faq' }],
};
const body: AppPageListField = {
  path: BODY, label: 'Paragraphs', kind: 'list', entry: 'Paragraph', of: 'text', fixed: false, min: 1, max: 20, locked: false, lock_reason: null, edited: false,
  value: ['<p>First.</p>', '<p>Second.</p>'],
};
const blocks: AppPageListField = {
  path: BLOCKS, label: 'Text', kind: 'list', entry: 'Block', of: 'block', fixed: false, min: 1, max: 1000, locked: false, lock_reason: null, edited: false,
  value: [{ type: 'heading', text: '1. About' }, { type: 'paragraph', html: '<p>Words.</p>' }, { type: 'bullets', items: [{ html: '<p>One</p>', children: ['<p>Sub</p>'] }] }],
};
const PAGE = (): AppPage => ({
  key: 'about', name: 'About Us', group: 'Content pages', path: '/about-us', draft_token: 'none', status: 'original', live: null, draft: null,
  page_fields: [{ path: 'page/mobile_header_title', label: "Title in the phone's top bar", kind: 'text', format: 'text', required: true, max: 80, locked: false, lock_reason: null, ...shown('About') }],
  sections: [
    {
      id: 'value_section', label: 'Vision and mission', heading: '', type: '', locked: false,
      switch: { path: 'sections/value_section/enabled', ...shown(true) },
      fields: [{ path: TITLE, label: 'Title', kind: 'text', format: 'text', required: true, max: 80, locked: false, lock_reason: null, ...shown('Our values') }, structuredClone(cards)],
    },
    { id: 'story_rows_section', label: 'Our story', heading: '', type: '', locked: false, switch: { path: 'sections/story_rows_section/enabled', ...shown(true) }, fields: [structuredClone(rows)] },
    { id: 'intro_section', label: 'Introduction', heading: '', type: '', locked: false, switch: { path: 'sections/intro_section/enabled', ...shown(true) }, fields: [structuredClone(body)] },
    { id: 'article_section', label: 'Page text', heading: '', type: '', locked: false, switch: { path: 'sections/article_section/enabled', ...shown(true) }, fields: [structuredClone(blocks)] },
  ],
  changes: [], history: [], placeholders: [], uploads_ready: true, table_ready: true, picture_base: 'https://app.test/media/app-images/',
});

describe('the builder starts from the right content', () => {
  it('gives every entry of a list an id that stays with it, and starts a list from the draft, else from what the app shows, else from the page file', () => {
    const page = PAGE();
    const list = page.sections[0]!.fields[1] as AppPageListField;
    list.current = [{ origin: 1, title: 'Mission', body: '<p>To connect dogs.</p>' }];
    expect((startOf(page)[CARDS] as LocalEntry[]).map((e) => [e._id, e.title])).toEqual([[`${CARDS}#0`, 'Mission']]);
    expect((currentOf(page)[CARDS] as LocalEntry[]).map((e) => e.title)).toEqual(['Mission']);
    list.start = [{ origin: 0, title: 'Vision 2', body: '<p>x</p>' }, { origin: 1, title: 'Mission', body: '<p>y</p>' }];
    expect((startOf(page)[CARDS] as LocalEntry[]).map((e) => e.title)).toEqual(['Vision 2', 'Mission']);
    // The view of what the app shows never shows the draft.
    expect((currentOf(page)[CARDS] as LocalEntry[]).map((e) => e.title)).toEqual(['Mission']);
    expect(startOf(page)[BODY]).toEqual(['<p>First.</p>', '<p>Second.</p>']);
    expect(startOf(page)['page/mobile_header_title']).toBe('About');
    expect(startOf(page)['sections/value_section/enabled']).toBe(true);
  });

  it('builds a picture address from the pictures folder and the name, and never from a name that climbs out', () => {
    expect(pictureSrc('https://app.test/media/app-images/', 'pages/about us-1.webp')).toBe('https://app.test/media/app-images/pages/about%20us-1.webp');
    expect(pictureSrc('https://app.test/media/app-images/', '../secret.png')).toBeNull();
    expect(pictureSrc(null, 'a.webp')).toBeNull();
    expect(pictureSrc('https://app.test/media/app-images/', '')).toBeNull();
  });
});

describe('adding, copying, moving and deleting', () => {
  const list = () => withIds(cards, cards.value) as LocalEntry[];

  it('adds an empty entry after the chosen one: its words are empty, and it keeps the picture, icon and place in the page file of the one before it', () => {
    const source = (withIds(rows, rows.value) as LocalEntry[])[0]!;
    const added = blankEntry(rows, source);
    expect(added).toMatchObject({ origin: 0, title: '', image: 'about-myth.webp', icon: 'safe-icon', body: [], link_url: '' });
    expect('number' in added).toBe(false);
    expect(added._id).not.toBe(source._id);
    const out = insertAfter(list(), `${CARDS}#0`, blankEntry(cards, list()[0]!));
    expect(out.map((e) => e.title)).toEqual(['Vision', '', 'Mission']);
    // With nothing chosen it goes last.
    expect(insertAfter(list(), null, blankEntry(cards, list()[1]!)).map((e) => e.title)).toEqual(['Vision', 'Mission', '']);
  });

  it('copies an entry with all its content under a new id, right after it', () => {
    const copy = copyOf(list()[0]!);
    expect(copy).toMatchObject({ origin: 0, title: 'Vision', body: '<p>To create parks.</p>' });
    expect(copy._id).not.toBe(`${CARDS}#0`);
    const withPoints = copyOf({ _id: 'a', type: 'bullets', items: [{ html: '<p>One</p>', children: ['<p>Sub</p>'] }] } as LocalBlock) as LocalBlock & { items: { html: string; children: string[] }[] };
    withPoints.items[0]!.children.push('<p>Changed</p>');
    // A copy shares nothing with its source.
    expect((blocks.value[2] as { items: { children: string[] }[] }).items[0]!.children).toEqual(['<p>Sub</p>']);
  });

  it('moves an entry one place up or down and stops at either end; deletes by id; never changes the list it was given', () => {
    const start = list();
    expect(moveEntry(start, `${CARDS}#1`, -1).map((e) => e.title)).toEqual(['Mission', 'Vision']);
    expect(moveEntry(start, `${CARDS}#0`, 1).map((e) => e.title)).toEqual(['Mission', 'Vision']);
    expect(moveEntry(start, `${CARDS}#0`, -1)).toBe(start);
    expect(moveEntry(start, `${CARDS}#1`, 1)).toBe(start);
    expect(moveEntry(start, 'gone', 1)).toBe(start);
    expect(removeEntry(start, `${CARDS}#0`).map((e) => e.title)).toEqual(['Mission']);
    expect(start.map((e) => e.title)).toEqual(['Vision', 'Mission']);
  });

  it('starts a new block empty, and changes a block to another kind without losing its words', () => {
    expect(blankBlock('heading')).toMatchObject({ type: 'heading', text: '' });
    expect(blankBlock('paragraph')).toMatchObject({ type: 'paragraph', html: '' });
    expect(blankBlock('ordered_list')).toMatchObject({ type: 'ordered_list', items: [{ html: '', children: [] }] });
    const paragraph = { _id: 'p', type: 'paragraph', html: '<p>Keep <strong>these</strong> words &amp; more.</p>' } as LocalBlock;
    expect(convertBlock(paragraph, 'heading')).toEqual({ _id: 'p', type: 'heading', text: 'Keep these words & more.' });
    expect(convertBlock(paragraph, 'bullets')).toEqual({ _id: 'p', type: 'bullets', items: [{ html: '<p>Keep <strong>these</strong> words &amp; more.</p>', children: [] }] });
    const heading = { _id: 'h', type: 'heading', text: '5 < 6 & "more"' } as LocalBlock;
    expect(convertBlock(heading, 'paragraph')).toEqual({ _id: 'h', type: 'paragraph', html: '<p>5 &lt; 6 &amp; "more"</p>' });
    const points = { _id: 'l', type: 'bullets', items: [{ html: '<p>One</p>', children: ['<p>Sub</p>'] }, { html: '<p>Two</p>', children: [] }] } as LocalBlock;
    expect(convertBlock(points, 'ordered_list')).toEqual({ ...points, type: 'ordered_list' });
    expect(convertBlock(points, 'paragraph')).toEqual({ _id: 'l', type: 'paragraph', html: '<p>One</p><p>Sub</p><p>Two</p>' });
    expect(convertBlock(points, 'heading')).toEqual({ _id: 'l', type: 'heading', text: 'One Sub Two' });
    expect(convertBlock(points, 'bullets')).toBe(points);
  });
});

describe('a list as one piece of writing', () => {
  it('writes a list of points as a list for the editor and reads the editor back into points and sub-points', () => {
    const items = [{ html: '<p>One <strong>bold</strong></p>', children: ['<p>Sub A</p>', '<p>Sub B</p>'] }, { html: '<p>Two</p>', children: [] }];
    const html = pointsToHtml(items, false);
    expect(html).toBe('<ul><li><p>One <strong>bold</strong></p><ul><li><p>Sub A</p></li><li><p>Sub B</p></li></ul></li><li><p>Two</p></li></ul>');
    expect(htmlToPoints(html)).toEqual(items);
    expect(pointsToHtml(items, true).startsWith('<ol>')).toBe(true);
  });

  it('reads whatever the editor holds as points: a deeper level joins the sub-points, loose paragraphs become points, empty points are dropped', () => {
    expect(htmlToPoints('<ul><li><p>One</p><ul><li><p>Sub</p><ul><li><p>Deeper</p></li></ul></li></ul></li></ul>')).toEqual([{ html: '<p>One</p>', children: ['<p>Sub</p>', '<p>Deeper</p>'] }]);
    expect(htmlToPoints('<p>Loose</p><ol><li><p>In a list</p></li><li><p></p></li></ol>')).toEqual([{ html: '<p>Loose</p>', children: [] }, { html: '<p>In a list</p>', children: [] }]);
    expect(htmlToPoints('<ul><li>Bare words</li></ul>')).toEqual([{ html: '<p>Bare words</p>', children: [] }]);
    expect(htmlToPoints('')).toEqual([]);
    expect(htmlToPoints('<ul><li><p>Safe</p><img src=x onerror="window.__xss=1"></li></ul>')).toEqual([{ html: '<p>Safe</p>', children: [] }]);
  });

  it('reads the paragraphs of one piece of writing, one entry each, without the empty ones', () => {
    expect(htmlToParagraphs('<p>First.</p><p></p><p>Second <em>one</em>.</p><p><br></p>')).toEqual(['<p>First.</p>', '<p>Second <em>one</em>.</p>']);
    expect(htmlToParagraphs('<p>Words</p><ul><li><p>a point</p></li></ul>')).toEqual(['<p>Words</p>', '<ul><li><p>a point</p></li></ul>']);
    expect(htmlToParagraphs('')).toEqual([]);
  });
});

describe('what is sent as the draft', () => {
  it('sends nothing for a page opened and left as it is - not even its long lists', () => {
    const page = PAGE();
    expect(editsOf(page, startOf(page))).toEqual([]);
  });

  it('sends a changed list whole, without the builder ids, and each changed word or switch by its own path', () => {
    const page = PAGE();
    const values = startOf(page);
    const list = values[CARDS] as LocalEntry[];
    values[CARDS] = insertAfter(moveEntry(list, `${CARDS}#1`, -1), null, { ...copyOf(list[0]!), title: 'Values' });
    values[TITLE] = 'What we value';
    values['sections/intro_section/enabled'] = false;
    values['page/mobile_header_title'] = 'About us';
    values[BODY] = ['<p>First.</p>'];
    expect(isChanged(values[CARDS], startOf(page)[CARDS])).toBe(true);
    expect(isChanged(values[ROWS], startOf(page)[ROWS])).toBe(false);
    expect(editsOf(page, values)).toEqual([
      { path: 'page/mobile_header_title', value: 'About us' },
      { path: TITLE, value: 'What we value' },
      { path: CARDS, value: [{ origin: 1, title: 'Mission', body: '<p>To connect dogs.</p>' }, { origin: 0, title: 'Vision', body: '<p>To create parks.</p>' }, { origin: 0, title: 'Values', body: '<p>To create parks.</p>' }] },
      { path: 'sections/intro_section/enabled', value: false },
      { path: BODY, value: ['<p>First.</p>'] },
    ]);
    expect(withoutIds(values[CARDS] as LocalEntry[]).every((entry) => !('_id' in (entry as object)))).toBe(true);
  });

  it('never sends what is locked', () => {
    const page = PAGE();
    (page.sections[0]!.fields[1] as AppPageListField).locked = true;
    page.sections[2]!.locked = true;
    const values = startOf(page);
    values[CARDS] = [];
    values['sections/intro_section/enabled'] = false;
    expect(editsOf(page, values)).toEqual([]);
  });
});

describe('problems named before anything is sent', () => {
  it('names an empty list, a list over its limit, and each missing word where it is, in the words the server uses', () => {
    const page = PAGE();
    const values = startOf(page);
    values[CARDS] = [{ _id: 'a', origin: 0, title: ' ', body: '<p>Fine.</p>' }, { _id: 'b', origin: 1, title: 'Mission', body: '<p><br></p>' }];
    values[ROWS] = [{ _id: 'r', origin: 0, title: 'Myth', image: 'about-myth.webp', icon: 'safe-icon', body: [], link_url: 'javascript:alert(1)' }];
    values[BODY] = [];
    values[BLOCKS] = [
      { _id: 'h', type: 'heading', text: '' },
      { _id: 'p', type: 'paragraph', html: '' },
      { _id: 'l', type: 'bullets', items: [] },
      { _id: 'm', type: 'ordered_list', items: [{ html: '<p>One</p>', children: [] }, { html: '', children: [] }] },
    ] as LocalBlock[];
    values[TITLE] = '';
    values['page/mobile_header_title'] = '';
    expect(problemsOf(page, values)).toEqual({
      'page/mobile_header_title': "Please enter the title in the phone's top bar.",
      [TITLE]: 'Please enter the title. To hide it, switch its section off instead.',
      [`${CARDS}/0/title`]: 'Please enter the title, or delete the card.',
      [`${CARDS}/1/body`]: 'Please enter the text, or delete the card.',
      [`${ROWS}/0/body`]: 'Keep at least one paragraph, or delete the row.',
      [`${ROWS}/0/link_url`]: 'A link address must start with https://, http://, mailto:, tel: or / (a page of this site).',
      [BODY]: 'Keep at least one paragraph. To hide the paragraphs, switch the section off instead.',
      [`${BLOCKS}/0`]: 'Please enter the heading, or delete the block.',
      [`${BLOCKS}/1`]: 'Please enter the paragraph, or delete the block.',
      [`${BLOCKS}/2`]: 'Keep at least one point in the list, or delete the list.',
      [`${BLOCKS}/3/items/1`]: 'Please enter the point, or delete it.',
    });
    values[CARDS] = [];
    expect(problemsOf(page, values)[CARDS]).toBe('Keep at least one card. To hide the cards, switch the section off instead.');
    values[CARDS] = Array.from({ length: 25 }, (_, i) => ({ _id: `c${i}`, origin: 0, title: 'T', body: '<p>B</p>' }));
    expect(problemsOf(page, values)[CARDS]).toBe('There can be up to 24 cards.');
    values[CARDS] = Array.from({ length: 24 }, (_, i) => ({ _id: `c${i}`, origin: 0, title: 'T', body: '<p>B</p>' }));
    expect(problemsOf(page, values)[CARDS]).toBeUndefined();
  });

  it('checks only what was changed: a page left as it is has no problems, whatever its file holds', () => {
    const page = PAGE();
    (page.sections[0]!.fields[1] as AppPageListField).value = [{ origin: 0, title: '', body: '' }];
    expect(problemsOf(page, startOf(page))).toEqual({});
  });

  it('finds the part of the page a problem belongs to, so the builder can open it', () => {
    const page = PAGE();
    const values = startOf(page);
    expect(selectionOfPath(page, values, `${CARDS}/1/title`)).toEqual({ kind: 'entry', section: 'value_section', path: CARDS, id: `${CARDS}#1` });
    expect(selectionOfPath(page, values, `${BLOCKS}/2/items/0`)).toEqual({ kind: 'entry', section: 'article_section', path: BLOCKS, id: `${BLOCKS}#2` });
    expect(selectionOfPath(page, values, CARDS)).toEqual({ kind: 'section', section: 'value_section' });
    expect(selectionOfPath(page, values, `${CARDS}/9/title`)).toEqual({ kind: 'section', section: 'value_section' });
    expect(selectionOfPath(page, values, BODY)).toEqual({ kind: 'field', section: 'intro_section', path: BODY });
    expect(selectionOfPath(page, values, `${BODY}/1`)).toEqual({ kind: 'field', section: 'intro_section', path: BODY });
    expect(selectionOfPath(page, values, TITLE)).toEqual({ kind: 'field', section: 'value_section', path: TITLE });
    expect(selectionOfPath(page, values, 'sections/intro_section/enabled')).toEqual({ kind: 'section', section: 'intro_section' });
    expect(selectionOfPath(page, values, 'page/mobile_header_title')).toEqual({ kind: 'field', section: '', path: 'page/mobile_header_title' });
    expect(selectionOfPath(page, values, 'note')).toEqual({ kind: 'page' });
    expect(selectionOfPath(page, values, 'sections/gone/data/title')).toBeNull();
  });
});
