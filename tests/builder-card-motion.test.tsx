import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { NativeDesigner } from '@/modules/app-pages/NativeDesigner';
import { AppFrame } from '@/modules/app-pages/AppFrame';
import { DESIGN_PATH, withFieldChange } from '@/modules/app-pages/nativeDesign';
import type { AppPage } from '@/modules/app-pages/api';

const path = 'sections/benefits/data/cards';
const list = ['First','Middle','Last'].map((title,origin)=>({title,origin,_id:'r'+origin}));
const nested = {version:1,order:['benefits'],styles:{},names:{},hidden:['owner'],rowSlots:{owner:path+'/0'},
  blocks:[{id:'owner',type:'section',v:1,blocks:[{id:'copy',type:'heading',v:1,props:{text:'Card text'}}]}]};
const values = {[path]:list,[DESIGN_PATH]:JSON.stringify(nested)};

it.each(['drag','keys','fixed'])('moves only the card, keeps its child and leaves the section in place using %s',input=>{
  const field = {kind:'list',of:'object',path,label:'Cards',entry:'Card',fixed:input==='fixed',keys:[{key:'title',kind:'text'}]};
  const page = {key:'benefits',name:'Benefits',sections:[{id:'benefits',label:'Benefits',switch:{path:'sections/benefits/enabled'},fields:[field]}]} as unknown as AppPage;
  const change = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <NativeDesigner page={page} values={values} problems={{}} selection={{kind:'page'}} busy={false}
      onChange={change} onSelect={vi.fn()} onToggle={vi.fn()} openEditor={vi.fn()} canSave
      onTry={vi.fn()} onChooseStructure={vi.fn()} requestedLibrary={null} canvasBlock="" onCanvasHandled={vi.fn()} />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Parts of Benefits'}));
  const from = document.querySelector<HTMLElement>('[data-entry-id="r0"]')!;
  const last = document.querySelector<HTMLElement>('[data-entry-id="r2"]')!;
  if (input==='fixed') {
    expect(from.closest('[data-card-move]')).toBeNull();
    fireEvent.keyDown(from,{altKey:true,key:'ArrowDown'});
    expect(change).not.toHaveBeenCalled();
    return;
  }
  if (input==='drag') {
    const dataTransfer={setData:vi.fn(),getData:()=>''};
    const target = last.closest<HTMLElement>('[data-card-move]')!;
    expect(target).toBeTruthy();
    vi.spyOn(target,'getBoundingClientRect').mockReturnValue({top:100,height:40,left:10,width:120} as DOMRect);
    fireEvent.dragStart(from,{dataTransfer});
    for (const type of ['dragover','drop']) {
      const event=new MouseEvent(type,{bubbles:true,cancelable:true,clientY:136,clientX:60});
      Object.defineProperty(event,'dataTransfer',{value:dataTransfer});
      fireEvent(last,event);
    }
    fireEvent.dragEnd(from);
  } else fireEvent.keyDown(from,{key:'ArrowDown',altKey:true});
  expect(change).toHaveBeenCalledTimes(1);
  const [fieldPath,next]=change.mock.calls[0]!;
  expect(fieldPath).toBe(path);
  expect(next.map((row:{origin:number})=>row.origin)).toEqual(input==='drag'?[1,2,0]:[1,0,2]);
  const saved = JSON.parse(String(withFieldChange(values,fieldPath,next)[DESIGN_PATH]));
  expect(saved.order).toEqual(['benefits']);
  expect(saved.rowSlots.owner).toBe(path+(input==='drag'?'/2':'/1'));
});

it('keeps the same preview skeleton until the visitor editor responds even when the iframe has loaded',()=>{
  const props={src:'https://visitor.example.test/about',device:'desktop' as const,title:'About',liveEdit:true,waiting:true};
  const view=render(<AppFrame {...props}/>);
  const frame=screen.getByTitle('About');
  fireEvent.load(frame);
  expect(screen.getByRole('status',{name:'Opening the page in the app'})).toBeInTheDocument();
  view.rerender(<AppFrame {...props} waiting={false}/>);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByTitle('About')).toBe(frame);
});
