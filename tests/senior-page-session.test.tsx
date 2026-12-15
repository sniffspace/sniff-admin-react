import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import AppPageEditPage from '@/modules/app-pages/AppPageEditPage';
import { appPageKeys, appPagesApi, type AppPage } from '@/modules/app-pages/api';
import { ApiError } from '@/lib/http';

const access = { edit: true };
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: (permission: string) => permission === 'pages.view' || access.edit }) }));
const toggle = 'sections/intro/enabled';
const page = {
  key: 'about', name: 'About Us', path: '/about-us', group: 'Content pages', draft_token: '2.1', live: null,
  status: 'draft', draft: { version: 2, revision: 1, note: '', edit_count: 1, stale_count: 0, updated_by_name: 'Reviewer', updated_date: null },
  builder_layout: { start: '', current: '' }, page_fields: [], sections: [
    { id: 'intro', type: 'text', heading: 'Story', label: 'Story', locked: false, fields: [],
      switch: { path: toggle, current: true, value: true, start: true, edited: false } },
  ], changes: [], history: [], placeholders: [], uploads_ready: false, picture_base: null, table_ready: true,
} as AppPage;
afterEach(() => { vi.restoreAllMocks(); access.edit = true; });

/**
 * Opens the original-page editor with an isolated API and a controllable revision.
 *
 * @param denied - Simulate a permissions change since the previous visit.
 * @returns The browser interactions, API spies and page cache.
 */
function openPage(denied = false) {
  const one = vi.spyOn(appPagesApi, 'one').mockResolvedValue(page);
  const save = vi.spyOn(appPagesApi, 'saveDraft').mockResolvedValue({ draft_token: '2.2', edit_count: 1, cleaned: [] });
  const publish = vi.spyOn(appPagesApi, 'publish').mockRejectedValue(new Error('No real publication'));
  const client = new QueryClient({defaultOptions:{queries:{retry:false,staleTime:60000}}});
  if (denied) {
    client.setQueryData(appPageKeys.one('about'),page);
    one.mockRejectedValue(new ApiError('This page is no longer available to this account.',403,'forbidden'));
  }
  const router = createMemoryRouter([{path:'/marketing/pages/:key/edit', element:<AppPageEditPage/>}], { initialEntries:['/marketing/pages/about/edit'] });
  render(<QueryClientProvider client={client}><RouterProvider router={router}/></QueryClientProvider>);
  return {user: userEvent.setup(), client, one, save, publish};
}

const story = () => screen.findByRole('switch', { name: 'Show Story in the app' }, {timeout: 9000});

it('keeps local edits and the original token if a different revision arrives in cache', async () => {
  const {user, client, save} = openPage();
  await user.click(await story());
  await act(async () => {
    client.setQueryData(appPageKeys.one('about'), { ...page, draft_token:'2.3' });
    await new Promise(resolve => setTimeout(resolve, 25));
  });
  expect(await story()).toHaveAttribute('aria-checked','false');
  await user.click(screen.getByRole('button',{name:'Save draft'}));
  expect(save).toHaveBeenCalledWith('about', expect.objectContaining({draft_token:'2.1',edits:[{path:toggle,value:false}]}));
});

it('uses the returned draft revision even when the read after save is stale', async () => {
  const {user,publish} = openPage();
  await user.click(await story());
  await user.click(screen.getByRole('button',{name:'Publish'}));
  const dialog = await screen.findByRole('alertdialog');
  await user.click(within(dialog).getByRole('button',{name:'Publish'}));
  await waitFor(() => expect(publish).toHaveBeenCalledWith('about','2.2'));
});

it('keeps the changed content after a conflict and lets the editor download a recovery copy', async () => {
  const {user, save} = openPage();
  save.mockRejectedValue(new ApiError('A different revision was saved.',409,'changed'));
  await user.click(await story());
  await user.click(screen.getByRole('button',{name:'Save draft'}));
  expect(await screen.findByRole('button',{name:'Download my layout'})).toBeEnabled();
  expect(await story()).toHaveAttribute('aria-checked','false');
  expect(save).toHaveBeenCalledTimes(1);
});

it('undoes and redoes a visibility change, leaves text shortcuts alone and warns before browser reload', async () => {
  const {user,save} = openPage();
  await user.click(await story());
  expect(fireEvent(window,new Event('beforeunload',{cancelable:true}))).toBe(false);
  await user.click(screen.getByRole('button',{name:'Undo'}));
  expect(await story()).toHaveAttribute('aria-checked','true');
  expect(fireEvent(window,new Event('beforeunload',{cancelable:true}))).toBe(true);
  await user.click(screen.getByRole('button',{name:'Redo'}));
  expect(await story()).toHaveAttribute('aria-checked','false');
  fireEvent.keyDown(screen.getByRole('searchbox'),{key:'z',ctrlKey:true});
  expect(await story()).toHaveAttribute('aria-checked','false');
  fireEvent.keyDown(document,{key:'z',ctrlKey:true});
  expect(await story()).toHaveAttribute('aria-checked','true');
  fireEvent.keyDown(document,{key:'z',metaKey:true,shiftKey:true});
  expect(await story()).toHaveAttribute('aria-checked','false');
  fireEvent.keyDown(document,{key:'s',ctrlKey:true});
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
});

it('does not request the draft when a view-only administrator opens an edit URL', async () => {
  access.edit = false;
  const {one} = openPage();
  expect(await screen.findByText(/changing them needs/)).toBeVisible();
  expect(one).not.toHaveBeenCalled();
});

it('does not show a cached draft when permission is refused on opening', async () => {
  const {one} = openPage(true);
  await waitFor(()=>expect(one).toHaveBeenCalledTimes(1));
  await screen.findByText(/no longer available|permission|access/i);
  expect(screen.queryByRole('button',{name:'Save draft'})).toBeNull();
});

it('keeps the recovery copy available when the editor changes a field after a conflict',async () => {
  const {user,save}=openPage();
  save.mockRejectedValue(new ApiError('Newer draft.',409,'changed'));
  await user.click(await story());
  await user.click(screen.getByRole('button',{name:'Save draft'}));
  await screen.findByRole('button',{name:'Download my layout'});
  await user.click(await story());
  expect(screen.getByRole('button',{name:'Download my layout'})).toBeEnabled();
});

it('requires review of the refreshed draft if the server removed formatting',async () => {
  const {user,save,publish}=openPage();
  save.mockResolvedValue({draft_token:'2.2',edit_count:1,cleaned:['intro']});
  await user.click(await story());
  await user.click(screen.getByRole('button',{name:'Publish'}));
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await user.click(screen.getByRole('button',{name:'Publish'}));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(publish).not.toHaveBeenCalled();
});
