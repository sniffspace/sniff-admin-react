import { describe, expect, it } from 'vitest';
import { designOf } from '../src/modules/app-pages/nativeDesign';
import type { AppPage } from '../src/modules/app-pages/api';
import { insertionChoices, insertLayers, sectionBoundary, type InsertionTree } from '../src/modules/builder/layerInsertion';

const row = {id:'card', type:'heading', v:1, props:{text:'Card title'}};
const column = {id:'column',type:'box',v:1,blocks:[row]};
const root = {id:'group',type:'section',v:1,blocks:[column]};
const next = {id:'new',type:'text',v:1,props:{text:'New text'}};
const tree: InsertionTree = {order:['intro','group','end'],blocks:[root],hidden:['end']};

describe('Content insertion destinations', () => {
  it('exposes the real page body for pages without individually named sections', () => {
    for (const key of ['subscription_success','not_found','sitemap']) {
      const page = {key,sections:[]} as unknown as AppPage;
      expect(designOf(page,'').order).toEqual(['page_body']);
      const old = {...tree, version:1, names:{},styles:{}, order:['group']};
      expect(designOf(page,JSON.stringify(old)).order).toEqual(['page_body','group']);
      const saved = {...old,order:['group','page_body']};
      expect(designOf(page,JSON.stringify(saved)).order).toEqual(saved.order);
    }
  });
  it('keeps native cards connected when adding an independent block inside an original', () => {
    const doc = insertLayers(tree,[next],{id:'intro',side:'inside'});
    const wrapper = doc.blocks.find(layer => layer.id === doc.order[0])!;
    expect(wrapper.blocks?.[0]?.type).toBe('box');
    expect(wrapper.blocks?.[1]).toBe(next);
    expect(doc.slots?.[wrapper.blocks![0]!.id]).toBe('intro');
    expect(tree.order).toEqual(['intro','group','end']);
    expect(tree.slots).toBeUndefined();
  });
  it('supports siblings and children while full sections stay at valid page boundaries', () => {
    for (const side of ['before','after'] as const) {
      const result = insertLayers(tree,[next],{id:'card',side});
      expect(result.blocks[0]?.blocks?.[0]?.blocks).toEqual(side==='before' ? [next,row] : [row,next]);
      expect(sectionBoundary(tree,{id:'card',side})).toEqual({id:'group',side});
    }
    const added = insertLayers(tree,[next],{id:'column',side:'inside'});
    expect(added.blocks[0]?.blocks?.[0]?.blocks).toEqual([row,next]);
    const options = insertionChoices(tree,{intro:'Intro',end:'End'},false);
    expect(options.some(item=>item.point.id==='end')).toBe(false);
    expect(options.filter(item=>item.point.id==='card').map(item=>item.point.side)).toEqual(['before','after']);
    expect(insertionChoices(tree,{intro:'Intro'},true).some(item=>item.point.id==='card')).toBe(false);
  });
});
