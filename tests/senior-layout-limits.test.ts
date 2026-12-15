import { expect, it, vi } from 'vitest';
import { parseLayout } from '@/modules/builder/layoutImport';
import type { Catalogue } from '@/modules/builder/api';
import type { AppPage } from '@/modules/app-pages/api';
import { renderHook, act } from '@testing-library/react';
import { usePageHistory } from '@/modules/app-pages/usePageHistory';

const catalogue: Catalogue = {
  section:{holds:true,fields:{},versions:[1],label:'Section'},
  box:{holds:true,fields:{},versions:[1],label:'Box'},
  button:{holds:false,fields:{href:{kind:'link',label:'Link'}},versions:[1],label:'Button'},
  list:{holds:false,fields:{items:{kind:'items',max:2,label:'Items',fields:{text:{kind:'text',max:5,label:'Label'}}}},versions:[1],label:'List'},
  news_list:{holds:false,fields:{title:{kind:'text',max:150,label:'Heading'},show_title:{kind:'bool',label:'Show heading'}},versions:[1],label:'Blog'},
};
const root = {id:'story',type:'section',v:1};
const file = { format:'sniffspace-layout',version:1,name:'Stories',sections:[root] };
const page = {key:'about',page_fields:[],sections:[{id:'team',fields:[
  {path:'sections/team/data/cards',kind:'list',of:'object',keys:[{key:'title',kind:'text'}]},
  {path:'sections/team/data/list',kind:'list',of:'block'},
],switch:{path:'sections/team/enabled'}}]} as unknown as AppPage;
const layout = {version:1,order:['team'],hidden:[],styles:{},names:{},blocks:[]};
const read = (sections:unknown) => parseLayout(JSON.stringify({...file,sections}),catalogue);

it.each([499,500,501])('checks %i sections without cloning oversized trees', count => {
  const attempt = () => read(Array.from({length:count},(_,i)=>({...root,id:'s'+i})));
  if (count > 500) expect(attempt).toThrow();
  else expect(attempt().sections).toHaveLength(count);
});
it.each([11,12,13])('checks %i levels without truncating nested cards', count => {
  let blocks:unknown[] = [];
  for (let i=0;i<count;i++) blocks=[{type:'box',id:'n'+i,v:1,blocks}];
  const attempt = () => read([{...root,blocks}]);
  if (count>12) expect(attempt).toThrow();
  else expect(attempt().sections[0]?.blocks).toEqual(blocks);
});
it.each(['https://example.test/help','/walk','#section','mailto:team@example.test','tel:+61234567890'])('accepts a supported %s link',href => {
  const blocks=[{id:'go',type:'button',v:1,props:{href}}];
  expect(read([{...root,blocks}]).sections[0]?.blocks).toEqual(blocks);
});
it('keeps the Blog feed in a portable copy when moving to a different page',()=>{
  const props = {title:'Latest articles',show_title:true};
  const sections=[{...root,blocks:[{id:'news',type:'news_list',v:1,props}]}];
  const result=parseLayout(JSON.stringify({...file,sections,native:{key:'home'}}),catalogue,'about',page);
  expect(result.sections).toEqual(sections);
});
it.each([null,[null],[{title:{}}]])('declines malformed repeated entries before the editor changes',value=>{
  const native={key:'about',design:layout,fields:{'sections/team/data/cards':value}};
  expect(()=>parseLayout(JSON.stringify({...file,native}),catalogue,'about',page)).toThrow();
});
it('validates repeated text and legal clauses and keeps the original card placement',()=>{
  const design={...layout,blocks:[root],rowSlots:{story:'sections/team/data/cards/0'}};
  const fields={'sections/team/data/cards':[{title:'Jo'}],'sections/team/data/list':[{type:'bullets',items:[{html:'Terms',children:[]}]}]};
  const native={key:'about',design,fields};
  expect(parseLayout(JSON.stringify({...file,native}),catalogue,'about',page).native).toEqual(native);
});
it('rejects malformed JSON, unsafe map keys and invalid nested field shapes',()=>{
  expect(()=>parseLayout('{',catalogue)).toThrow('Choose a valid');
  expect(()=>parseLayout(JSON.stringify({...file,constructor:{}}),catalogue)).toThrow();
  const block={id:'items',type:'list',v:1,props:{items:[{text:123}]}};
  expect(()=>read([{...root,blocks:[block]}])).toThrow();
});
it('restores a complete layout as one action, caps history and discards redo after branching',()=>{
  const {result}=renderHook(usePageHistory);
  act(()=>result.current.reset({title:'Original',enabled:true}));
  act(()=>result.current.replace({title:'Changed',enabled:false}));
  act(()=>result.current.travel('undo'));
  expect(result.current.values).toEqual({title:'Original',enabled:true});
  act(()=>result.current.update('title','Another'));
  expect(result.current.canRedo).toBe(false);
  act(()=>{for(let i=0;i<45;i++) result.current.update('key'+i,'value');});
  act(()=>{for(let i=0;i<40;i++) result.current.travel('undo');});
  expect(result.current.canUndo).toBe(false);
  expect(result.current.values.key4).toBe('value');
  expect(result.current.values.key5).toBeUndefined();
});
it('groups rapid typing and separates a later change',()=>{
  const time=vi.spyOn(Date,'now').mockReturnValue(1000);
  try {
    const {result}=renderHook(usePageHistory);
    act(()=>result.current.reset({text:'A'}));
    act(()=>{result.current.update('text','Ab');result.current.update('text','Abc');});
    time.mockReturnValue(1850);
    act(()=>result.current.update('text','Next'));
    act(()=>result.current.travel('undo'));
    expect(result.current.values.text).toBe('Abc');
    act(()=>result.current.travel('undo'));
    expect(result.current.values.text).toBe('A');
  } finally {time.mockRestore();}
});
