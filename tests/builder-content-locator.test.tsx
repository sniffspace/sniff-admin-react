import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { builderApi } from '../src/modules/builder/api';
import { appPagesApi, type AppPage } from '../src/modules/app-pages/api';
import BuilderEntryPage from '../src/modules/builder/BuilderEntryPage';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/**
 * Opens a page with two banners that share wording, using the built-in preview.
 *
 * @returns A pointer and keyboard controller.
 */
function openEditor() {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network blocked')));
  const order = ['banner','main'];
  const layout = JSON.stringify({ version: 1, order, names: {}, styles: {}, blocks: [], hidden: [] });
  const page = {
    key: 'about', name: 'About SniffSpace', path: '/about', group: 'Content pages', draft_token: 'none',
    status: 'original', live: null, draft: null, page_fields: [], changes: [], history: [],
    sections: order.map((id, i) => ({ id, label: i ? 'Our values' : 'Top banner', description: '', type: 'hero_copy', heading: 'About', locked: false,
      fields: [
        { kind: 'text', label: 'Heading', path: 'sections/'+id+'/data/title', start: 'Walk with a dog', current: 'Walk with a dog', max: 80, locked: false },
        ...['desktop','web','mobile'].map(device => ({kind:'picture',label:(i?'Second ':'First ')+device+' picture',
          path:'sections/'+id+'/data/'+device+'_background_image',start:device+'.webp',current:device+'.webp',locked:false})),
        { kind:'text', label:'Protected', path:'sections/'+id+'/data/note',start:'Private',current:'Private',locked:true },
      ], switch: { path: 'sections/'+id+'/enabled', start: true, current: true, value: true, edited: false } })),
    placeholders: [], picture_base: 'https://assets.example.test/', uploads_ready: true, table_ready: true, builder_layout: { current: layout, start: layout },
  } as unknown as AppPage;
  vi.spyOn(builderApi,'entry').mockResolvedValue({exists:true, content_type:'edits'} as Awaited<ReturnType<typeof builderApi.entry>>);
  vi.spyOn(appPagesApi,'one').mockResolvedValue(page);
  vi.spyOn(builderApi,'catalogue').mockResolvedValue({});
  vi.spyOn(builderApi,'styles').mockResolvedValue({});
  const router=createMemoryRouter([{path:'/marketing/pages/:key/edit',element:<BuilderEntryPage/>}],{initialEntries:['/marketing/pages/about/edit']});
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><RouterProvider router={router}/></QueryClientProvider>);
  return userEvent.setup();
}

it('opens the rendered web banner first, then the phone picture in the same preview',async()=>{
  const user=openEditor();
  await screen.findByRole('navigation',{name:'Layers'});
  const surface=within(document.querySelector('[data-builder-canvas]') as HTMLElement);
  for(const device of ['web','mobile']){
    if(device==='mobile')await user.click(screen.getByRole('button',{name:'Phone'}));
    const picture=surface.getByRole('button',{name:'First '+device+' picture'});
    expect(picture.parentElement?.querySelector('img')).toBeTruthy();
    await user.click(picture);
    const editor=within(await screen.findByRole('dialog'));
    expect(editor.getByRole('heading',{name:'First '+device+' picture'})).toBeVisible();
    await user.keyboard('{Escape}');
  }
});

it('finds hidden wording by value and opens only the intended field, even for duplicate wording',async()=>{
  const user=openEditor();
  const nav=within(await screen.findByRole('navigation',{name:'Layers'}));
  const search=nav.getByRole('searchbox',{name:'Find content'});
  await user.type(search,'wAlK WiTH');
  const results=within(nav.getByRole('list',{name:'Matching content'}));
  expect(results.getAllByRole('button')).toHaveLength(2);
  await user.click(results.getByRole('button',{name:/Our values/}));
  expect(within(await screen.findByRole('dialog')).getByText('Our values')).toBeVisible();
  await user.keyboard('{Escape}');
  await user.clear(search);
  await user.type(search,'private');
  expect(nav.getByRole('status')).toHaveTextContent('No matches');
  await user.keyboard('{Escape}');
  expect(search).toHaveValue('');
  expect(nav.getByRole('button',{name:'Page settings'})).toBeVisible();
});
