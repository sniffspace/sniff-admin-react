import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { DesignLibrary } from '../src/modules/builder/DesignLibrary';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi } from '../src/modules/builder/api';
import type { AppPage } from '../src/modules/app-pages/api';

const base = { versions: [1], fields: {}, holds:false };
const catalogue = {
  section: {...base, holds:true, label:'Section'},
  text: {...base, label:'Text'},
  saved_section:{...base, label:'Saved section',top:true},
};
const story = {id:'story',type:'section',v:1,blocks:[{id:'words',type:'text',v:1,props:{text:'All parks'}}]};
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

it.each(['about','site_header','site_footer'])('previews a link instead of copying fields in %s',async key=>{
  vi.spyOn(builderApi,'savedSections').mockResolvedValue({rows:[{key:'park',name:'Park',live_version:3}],total:1,total_pages:1} as Awaited<ReturnType<typeof builderApi.savedSections>>);
  vi.spyOn(builderApi,'parts').mockResolvedValue({header:null,footer:null,saved:{park:{sections:[story]}}});
  const preview=vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><DesignLibrary mode="blocks" pageKey={key} initialName="Page"
    originalPage={key==='about'?{key} as AppPage:undefined} canSave onClose={vi.fn()} onTry={preview} onInsert={vi.fn()} onAdd={vi.fn()} catalogue={catalogue}
    makeFile={()=>({format:'sniffspace-layout',version:1,name:'Local',sections:[]})}/></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Saved section'}));
  await screen.findByRole('option',{name:'Park'});
  const linked=screen.getByRole('button',{name:'Preview linked section'});
  expect(linked).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Section to display'),{target:{value:'park'}});
  fireEvent.click(linked);
  await waitFor(()=>expect(preview).toHaveBeenCalledTimes(1));
  expect(preview.mock.calls[0]![0]).toMatchObject([{type:'saved_section',props:{key:'park'}}]);
  expect(preview.mock.calls[0]![0][0]).not.toHaveProperty('blocks');
});

it('defers hidden mobile layers without dropping the selected layout when opened',()=>{
  vi.stubGlobal('innerWidth',375);
  vi.spyOn(builderApi,'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi,'stopEditing').mockResolvedValue(undefined);
  const content={sections:[{...story,blocks:Array.from({length:120},(_,i)=>({...story.blocks[0]!,id:'x'+i}))}]};
  const router=createMemoryRouter([{path:'/',element:<BuilderCanvas pageKey="large" marker="1.1" canPublish canSaveTemplate catalogue={catalogue} initial={content}/>}]);
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router}/></QueryClientProvider>);
  expect(document.querySelectorAll('li[draggable]')).toHaveLength(0);
  fireEvent.click(screen.getAllByRole('button',{name:'Layers'})[0]!);
  expect(document.querySelectorAll('li[draggable]')).toHaveLength(121);
  vi.stubGlobal('innerWidth',1280);
  fireEvent(window,new Event('resize'));
  expect(document.querySelectorAll('li[draggable]')).toHaveLength(121);
});

it('separates repeated linked IDs in preview, respects page visibility and leaves the draft untouched',async()=>{
  const {projectLinks}=await import('../src/modules/app-pages/linkedLayout');
  const link={id:'left',v:1,type:'saved_section',props:{key:'walks'},advanced:{show_to:'signed_in'}};
  const design={version:1 as const,blocks:[link,{...link,id:'right'}],order:['left','hero','right'],names:{},styles:{},hidden:['left']};
  const projection=projectLinks(design,{walks:{sections:[story,{...story,id:'extra'}]}});
  expect(new Set(projection.layout.order).size).toBe(5);
  expect(new Set(projection.layout.blocks.map(node=>node.blocks?.[0]?.id)).size).toBe(4);
  expect(projection.layout.hidden).toHaveLength(2);
  expect(projection.layout.blocks[0]!.advanced?.show_to).toBe('signed_in');
  expect(design.blocks[0]).toBe(link);
  expect(projectLinks(design,{}).unavailable).toEqual(['left','right']);
});
