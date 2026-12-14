import { expect, it } from 'vitest';
import { DESIGN_PATH, withFieldChange } from '../src/modules/app-pages/nativeDesign';
import type { Values } from '../src/modules/app-pages/pageParts';

it('keeps a hidden row and its hidden picture attached when neighbouring rows are moved or deleted', () => {
  const field = 'sections/hosting_safety_section/data/items';
  const first = { _id:'garden', origin:0, label:'Garden' };
  const second = { _id:'lawn', origin:1, label:'Lawn' };
  const elsewhere = 'sections/banner_section/data/title';
  const layout = {version:1,order:[],blocks:[],hiddenFields:[field+'/0',field+'/1/icon_url',elsewhere]};
  const original:Values = {[field]:[first,second],[DESIGN_PATH]:JSON.stringify(layout)};
  const reordered = withFieldChange(original,field,[second,first]);
  expect(JSON.parse(String(reordered[DESIGN_PATH])).hiddenFields).toEqual([field+'/1',field+'/0/icon_url',elsewhere]);
  const removed = withFieldChange(reordered,field,[second]);
  expect(JSON.parse(String(removed[DESIGN_PATH])).hiddenFields).toEqual([field+'/0/icon_url',elsewhere]);
  expect(JSON.parse(String(original[DESIGN_PATH]))).toEqual(layout);
});
