import { expect, it } from 'vitest';
import type { AppPage } from '@/modules/app-pages/api';
import { liveChange, liveTargets } from '@/modules/app-pages/liveTargets';
import type { Values } from '@/modules/app-pages/pageParts';

it('can edit a formatted paragraph in a row and target the exact picture even with duplicate text', () => {
  const path = 'sections/story_rows_section/data/rows';
  const page = { sections: [{ fields: [{ path, kind:'list', of:'object', keys:[
    {key:'body', kind:'paragraphs', required:true}, {key:'image',kind:'picture'}] }] }] } as unknown as AppPage;
  const rows = [{_id:'one',origin:0,body:['<p>First</p>','<p>Shared <strong>words</strong></p>'],image:'dogs.webp'}];
  const values:Values = {[path]:rows};
  const targets = liveTargets(page,values);
  const paragraph = targets.find(item=>item.path === path+'/0/body/1');
  expect(paragraph?.text).toBe('Shared words');
  expect(liveChange(values,paragraph!,'<p>More <strong>parks</strong></p>','html')).toEqual([{...rows[0],body:['<p>First</p>','<p>More <strong>parks</strong></p>']}]);
  expect(targets.find(item=>item.path === path+'/0/image')?.kind).toBe('picture');
  expect(targets.find(item=>item.path === path+'/0')?.kind).toBe('row');
});
