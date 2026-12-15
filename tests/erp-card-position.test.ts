import { expect, it } from 'vitest';
import { DESIGN_PATH, makeLayer, withFieldChange, portableSection, type Design } from '@/modules/app-pages/nativeDesign';
import { copyOf, withoutIds } from '@/modules/app-pages/listOps';
import { insertLayers, sectionBoundary } from '@/modules/builder/layerInsertion';
import type { AppPageSection } from '@/modules/app-pages/api';

const section = 'benefits_cards_section';
const path = 'sections/'+section+'/data/cards';
const rows = [{_id:'a',origin:0,title:'First'},{_id:'b',origin:1,title:'Second'}];
const point = {id:path+'/1',side:'inside'} as const;
const empty:Design = {version:1,order:['banner',section],blocks:[],names:{},styles:{},hidden:[]};
const field = {kind:'list',of:'object',path,keys:[{key:'title',kind:'text'}]};
const source = {id:section,label:'Benefits',type:'icon_cards',fields:[field]} as unknown as AppPageSection;
const inserted = insertLayers(empty, [makeLayer('list')],point);

it('adds visible content inside the selected card, keeps section order and exports its content once',()=>{
  expect(inserted.order).toEqual(empty.order);
  const first = inserted.blocks[0]!;
  expect(inserted.rowSlots?.[first.id]).toBe(path+'/1');
  expect(first.blocks?.[0]?.props?.items).toEqual([{text:'First item'},{text:'Second item'}]);
  const next = insertLayers(inserted,[makeLayer('heading')],point);
  expect(next.blocks).toHaveLength(1);
  expect(next.blocks[0]?.blocks?.map(n=>n.type)).toEqual(['list','heading']);
  expect(sectionBoundary(next,point)).toEqual({id:section,side:'after'});
  expect(sectionBoundary(next,{id:first.blocks![0]!.id,side:'after'})).toEqual({id:section,side:'after'});
  const fields = {[path]:rows,[DESIGN_PATH]:JSON.stringify(next)};
  const portable = portableSection(source,fields);
  const cards = portable.blocks?.find(n=>n.type==='grid')?.blocks;
  expect(cards?.[0]?.blocks?.some(n=>n.type==='list')).toBe(false);
  expect(cards?.[1]?.blocks?.filter(n=>n.type==='list')).toHaveLength(1);
});

it('keeps nested content with the same row through copy, move and deletion with no orphaned blocks',()=>{
  const copy = copyOf(rows[1]!);
  const original = {[path]:rows,[DESIGN_PATH]:JSON.stringify(inserted)};
  const copied = withFieldChange(original,path,[...rows,copy]);
  const duplicate:Design = JSON.parse(String(copied[DESIGN_PATH]));
  expect(new Set(Object.values(duplicate.rowSlots!))).toEqual(new Set([path+'/1',path+'/2']));
  expect(new Set(duplicate.blocks.map(node=>node.blocks![0]!.id)).size).toBe(2);
  expect(withoutIds([copy])).toEqual([{origin:1,title:'Second'}]);
  const moved = withFieldChange(copied,path,[copy,rows[0]!]);
  const one:Design = JSON.parse(String(moved[DESIGN_PATH]));
  expect(Object.values(one.rowSlots!)).toEqual([path+'/0']);
  expect(one.blocks).toHaveLength(1);
  const gone:Design = JSON.parse(String(withFieldChange(moved,path,[rows[0]!])[DESIGN_PATH]));
  expect(gone.blocks).toEqual([]);
  expect(gone.order).toEqual(empty.order);
  expect(gone.hidden).toEqual([]);
});
