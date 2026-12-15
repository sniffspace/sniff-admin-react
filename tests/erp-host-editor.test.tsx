import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NativeDesigner } from '@/modules/app-pages/NativeDesigner';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PropertiesPanel } from '@/modules/app-pages/SectionEditor';
import { liveTargets } from '@/modules/app-pages/liveTargets';
import { copyOf } from '@/modules/app-pages/listOps';
import { DESIGN_PATH, portableSection, type Design } from '@/modules/app-pages/nativeDesign';
import { problemsOf, type Values } from '@/modules/app-pages/pageParts';
import type { AppPage } from '@/modules/app-pages/api';
import type { ComponentProps } from 'react';

const root = 'sections/successful_hosts_section/data/items';
const title = 'sections/hero_section/data/primary_cta';
const link = 'sections/hero_section/data/button_url';
const card = { _id: 'first', origin: 0, title: 'My place', location: 'Brisbane', youtube_url: 'https://youtu.be/8FPianrBP3o' };
const fields = [{ path: root, label: 'Host videos', entry: 'Video', of: 'object', kind: 'list', value: [], fixed: false, min: 0, max: null,
  keys: [{key:'title',label:'Title',kind:'text'}, {key:'location',label:'Location',kind:'text'}, {key:'youtube_url',label:'YouTube URL',kind:'link',required:true,max:500}] }];
const page = { key:'become_host',name:'Host a Space',placeholders:[],sections:[
  {id:'successful_hosts_section', type:'video_cards',label:'Host videos',fields,switch:{path:'sections/successful_hosts_section/enabled'}},
  {id:'hero_section',label:'Banner',switch:{path:'sections/hero_section/enabled'},fields:[
    {path:title,label:'Button words',kind:'text',value:'Register'}, {path:link,kind:'link',label:'Button URL',value:'',max:500},
  ]},
]} as unknown as AppPage;
const values: Values = {[root]:[card], [title]:'Register', [link]:''};
const props = {page,values,problems:{},actions:{busy:false},onClose:()=>{},onChange:()=>{},onSelect:()=>{}} as unknown as ComponentProps<typeof PropertiesPanel>;

describe('Host a Space editing', () => {
  it('keeps a card identity on the card, title and body and never sends a section duplicate for these parts', () => {
    const targets = liveTargets(page, values);
    for (const part of ['', '/title', '/location', '/youtube_url']) {
      expect(targets.find(target => target.path === root + '/0' + part)).toMatchObject({entryId:'first', duplicateLabel:'Duplicate video'});
    }
    expect(targets.find(target => target.path === 'sections/successful_hosts_section/enabled')).not.toHaveProperty('duplicateLabel');
  });

  it('opens the complete video card when the player is picked and exposes its link in the canvas', () => {
    expect(liveTargets(page,values).find(t=>t.path===root+'/0/youtube_url')).toMatchObject({entryId:'first',editable:false});
    render(<PropertiesPanel {...props} selection={{kind:'entry',section:'successful_hosts_section',path:root,id:'first',property:'youtube_url'}}/>);
    expect(screen.getByDisplayValue('Brisbane')).toBeInTheDocument();
    expect(screen.getByDisplayValue(card.youtube_url)).toBeInTheDocument();
    expect(screen.getByRole('button',{name:/add a video/i})).toBeEnabled();
  });
  it('keeps the button label and destination together in the editing panel', () => {
    render(<PropertiesPanel {...props} selection={{kind:'field',section:'hero_section',path:title}}/>);
    expect(screen.getByDisplayValue('Register')).toBeInTheDocument();
    expect(screen.getByRole('textbox',{name:/button url/i})).toBeInTheDocument();
  });
  it('validates video and button destinations before saving', () => {
    expect(problemsOf(page,{...values,[link]:'#yard_section'})).toEqual({});
    for(const url of ['//example.test','javascript:void(0)','https://name@example.test','https://','#']) {
      expect(problemsOf(page,{...values,[link]:url})[link]).toBeTruthy();
    }
    for(const url of ['https://example.test/watch?v=12345678901','https://youtu.be/foo','https://youtu.be/8FPianrBP3o/'+'a'.repeat(500)]) {
      expect(problemsOf(page,{...values,[root]:[{...card,youtube_url:url}]})[root+'/0/youtube_url']).toBeTruthy();
    }
  });
  it('preserves both videos and their independent identities when copying a section', () => {
    const second=copyOf(card);
    expect(second._id).not.toBe(card._id);
    second.title='Another host';
    const section=portableSection(page.sections[0]!,{...values,[root]:[card,second]});
    const grid=section.blocks?.find(item=>item.type==='grid');
    const videos=grid?.blocks?.flatMap(box=>box.blocks?.filter(node=>node.type==='video')??[])??[];
    expect(videos.map(item=>item.props?.title)).toEqual(['My place','Another host']);
    expect(videos[0]?.props).toMatchObject({source:'youtube',video_id:'8FPianrBP3o'});
    expect(videos[0]?.id).not.toBe(videos[1]?.id);
  });
});

describe('Canvas actions for existing page content', () => {
  const host = 'successful_hosts_section';
  const layout = {
    version: 1, order: [host, 'custom'], hidden: [], names: { box: 'Stories' }, styles: {}, slots: { box: host },
    blocks: [{ id: 'custom', type: 'section', v: 1, blocks: [{ id: 'box', type: 'box', v: 1, blocks: [] }] }],
  };

  /**
   * Opens the menu from the same action sent by the visitor canvas.
   *
   * @param path - Original content path or custom block ID.
   * @param limit - Optional maximum number of rows.
   * @returns Draft and selection callbacks.
   */
  function menu(path: string, limit: number | null = null) {
    const onChange = vi.fn();
    const openEditor = vi.fn();
    const sample = structuredClone(page);
    Object.assign(sample.sections[0]!.fields[0]!, { max: limit });
    const input = {
      ...props, page: sample, values: { ...values, [DESIGN_PATH]: JSON.stringify(layout) }, selection: {kind:'page'},
      canvasAction: { path, action: 'menu', x: 50, y: 80, serial: 1 }, onChange, openEditor,
      onToggle: vi.fn(), onTry: vi.fn(), canSave: true, busy: false, onChooseStructure: vi.fn(), onCanvasHandled: vi.fn(),
    } as unknown as ComponentProps<typeof NativeDesigner>;
    render(<QueryClientProvider client={new QueryClient()}><NativeDesigner {...input} /></QueryClientProvider>);
    return { onChange, openEditor };
  }

  it('copies the nested original into an independent layer with its name and contents', () => {
    const { onChange } = menu('design/custom');
    fireEvent.click(screen.getByRole('menuitem', {name:'Duplicate'}));
    const saved = JSON.parse(onChange.mock.calls[0]![1]) as Design;
    expect(saved.blocks).toHaveLength(2);
    const copy = saved.blocks[1]?.blocks?.[0];
    expect(copy?.id).not.toBe('box');
    expect(copy?.advanced?.label).toBe('Stories');
    expect(JSON.stringify(copy)).toContain('8FPianrBP3o');
    expect(saved.slots).toEqual({box:host});
  });

  it('never promotes a missing or deleted card to a section action', () => {
    menu(root + '/9/title');
    expect(screen.queryByRole('menuitem', {name:/duplicate/i})).toBeNull();
  });

  it('inserts a new video after the selected host and opens its own editing form', () => {
    const {onChange,openEditor} = menu(root+'/0/youtube_url');
    fireEvent.click(screen.getByRole('menuitem', {name:'Add video after'}));
    const [path,rows]=onChange.mock.calls[0]!;
    expect(path).toBe(root);
    expect(rows[0]).toEqual(card);
    expect(rows[1]).toMatchObject({title:'',youtube_url:''});
    expect(rows[1]._id).not.toBe(card._id);
    expect(openEditor).toHaveBeenCalledWith({kind:'entry',section:host,path:root,id:rows[1]._id});
  });

  it('respects restricted list sizes for both ways of adding a row', () => {
    const {onChange}=menu(root+'/0/youtube_url',1);
    expect(screen.getByRole('menuitem',{name:'Duplicate video'})).toBeDisabled();
    expect(screen.getByRole('menuitem',{name:'Add video after'})).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
