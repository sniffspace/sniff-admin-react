import { expect, it } from 'vitest';
import { designOf, exportDesign, makeLayer, portableSection } from '@/modules/app-pages/nativeDesign';
import { recoverArticleSections } from '@/modules/builder/articleTemplate';
import type { AppPage, AppPageSection } from '@/modules/app-pages/api';
import type { Layer } from '@/modules/builder/layers';

const legacy = { ...makeLayer('section'), advanced: { label: 'Blog' }, blocks: [
  { ...makeLayer('heading'), props: { text: 'Tips for dogs', level: 2 } },
  { ...makeLayer('rich_text'), props: { html: '<p>Browse &amp; read</p>' } },
] };

it('recovers only old article pairs and leaves the stored version and unrelated wording untouched', () => {
  const other = { ...legacy, advanced: { label: 'Our values' } };
  const content = [other, legacy];
  const next = recoverArticleSections(content);
  expect(next[1]?.blocks).toMatchObject([{ type: 'news_list', props: { title: 'Tips for dogs', cta_label: 'Browse & read' } }]);
  expect(next[0]).toEqual(other);
  expect(legacy.blocks).toHaveLength(2);
  expect(recoverArticleSections(next)).toEqual(next);
  expect(recoverArticleSections([{...legacy,blocks:[...legacy.blocks,makeLayer('picture')]}])[0]?.blocks).toHaveLength(3);
});

it('keeps the actual banner picture when only a wide or mobile picture exists and excludes hidden wording', () => {
  const root='sections/hero/data/';
  const paths=['web_background_image','mobile_background_image','title','description'];
  const section={id:'hero',label:'Welcome',heading:'Welcome',type:'hero_copy',switch:{path:'sections/hero/enabled'},
    fields:paths.map((key,i)=>({kind:i<2?'picture':'text',path:root+key}))} as unknown as AppPageSection;
  const values={ [root+'web_background_image']:'wide.webp',[root+'mobile_background_image']:'phone.webp',
    [root+'title']:'Welcome',[root+'description']:'Secret copy' };
  const result=portableSection(section,values,[root+'description']);
  expect(result.blocks?.filter(n=>n.type==='picture')).toHaveLength(1);
  expect(JSON.stringify(result)).toContain('wide.webp');
  expect(JSON.stringify(result)).not.toContain('Secret copy');
  expect(JSON.stringify(portableSection(section,{...values,[root+'web_background_image']:''}))).toContain('phone.webp');
});

it('retains each row picture and its description when the image key is not named image', () => {
  const path='sections/photos/data/cards';
  const section={id:'photos',label:'Photos',type:'value_cards',switch:{path:'sections/photos/enabled'},fields:[
    {kind:'list',of:'entry',path,keys:[{key:'title',kind:'text'},{key:'thumbnail',kind:'picture'},{key:'thumbnail_alt',kind:'text'}]},
  ]} as unknown as AppPageSection;
  const page={key:'about',sections:[section]} as AppPage;
  const rows=Array.from({length:30},(_,i)=>({origin:i,_id:'row'+i,title:'Same name',thumbnail:i+'.webp',thumbnail_alt:'Dog '+i}));
  const output=exportDesign(page,{[path]:rows},designOf(page,''),'Photos','photos');
  const walk=(nodes:Layer[]):Layer[]=>nodes.flatMap(n=>[n,...walk(n.blocks??[])]);
  const photos=walk(output.sections).filter(n=>n.type==='picture');
  expect(photos.map(n=>n.props?.src)).toEqual(rows.map(n=>n.thumbnail));
  expect(photos[29]?.props?.alt).toEqual('Dog 29');
});
