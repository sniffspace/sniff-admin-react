import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import BuilderEntryPage from '@/modules/builder/BuilderEntryPage';
import { BlockFields } from '@/modules/builder/BlockFields';
import { builderApi, type BuilderEntry } from '@/modules/builder/api';
import { ApiError } from '@/lib/http';
import { useState } from 'react';

vi.mock('@/context/useAuth',()=>({useAuth:()=>({can:()=>true})}));
const page:BuilderEntry = {name:'Park guide',address:'/walks/guide',public_url:'https://site.example.test/walks/guide',exists:true,
  content_type:'blocks',draft:null,draft_token:'none',live_version:1,serve_from_builder:true,scheduled:[]};
const doc={sections:[{type:'section',v:1,id:'main',blocks:[{type:'heading',v:1,id:'heading',props:{text:'Park guide'}}]}]};
afterEach(()=>vi.restoreAllMocks());

/**
 * Mounts the real editor with its previous draft still fresh in the query cache.
 *
 * @param stale - Include the just-published draft in the cache.
 * @returns The simulated browser controls.
 */
function mount(stale:boolean) {
  const client=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:60000}}});
  if(stale) {
    client.setQueryData(['builder-entry','park','edit'],{...page,draft:{version:1,hash:'first'},draft_token:'1.1',live_version:0});
    client.setQueryData(['builder-content','park',1,'1.1','first'],doc);
  }
  vi.spyOn(builderApi,'entry').mockResolvedValue(page);
  vi.spyOn(builderApi,'version').mockResolvedValue({content:doc,hash:'first'});
  vi.spyOn(builderApi,'catalogue').mockResolvedValue({section:{label:'Section',holds:true,versions:[1],fields:{}}});
  vi.spyOn(builderApi,'parts').mockResolvedValue({header:null,footer:null,saved:{}});
  const router=createMemoryRouter([{path:'/marketing/pages/:key/edit',element:<BuilderEntryPage/>},{path:'/marketing/pages/:key',element:<p>Saved</p>}],
    {initialEntries:['/marketing/pages/park/edit']});
  render(<QueryClientProvider client={client}><RouterProvider router={router}/></QueryClientProvider>);
  return userEvent.setup();
}

it('opens a fresh revision before editing, then publishes the added section and shows the exact visitor URL',async()=>{
  const save=vi.spyOn(builderApi,'save').mockResolvedValue({draft_token:'2.1'});
  const publish=vi.spyOn(builderApi,'publish').mockResolvedValue({version:2});
  const user=mount(true);
  await user.click((await screen.findAllByRole('button',{name:'Add section'}))[0]!);
  await user.click(await screen.findByRole('button',{name:'One column'}));
  await user.click(screen.getByRole('button',{name:'Publish'}));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Publish'}));
  await waitFor(()=>expect(publish).toHaveBeenCalledWith('park','2.1'));
  expect(save.mock.calls[0]?.[1]).toBe('none');
  expect(save.mock.calls[0]?.[2].sections.length).toBe(2);
  expect(await screen.findByRole('link',{name:'View live page'})).toHaveAttribute('href',page.public_url);
});

it('keeps a genuine conflict recoverable and never sends an unchecked replacement',async()=>{
  const save=vi.spyOn(builderApi,'save').mockRejectedValue(new ApiError('Another draft exists.',409,'changed'));
  const publish=vi.spyOn(builderApi,'publish');
  const user=mount(false);
  await user.click(await screen.findByRole('button',{name:'Save draft'}));
  expect(await screen.findByRole('button',{name:'Download my layout'})).toBeEnabled();
  expect(screen.getByRole('link',{name:'View saved page'})).toHaveAttribute('target','_blank');
  expect(save).toHaveBeenCalledTimes(1);
  expect(publish).not.toHaveBeenCalled();
});

it('accepts a pasted page path or website, and lets the editor clear the optional picture link',async()=>{
  const user=userEvent.setup();
  function Fixture(){
    const [values,change]=useState<Record<string,unknown>>({});
    return <BlockFields fields={{href:{kind:'link',label:'the link'}}} values={values} change={change}/>;
  }
  render(<Fixture/>);
  const input=screen.getByRole('textbox',{name:/Link/i});
  for(const [raw,clean] of [[' walks/guide ','/walks/guide'],['www.example.test/park','https://www.example.test/park'],['#park','#park'],['   ','']] as const){
    await user.clear(input);await user.click(input);await user.paste(raw);await user.tab();
    expect(input).toHaveValue(clean);
  }
  await user.click(input);await user.paste('javascript:alert(1)');await user.tab();
  expect(input).toHaveAttribute('aria-invalid','true');
  await user.click(screen.getByRole('button',{name:'Remove link'}));
  expect(input).toHaveValue('');
});

it('uses the article limits supplied by the server and lets the editor restore the default', async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const controls = { limit: { kind: 'int' as const, label: 'articles to show', min: 1, max: 20 } };
  const view = render(<BlockFields fields={controls} values={{limit:24}} change={change}/>);
  const field = screen.getByRole('spinbutton', {name:'Articles to show'});
  expect(field).toHaveValue(20);
  await user.clear(field);
  expect(change).toHaveBeenLastCalledWith({});
  view.rerender(<BlockFields fields={controls} values={{}} change={change}/>);
  for (const [typed, value] of [['0',1],['1',1],['2.5',2],['19',19],['20',20],['21',20],['999999',20]] as const) {
    fireEvent.change(field, {target:{value:typed}});
    expect(change).toHaveBeenLastCalledWith({limit:value});
  }
});
