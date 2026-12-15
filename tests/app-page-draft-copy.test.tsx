import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { useDraftCopy, writeDraft } from '../src/modules/builder/draftCopy';

const props = (more = {}) => ({ id: 'native:home', value: { words: 'Now' }, marker: '', ready: false, dirty: false, ...more });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions: [] }));
});

it('waits for the page to load before it offers a copy', () => {
  writeDraft(7, 'native:home', '1.1', { words: 'Mine' });
  const view = renderHook(useDraftCopy<{ words: string }>, { initialProps: props() });
  expect(view.result.current.found).toBeNull();
  view.rerender(props({ ready: true, marker: '1.1' }));
  expect(view.result.current.found?.value).toEqual({ words: 'Mine' });
});

it('looks again when the editor moves to another page and keeps the first page copy', () => {
  const view = renderHook(useDraftCopy<{ words: string }>, { initialProps: props({ ready: true, dirty: true, value: { words: 'Home edit' } }) });
  writeDraft(7, 'native:faq', '2.1', { words: 'FAQ edit' });
  view.rerender(props({ id: 'native:faq', ready: true }));
  expect(view.result.current.found?.value).toEqual({ words: 'FAQ edit' });
  view.unmount();
  expect(localStorage.getItem('sniff-admin-draft:7:native:home')).toContain('Home edit');
});

it('keeps work typed just before the page is hidden and says when storage is full', () => {
  const view = renderHook(useDraftCopy<{ words: string }>, { initialProps: props({ ready: true }) });
  view.rerender(props({ ready: true, dirty: true, value: { words: 'Last letter' } }));
  act(() => { window.dispatchEvent(new Event('pagehide')); });
  expect(localStorage.getItem('sniff-admin-draft:7:native:home')).toContain('Last letter');
  const store = Storage.prototype.setItem;
  Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  try {
    view.rerender(props({ ready: true, dirty: true, value: { words: 'More' } }));
    act(() => { window.dispatchEvent(new Event('pagehide')); });
  } finally { Storage.prototype.setItem = store; }
  expect(view.result.current.kept).toBe(false);
});
