import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';
import { BuilderPictureField } from '@/modules/builder/BuilderPictureField';
import { blockPosition } from '@/modules/builder/useBlockDrag';

it('uses the pointer at release if it moves past a row midpoint after the last dragover',()=>{
  const catalogue={
    section:{label:'Section',holds:true,versions:[1],fields:{}},
    heading:{label:'Heading',holds:false,versions:[1],fields:{}},
  };
  const blocks=['First','Middle','Last'].map(id=>({id,type:'heading',v:1,props:{text:id}}));
  const router=createMemoryRouter([{path:'/',element:<BuilderCanvas pageKey="guide" pageName="Guide"
    catalogue={catalogue} initial={{sections:[{id:'intro',type:'section',v:1,blocks}]}} marker="1.1" />}]);
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router}/></QueryClientProvider>);
  const row=(id:string)=>document.querySelector<HTMLElement>('[data-layer-id="'+id+'"]')!;
  const to=row('Last').firstElementChild!;
  vi.spyOn(to,'getBoundingClientRect').mockReturnValue({height:40,top:100} as DOMRect);
  const dataTransfer={setData:vi.fn()};
  fireEvent.dragStart(row('First'),{dataTransfer});
  for(const [type,clientY] of [['dragover',102],['drop',139]] as const){
    const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientY});
    Object.defineProperty(e,'dataTransfer',{value:dataTransfer});
    fireEvent(to,e);
  }
  expect(Array.from(document.querySelectorAll('[data-layer-id]'),li=>li.getAttribute('data-layer-id')))
    .toEqual(['intro','Middle','Last','First']);
});

it('does not silently append a block if a non-empty canvas returns no marker',()=>{
  const hit={id:'',left:0,top:0,width:100,height:100};
  const target={tree:{order:['banner'],blocks:[]},point:{id:'',side:'after' as const},choose:vi.fn(),originals:{banner:'Banner'}};
  expect(blockPosition(hit,50,target,{},false)).toBeNull();
  expect(blockPosition(hit,50,{...target,tree:{order:[],blocks:[]}}, {},false)).toEqual({id:'',side:'after'});
});

it('shows a placeholder until each picture preview is ready, then exposes a retry on failure',()=>{
  render(<QueryClientProvider client={new QueryClient()}>
    <BuilderPictureField label="Picture" value="https://example.test/image.webp" change={vi.fn()}/>
  </QueryClientProvider>);
  expect(screen.getByRole('status',{name:'Loading picture'})).toHaveTextContent('');
  const source=document.querySelector('img')!;
  Object.defineProperties(source,{naturalWidth:{value:1200},naturalHeight:{value:600}});
  fireEvent.load(source);
  expect(screen.queryByRole('status',{name:'Loading picture'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Position and crop'}));
  expect(screen.getByRole('status',{name:'Loading crop preview'})).toHaveTextContent('');
  fireEvent.error(screen.getByAltText('Crop preview'));
  expect(screen.queryByRole('status',{name:'Loading crop preview'})).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('Choose the original file');
  expect(screen.getByLabelText('Choose a local picture')).toBeEnabled();
});
