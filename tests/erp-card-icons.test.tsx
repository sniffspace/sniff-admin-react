import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PropertiesPanel } from '@/modules/app-pages/SectionEditor';
import { liveTargets } from '@/modules/app-pages/liveTargets';
import type { ComponentProps } from 'react';

const path = 'sections/benefits_cards_section/data/cards';
const card = {origin:0,_id:'card1',icon:'bone-icon',icon_url:'',title:'Earn'};
const slot = {key:'icon_url',label:'Icon',kind:'picture'};
const keys = [{key:'icon',kind:'icon',label:'Icon',options:['bone-icon']},slot,{key:'title',kind:'text',label:'Title'}];
const field = {path,label:'Cards',entry:'Card',kind:'list',of:'object',keys,value:[card],min:0,max:null};
const onPicture = vi.fn();
const props = {
  page:{key:'benefits',sections:[{id:'benefits_cards_section',fields:[field]}]},
  selection:{kind:'entry',section:'benefits_cards_section',path,id:'card1',property:'icon_url'},
  values:{[path]:[card]}, problems:{}, actions:{busy:false,uploadsReady:true,pictureUrl:(name:string)=>name||null,onPicture},
  onChange:vi.fn(),onClose:vi.fn(),onSelect:vi.fn(),
} as unknown as ComponentProps<typeof PropertiesPanel>;

it('offers a single icon upload, replaces it and restores the built-in icon for the selected card only', () => {
  const {rerender} = render(<PropertiesPanel {...props}/>);
  expect(screen.queryByRole('combobox',{name:'Icon'})).toBeNull();
  expect(screen.getByText('Upload icon')).toBeVisible();
  const input = screen.getByLabelText('Icon');
  const file = new File(['local'],'icon.png',{type:'image/png'});
  fireEvent.change(input,{target:{files:[file]}});
  expect(onPicture).toHaveBeenCalledWith(path+'/0/icon_url',path+'/0/icon_url',file,expect.any(Function));
  const values = {[path]:[{...card,_id:'other'},{...card,icon_url:'pages/photo-123456789abc.webp'}]};
  rerender(<PropertiesPanel {...props} values={values}/>);
  expect(screen.getByText('Replace icon')).toBeVisible();
  expect(screen.getByRole('presentation')).toHaveAttribute('src','pages/photo-123456789abc.webp');
  fireEvent.click(screen.getByRole('button',{name:'Restore original icon'}));
  expect(props.onChange).toHaveBeenCalledWith(path,[values[path][0],card]);
  expect(liveTargets(props.page,values).find(x=>x.path===path+'/1/icon_url')).toMatchObject({kind:'picture',entryId:'card1',duplicateLabel:'Duplicate card'});
});
