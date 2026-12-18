import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { NativeDesigner } from '@/modules/app-pages/NativeDesigner';
import { DESIGN_PATH, designOf, type Design } from '@/modules/app-pages/nativeDesign';
import { blockPosition } from '@/modules/builder/useBlockDrag';
import { insertLayers } from '@/modules/builder/layerInsertion';
import type { AppPage } from '@/modules/app-pages/api';

const name = 'hero_section';
const title = 'sections/hero_section/data/title';
const inside = 'sections/hero_section/enabled';
const page = {key:'about', name:'About', sections:[], placeholders:[]} as unknown as AppPage;
const heading = {id:'first', type:'heading', v:1, props:{text:'First'}};
const layout:Design = {version:1, order:[name,'next'], blocks:[], hidden:[], names:{}, styles:{}};
const destination = {tree:layout, originals:{hero_section:'Top banner'}, cards:{[title]:'Banner title', [inside]:'Top banner'},
  point:{id:name,side:'inside' as const}, choose:vi.fn()};

it.each([[name,50,inside],[inside,52,inside],[title,85,title],[title,10,title]])('keeps a drop on %s at %i inside its own content through reload', (id,y,path)=>{
  const point = blockPosition({id:String(id),top:0,left:0,width:300,height:100},Number(y),destination,{},false);
  expect(point).toEqual({id:path,side:'inside'});
  const changed = insertLayers(layout,[heading],point!);
  expect(changed.order).toEqual(layout.order);
  const saved = designOf({...page,sections:[{id:name},{id:'next'}]} as AppPage,JSON.stringify(changed));
  expect(saved.rowSlots?.[saved.blocks[0]!.id]).toBe(path);
  expect(saved.blocks[0]?.blocks?.[0]?.id).toBe('first');
});

it('keeps page boundaries for sections, rejects unknown content and honours nested card fields',()=>{
  const at = (id:string,y:number,whole=false)=>blockPosition({id,top:0,left:0,width:320,height:100},y,
    {...destination,cards:{...destination.cards,'sections/hero_section/data/cards/1':'First card'}},{},whole);
  expect(at(name,2)).toEqual({id:name,side:'before'});
  expect(at(name,98)).toEqual({id:name,side:'after'});
  expect(at(title,66,true)).toEqual({id:name,side:'after'});
  expect(at('sections/other/data/field',50)).toBeNull();
  expect(at('sections/hero_section/data/cards/1/title',55)).toEqual({id:'sections/hero_section/data/cards/1',side:'inside'});
});

it('navigates expanded rows and duplicates the focused block once without opening the inspector',()=>{
  const draft = {...layout,order:['box'],blocks:[{id:'box',type:'section',v:1,advanced:{label:'Container'},
    blocks:[heading,{...heading,id:'second',props:{text:'Second'}}]}]};
  const change=vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <NativeDesigner page={page} values={{[DESIGN_PATH]:JSON.stringify(draft)}} problems={{}} selection={{kind:'page'}} busy={false}
      onChange={change} onSelect={vi.fn()} onToggle={vi.fn()} openEditor={vi.fn()} canSave
      onTry={vi.fn()} onChooseStructure={vi.fn()} requestedLibrary={null} canvasBlock="" onCanvasHandled={vi.fn()} />
  </QueryClientProvider>);
  const button = (id:string) => document.querySelector<HTMLButtonElement>('[data-layer-id="'+id+'"] button[aria-pressed]')!;
  button('box').focus();
  fireEvent.keyDown(button('box'),{key:'ArrowRight'});
  fireEvent.keyDown(button('box'),{key:'ArrowDown'});
  expect(button('first')).toHaveFocus();
  fireEvent.keyDown(button('first'),{key:'End'});
  expect(button('second')).toHaveFocus();
  fireEvent.keyDown(button('second'),{key:'ArrowLeft'});
  expect(button('box')).toHaveFocus();
  fireEvent.keyDown(button('box'),{key:'ArrowDown'});
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.keyDown(button('first'),{key:'d',ctrlKey:true});
  fireEvent.keyDown(button('first'),{key:'d',ctrlKey:true,repeat:true});
  expect(change).toHaveBeenCalledTimes(1);
  const updated:Design = JSON.parse(change.mock.calls[0]![1]);
  expect(updated.blocks[0]?.blocks?.map(n=>n.props?.text)).toEqual(['First','First','Second']);
});
