import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import BuilderEntryPage from '@/modules/builder/BuilderEntryPage';
import SharedPartPage from '@/modules/builder/SharedPartPage';
import { builderApi, type BuilderEntry } from '@/modules/builder/api';

vi.mock('@/context/useAuth',()=>({useAuth:()=>({can:()=>true})}));
const page:BuilderEntry = {name:'Park guide',address:'/walks/guide',public_url:'https://site.example.test/walks/guide',exists:true,
  content_type:'blocks',draft:null,draft_token:'none',live_version:1,serve_from_builder:true,scheduled:[]};
const doc={sections:[{type:'section',v:1,id:'main',blocks:[{type:'heading',v:1,id:'heading',props:{text:'Park guide'}}]}]};
afterEach(()=>vi.restoreAllMocks());
/**
 * Exercises the full route, including changing metadata from a second tab.
 *
 * @param part - The site editor to open, or a stand-alone page.
 * @returns Browser controls and cache for simulating an external update.
 */
function editor(part?: 'header' | 'footer') {
  const client = new QueryClient({defaultOptions:{queries:{retry:false,staleTime:60000}}});
  vi.spyOn(builderApi,'entry').mockResolvedValue(page);
  vi.spyOn(builderApi,'shared').mockResolvedValue(page);
  vi.spyOn(builderApi,'version').mockResolvedValue({content:doc,hash:'first'});
  vi.spyOn(builderApi,'sharedVersion').mockResolvedValue({content:{...doc,navigation:[],notice:{enabled:false,text:'',url:'',link_text:''},footer_settings:{}},hash:'first'});
  vi.spyOn(builderApi,'catalogue').mockResolvedValue({section:{label:'Section',holds:true,versions:[1],fields:{}}});
  vi.spyOn(builderApi,'parts').mockResolvedValue({header:null,footer:null,saved:{}});
  const router=createMemoryRouter([
    {path:'/marketing/pages/:key/edit',element:<BuilderEntryPage/>},
    {path:'/marketing/pages/site/:part/edit',element:<SharedPartPage/>},
    {path:'/marketing/pages/:key',element:<p>Saved</p>},
  ],{initialEntries:[part ? '/marketing/pages/site/'+part+'/edit' : '/marketing/pages/park/edit']});
  render(<QueryClientProvider client={client}><RouterProvider router={router}/></QueryClientProvider>);
  return {user:userEvent.setup(), client};
}

it.each(['page', 'header', 'footer'] as const)('keeps the edited %s canvas when revision metadata changes', async part => {
  const { user, client } = editor(part === 'page' ? undefined : part);
  await user.click((await screen.findAllByRole('button',{name:'Add section'}))[0]!);
  await user.click(await screen.findByRole('button',{name:'One column'}));
  expect(screen.getByRole('button',{name:'Undo'})).toBeEnabled();
  const key = part !== 'page' ? ['builder-entry','shared_part','site_'+part] : ['builder-entry','park','edit'];
  await act(async () => {
    client.setQueryData(key,{...page,draft_token:'2.1',draft:{version:2,hash:'second'}});
    await new Promise(resolve => setTimeout(resolve, 25));
  });
  expect(screen.getByRole('button',{name:'Undo'})).toBeEnabled();
  expect(screen.getByText('Unsaved changes')).toBeVisible();
});

it('reverses and restores an insertion, ignores held keys and saves once with the keyboard', async () => {
  const save = vi.spyOn(builderApi,'save').mockResolvedValue({draft_token:'2.1'});
  const {user} = editor();
  await user.click((await screen.findAllByRole('button',{name:'Add section'}))[0]!);
  await user.click(await screen.findByRole('button',{name:'One column'}));
  fireEvent.keyDown(document.body,{key:'z',ctrlKey:true});
  expect(screen.getByRole('button',{name:'Redo'})).toBeEnabled();
  expect(screen.queryByText('Unsaved changes')).toBeNull();
  fireEvent.keyDown(document.body,{key:'Z',metaKey:true,shiftKey:true});
  expect(screen.getByRole('button',{name:'Undo'})).toBeEnabled();
  fireEvent.keyDown(document.body,{key:'s',ctrlKey:true,repeat:true});
  expect(save).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body,{key:'s',ctrlKey:true});
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0]?.[2].sections).toHaveLength(2);
});
