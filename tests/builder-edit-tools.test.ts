import { beforeEach, expect, it } from 'vitest';
import { typedPath } from '../src/modules/builder/typing';
import { dropLayer, dropSide } from '../src/modules/builder/relocate';
import { copyLayer, copyStyle, readLayer, readStyle } from '../src/modules/builder/layerClipboard';
import { checkPage, blockAt, refusedBlocks } from '../src/modules/builder/pageCheck';
import { forgetDraft, readDraft, writeDraft } from '../src/modules/builder/draftCopy';
import { ApiError } from '../src/lib/http';
import type { BuilderContent, Layer } from '../src/modules/builder/layers';
import type { Catalogue } from '../src/modules/builder/api';

const text = (id: string, value: string): Layer => ({ id, type: 'text', v: 1, props: { text: value } });
const heading = (id: string, value: string, level: number): Layer => ({ id, type: 'heading', v: 1, props: { text: value, level } });
const section = (id: string, blocks: Layer[]): Layer => ({ id, type: 'section', v: 1, blocks });
const page = (): BuilderContent => ({ sections: [section('one', [heading('h', 'Quiet park', 1), text('p', 'Creek')]), section('two', [text('q', 'Hours')])] });
const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  box: { label: 'Box', holds: true, versions: [1], fields: {} },
  heading: { label: 'Heading', holds: false, versions: [1], fields: { text: { label: 'the text', kind: 'text', max: 300, required: true } } },
  text: { label: 'Text', holds: false, versions: [1], fields: { text: { label: 'the text', kind: 'text', max: 5000, required: true } } },
  picture: { label: 'Picture', holds: false, versions: [1], fields: {
    src: { label: 'the picture', kind: 'picture', required: true },
    alt: { label: 'the alternative text', kind: 'text', required: true, unless: 'decorative' },
    href: { label: 'the link', kind: 'link' } } },
  gallery: { label: 'Gallery', holds: false, versions: [1], fields: {
    items: { label: 'the pictures', kind: 'items', fields: { src: { label: 'the picture', kind: 'picture', required: true }, alt: { label: 'the alternative text', kind: 'text' } } } } },
};
const holds = (type: string) => Boolean(catalogue[type]?.holds);

beforeEach(() => localStorage.clear());

it('names the one piece of text that changed, at any depth', () => {
  const before = page();
  const typed: BuilderContent = { sections: [before.sections[0]!, section('two', [text('q', 'Hours:')])] };
  expect(typedPath(before, typed)).toBe('.sections.1.blocks.0.props.text');
  expect(typedPath({ a: 'x' }, { a: 'x', b: 'y' })).toBe('.b');
  expect(typedPath({ b: 'y' }, {})).toBe('.b');
});

it('never treats a structural change, a switch or two edits as typing', () => {
  const before = page();
  expect(typedPath(before, before)).toBeNull();
  expect(typedPath(before, { sections: [before.sections[0]!] })).toBeNull();
  expect(typedPath({ level: 1 }, { level: 2 })).toBeNull();
  expect(typedPath({ on: true }, { on: false })).toBeNull();
  expect(typedPath({ a: 'x', b: 'y' }, { a: 'x1', b: 'y1' })).toBeNull();
  expect(typedPath({}, { items: [] })).toBeNull();
});

it('drops a block above, below or inside the row under the pointer', () => {
  const ids = (content: BuilderContent) => content.sections.map(node => node.id + ':' + (node.blocks ?? []).map(child => child.id).join(','));
  expect(ids(dropLayer(page(), 'q', 'h', 'before', holds))).toEqual(['one:q,h,p', 'two:']);
  expect(ids(dropLayer(page(), 'q', 'h', 'after', holds))).toEqual(['one:h,q,p', 'two:']);
  expect(ids(dropLayer(page(), 'q', 'one', 'inside', holds))).toEqual(['one:h,p,q', 'two:']);
  expect(ids(dropLayer(page(), 'h', 'p', 'after', holds))).toEqual(['one:p,h', 'two:q']);
  expect(ids(dropLayer(page(), 'two', 'one', 'before', holds))).toEqual(['two:q', 'one:h,p']);
});

it('leaves the page alone when a drop changes nothing or cannot be allowed', () => {
  const content = page();
  expect(dropLayer(content, 'p', 'h', 'after', holds)).toBe(content);
  expect(dropLayer(content, 'h', 'h', 'before', holds)).toBe(content);
  expect(dropLayer(content, 'one', 'p', 'after', holds)).toBe(content);
  expect(dropLayer(content, 'q', 'one', 'before', holds)).toBe(content);
  expect(dropLayer(content, 'q', 'h', 'inside', holds)).toBe(content);
});

it('chooses the drop side from the pointer and only offers allowed places', () => {
  const content = page();
  expect(dropSide(content, 'q', 'h', 0.1, holds)).toBe('before');
  expect(dropSide(content, 'q', 'h', 0.9, holds)).toBe('after');
  expect(dropSide(content, 'q', 'one', 0.1, holds)).toBe('inside');
  expect(dropSide(content, 'two', 'one', 0.1, holds)).toBe('before');
  expect(dropSide(content, 'two', 'one', 0.9, holds)).toBeNull();
  expect(dropSide(content, 'two', 'p', 0.5, holds)).toBeNull();
  expect(dropSide(content, 'one', 'h', 0.5, holds)).toBeNull();
  expect(dropSide(content, 'h', 'h', 0.5, holds)).toBeNull();
});

it('copies a block to another page with new ids and without its link to the old app', () => {
  expect(copyLayer({ ...section('one', [{ ...text('p', 'Creek'), from: 'old1' }]), from: 'old2' })).toBe(true);
  const pasted = readLayer(catalogue)!;
  expect(pasted.id).not.toBe('one');
  expect(pasted.blocks![0]!.id).not.toBe('p');
  expect(pasted.blocks![0]!.props).toEqual({ text: 'Creek' });
  expect(JSON.stringify(pasted)).not.toContain('old');
});

it('refuses a clipboard that is empty, damaged or holds an unknown block', () => {
  expect(readLayer(catalogue)).toBeNull();
  localStorage.setItem('sniff-admin-layer-clipboard', '{broken');
  expect(readLayer(catalogue)).toBeNull();
  copyLayer({ id: 'x', type: 'future_block', v: 1 });
  expect(readLayer(catalogue)).toBeNull();
  copyLayer(section('one', [{ id: 'x', type: 'text', v: 9 }]));
  expect(readLayer(catalogue)).toBeNull();
});

it('copies only the appearance of a block', () => {
  expect(readStyle()).toBeNull();
  copyStyle({ ...text('p', 'Creek'), style: { align: 'centre' } });
  expect(readStyle()).toEqual({ align: 'centre' });
});

it('lists what stops a page from being published and where it is', () => {
  const content: BuilderContent = { sections: [section('one', [heading('h', '', 1), { id: 'pic', type: 'picture', v: 1, props: { src: 'a.webp' } },
    { id: 'ok', type: 'picture', v: 1, props: { src: 'a.webp', decorative: true, href: 'javascript:alert(1)' } }, text('p', 'Dogs <3 here')])] };
  const result = checkPage(content, catalogue);
  expect(result.errors.map(item => item.id)).toEqual(['h', 'pic', 'ok', 'p']);
  expect(result.errors[0]!.message).toBe('Heading: enter the text.');
});

it('warns about headings, missing picture descriptions and American spelling without stopping the page', () => {
  const content: BuilderContent = { sections: [section('one', [heading('a', 'Our favorite parks', 2), heading('b', 'Deep', 4),
    { id: 'g', type: 'gallery', v: 1, props: { items: [{ src: 'a.webp' }] } }])] };
  const result = checkPage(content, catalogue);
  expect(result.errors).toEqual([]);
  const words = result.warnings.map(item => item.message).join('\n');
  expect(words).toMatch(/no main heading/);
  expect(words).toMatch(/jumps from level 2 to level 4/);
  expect(words).toMatch(/description/);
  expect(words).toMatch(/favorite.*favourite/);
  expect(checkPage(page(), catalogue)).toEqual({ errors: [], warnings: [] });
});

it('does not read addresses and code words as spelling mistakes', () => {
  const content: BuilderContent = { sections: [section('one', [heading('a', 'Parks', 1), text('p', 'See https://example.com/color or favorite@example.com')])] };
  expect(checkPage(content, catalogue).warnings).toEqual([]);
});

it('finds the block named by the server and lists every refusal', () => {
  expect(blockAt(page(), 'sections[0].blocks[1].props.text')?.id).toBe('p');
  expect(blockAt(page(), 'sections[9].blocks[1]')).toBeUndefined();
  const failure = new ApiError('Heading: no', 400, 'blocks_invalid', { data: { errors: [
    { path: 'sections[0].blocks[0].props.text', message: 'Heading: no' }, { path: 'sections[1].blocks[0].props.text', message: 'Text: no' }, { path: 'navigation[0]', message: 'Menu: no' }] } });
  expect(refusedBlocks(failure, page())).toEqual([{ id: 'h', message: 'Heading: no' }, { id: 'q', message: 'Text: no' }, { id: '', message: 'Menu: no' }]);
  expect(refusedBlocks(new Error('x'), page())).toEqual([]);
});

it('keeps unsaved work per admin and page, and forgets it when asked', () => {
  expect(writeDraft(7, 'page:park', '1.1', { sections: [] })).toBe(true);
  expect(readDraft(7, 'page:park')?.value).toEqual({ sections: [] });
  expect(readDraft(8, 'page:park')).toBeNull();
  expect(readDraft(7, 'page:other')).toBeNull();
  forgetDraft(7, 'page:park');
  expect(readDraft(7, 'page:park')).toBeNull();
});

it('ignores a damaged or month-old copy', () => {
  localStorage.setItem('sniff-admin-draft:7:page:park', '{broken');
  expect(readDraft(7, 'page:park')).toBeNull();
  localStorage.setItem('sniff-admin-draft:7:page:park', JSON.stringify({ at: Date.now() - 31 * 86400000, marker: '1.1', value: {} }));
  expect(readDraft(7, 'page:park')).toBeNull();
});
