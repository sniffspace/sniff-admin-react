import { expect, it } from 'vitest';
import type { AppPage } from '@/modules/app-pages/api';
import { liveChange, liveTargets } from '@/modules/app-pages/liveTargets';
import type { Values } from '@/modules/app-pages/pageParts';

it('updates just the clicked card heading and keeps rich content in the field editor', () => {
  const path = 'sections/value_section/data/cards';
  const page = {page_fields:[],sections:[{fields:[{path,kind:'list',of:'object',keys:[
    {key:'title',kind:'text',max:12},{key:'body',kind:'text',format:'html',max:200}
  ]}]}]} as unknown as AppPage;
  const values:Values = {[path]:[{_id:'card',origin:0,title:'Our Vision',body:'<p>A safe space</p>'}]};
  const [heading, body] = liveTargets(page,values);
  expect(heading?.path).toBe(path+'/0/title');
  expect(liveChange(values,heading!,'New vision')).toEqual([{_id:'card',origin:0,title:'New vision',body:'<p>A safe space</p>'}]);
  expect(liveChange(values,heading!,'x'.repeat(13))).toBeUndefined();
  expect(body?.text).toBe('A safe space');
  expect(liveChange(values,body!,'New text')).toBeUndefined();
  expect(values[path]).toEqual([{_id:'card',origin:0,title:'Our Vision',body:'<p>A safe space</p>'}]);
});
