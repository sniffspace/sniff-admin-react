import { fireEvent, render, screen } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { BuilderPictureField } from '@/modules/builder/BuilderPictureField';
import { ListField } from '@/modules/builder/ListField';
import { TableGridEditor } from '@/modules/builder/TableGridEditor';

it('moves the first table row below the last without changing its cells',()=>{
  const change=vi.fn();
  const rows=['First','Middle','Last'].map(name=>({cells:[name,name+' details']}));
  render(<TableGridEditor rows={rows} change={change} maxRows={5} maxColumns={4} maxLength={50}/>);
  const [from,,to]=screen.getAllByRole('rowheader');
  expect(from).toHaveAttribute('draggable','true');
  const dataTransfer={setData:vi.fn()};
  fireEvent.dragStart(from!,{dataTransfer});
  fireEvent.dragOver(to!,{dataTransfer});
  fireEvent.drop(to!,{dataTransfer});
  expect(change).toHaveBeenCalledExactlyOnceWith([rows[1],rows[2],rows[0]]);
});

it('lets an editor drag a repeated item without treating text input as a handle',()=>{
  const change=vi.fn();
  render(<ListField label="Points" id="items" field={{kind:'strings',max:200,maxCount:6,label:'Points'}}
    value={['One','Two','Three']} entry={()=>null} change={change}/>);
  const grips=document.querySelectorAll('[data-card-move]');
  expect(grips).toHaveLength(3);
  const dataTransfer={setData:vi.fn()};
  fireEvent.dragStart(grips[0]!,{dataTransfer});
  fireEvent.drop(grips[2]!,{dataTransfer});
  expect(change).toHaveBeenCalledExactlyOnceWith(['Two','Three','One']);
  expect(screen.getAllByRole('textbox')[0]!.closest('[draggable=true]')).toBeNull();
});

it('offers a reversible crop on a loaded picture and never replaces it on cancel',()=>{
  const change=vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <BuilderPictureField label="Picture" value="https://example.test/picture.webp" change={change}/>
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Position and crop'}));
  expect(screen.getByRole('dialog',{name:'Position and crop'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
  expect(change).not.toHaveBeenCalled();
});
