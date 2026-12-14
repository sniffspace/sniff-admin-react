import { useCallback, useEffect, useRef, useState } from 'react';
import {writeTableCell} from './tableCells';
import { PageSeoPanel } from './PageSeoPanel';
import { ArrowLeft, ChevronDown, ChevronRight, Eye, LayoutGrid, Monitor, Plus, Redo2, Settings2, Smartphone, Tablet, Undo2 } from 'lucide-react';
import { useBlocker, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button, LinkButton } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import {EditorPopover as Modal} from './EditorPopover';
import { toast } from '@/hooks/useToast';
import {layerFields} from './layerFields';
import {MediaRights} from './MediaGallery';
import {BuilderPictureField, PictureBase} from './BuilderPictureField';
import {TemplatePreviewBar} from './TemplatePreviewBar';
import { DesignLibrary, type LibraryMode } from './DesignLibrary';
import { MoreActions, LayerActions, type MenuPoint } from './LayerActions';
import {makeStructure} from './sectionStructures';
import {LayerTreeHeader} from './LayerTreeHeader';
import {SectionLayoutPicker} from './SectionLayoutPicker';
import { cloneLayers, layerName, makeLayer } from '../app-pages/nativeDesign';
import { BlockFields } from './BlockFields';
import {InspectorTabs} from './InspectorTabs';
import { builderApi, builderPath, type Catalogue } from './api';
import { editLayer, findLayer, moveLayer, parentLayer, type BuilderContent, type Layer } from './layers';
import { SavedSectionFields } from './SavedSectionFields';
import { MenuFields, NoticeFields, SocialFields } from './MenuFields';
import { relocateLayer } from './relocate';
import { VisualCanvas, type CanvasDevice } from './VisualCanvas';
import styles from './Builder.module.css';

interface Props { defaultNotice?: BuilderContent['notice']; pictureBase?:string|null; canPublish?:boolean; canSaveTemplate?:boolean; publicUrl?:string|null; sharedPart?: 'header'|'footer'; pageName?: string; pageKey: string; initial: BuilderContent; marker: string; catalogue: Catalogue; frameUrl?: string | null }

/** Edits nested page layers while preserving the original content and the draft's optimistic lock. */
export function BuilderCanvas({ pageKey, initial, marker, catalogue, frameUrl, pageName, sharedPart, defaultNotice, canPublish=false, canSaveTemplate=false, publicUrl, pictureBase=null }: Props) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [previewSignedIn, setPreviewSignedIn] = useState(false);
  const [content, setContent] = useState(initial);
  const [past, setPast] = useState<BuilderContent[]>([]);
  const [future, setFuture] = useState<BuilderContent[]>([]);
  const [folded,setFolded]=useState<Set<string>>(new Set());
  const [selected, setSelected] = useState(initial.sections[0]?.id ?? '');
  const [library, setLibrary] = useState<LibraryMode|null>(null);
  const [trial,setTrial]=useState<{doc:BuilderContent;name:string;id:string}|null>(null);
  const [insertedTable, setInsertedTable] = useState<string>();
  const [choosing,setChoosing]=useState(false);
  const [append,setAppend]=useState(false);
  const [scope,setScope]=useState('');
  const [menu,setMenu]=useState<MenuPoint|null>(null);
  const [inspecting,setInspecting]=useState(false);
  const [rename,setRename]=useState<string|null>(null);
  const [confirmPublish,setConfirmPublish]=useState(false);
  const [seoOpen,setSeoOpen] = useState(false);
  const [side,setSide]=useState<'layers'|'settings'>(sharedPart ? 'settings' : 'layers');
  const [published,setPublished]=useState(false);
  const [device, setDevice] = useState<CanvasDevice>('desktop');
  const [pane, setPane] = useState<'layers' | 'canvas' | 'settings'>('canvas');
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const leaving = useRef(false);
  const dragged = useRef<{ parent: string; id: string; index: number } | null>(null);
  const [baseMarker,setBaseMarker] = useState(marker);
  const [baseline,setBaseline] = useState(initial);
  const dirty = content !== baseline;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const layer = findLayer(content.sections, selected);
  const select = useCallback((id: string) => {
    if (!findLayer(content.sections, id)) return;
    setSelected(id);
    setInspecting(true);setSide('layers');setPane('canvas');
  }, [content.sections]);
  function change(next: BuilderContent) {
    if (next === content || busy.current || trial) return;
    setPast([...past.slice(-39), content]); setFuture([]); setContent(next); setError('');
  }
  function add(kind: string) {
    if (busy.current || !catalogue[kind]) return;
    const top = kind === 'section' || catalogue[kind]?.top;
    if(kind==='section'){setLibrary(null);setChoosing(true);setPane('canvas');return;}
    const next = makeLayer(kind,Boolean(catalogue[kind]?.holds));
    const container = layer && (catalogue[layer.type]?.holds ? layer : parentLayer(content.sections, layer.id));
    if (top) change({ ...content, sections: [...content.sections, next] });
    else if (container) change(editLayer(content, container.id, (node) => ({ ...node, blocks: [...node.blocks ?? [], next] })));
    else change({ ...content, sections: [...content.sections, { id: crypto.randomUUID(), type: 'section', v: 1, props: {}, blocks: [next] }] });
    setSelected(next.id);setSide('settings');
    setLibrary(null);
    setPane('settings');
  }
  async function save() {
    if (busy.current) return;
    busy.current = true; setSaving(true); setError('');
    try {
      if (sharedPart) await builderApi.saveShared(pageKey, baseMarker, content);
      else await builderApi.save(pageKey, baseMarker, content);
      leaving.current = true;
      await cache.invalidateQueries({ queryKey: sharedPart ? ['builder-entry','shared_part',pageKey] : ['builder-entry', pageKey], refetchType: sharedPart ? 'active' : 'none' });
      void cache.invalidateQueries({ queryKey: ['builder-pages'] });
      void cache.invalidateQueries({ queryKey: ['app-pages'] });
      toast.success('Draft saved'); navigate(sharedPart ? builderPath+'/site/'+sharedPart : `${builderPath}/${pageKey}`, { replace: true });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The draft could not be saved. Your changes are still here.'); }
    finally { busy.current = false; setSaving(false); }
  }
  async function publishCurrent(){
    if(busy.current || !canPublish)return;
    busy.current=true;setSaving(true);setError('');
    try{
      let token=baseMarker;
      if(dirty || token==='none'){
        const saved=sharedPart?await builderApi.saveShared(pageKey,token,content):await builderApi.save(pageKey,token,content);
        token=saved.draft_token;setBaseMarker(token);setBaseline(content);
      }
      const result=sharedPart?await builderApi.publishShared(pageKey,token):await builderApi.publish(pageKey,token);
      setBaseline(content);setBaseMarker('none');setPublished(true);
      await Promise.all([['app-pages'],['builder-pages'],['builder-entry']].map(queryKey=>cache.invalidateQueries({queryKey,refetchType:'none'})));
      toast.success('Version '+result.version+' published');
    }catch(failure){setError(failure instanceof Error?failure.message:'The page could not be published. Your changes are still here.');}
    finally{busy.current=false;setSaving(false);setConfirmPublish(false);}
  }
  function tree(nodes: Layer[], parent = '') {
    return <ul className={styles.tree}>{nodes.map((node, i) => <li key={node.id} draggable={!saving} onContextMenu={e=>{e.preventDefault();e.stopPropagation();setSelected(node.id);setMenu({id:node.id,x:e.clientX,y:e.clientY});}}
      onDragStart={(e) => { e.stopPropagation(); dragged.current = { parent, id: node.id, index: i }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', node.id); }}
      onDragOver={(e) => { if (dragged.current) e.preventDefault(); }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const source = dragged.current; dragged.current = null; if (!source) return;
        if (source.parent === parent) change(moveLayer(content, source.id, i - source.index));
        else if (catalogue[node.type]?.holds) change(relocateLayer(content,source.id,node.id,node.blocks?.length ?? 0,type=>Boolean(catalogue[type]?.holds)));
        else change(relocateLayer(content,source.id,parent,i,type=>Boolean(catalogue[type]?.holds))); }}
      onDragEnd={() => { dragged.current = null; }}>
      <div className={styles.layer}>{Boolean(node.blocks?.length)&&<button type="button" aria-label={(folded.has(node.id)?'Expand ':'Collapse ')+layerName(node)} aria-expanded={!folded.has(node.id)} onClick={()=>setFolded(old=>{const next=new Set(old);if(next.has(node.id))next.delete(node.id);else next.add(node.id);return next;})}>{folded.has(node.id)?<ChevronRight size={14}/>:<ChevronDown size={14}/>}</button>}<button type="button" className={styles.select} aria-pressed={node.id === selected} onClick={() => select(node.id)}>{node.advanced?.label ? layerName(node) : catalogue[node.type]?.label || layerName(node)}
        {typeof node.props?.text === 'string' && <small>{node.props.text}</small>}</button>
        <MoreActions name={layerName(node)} open={(x,y)=>{setSelected(node.id);setMenu({id:node.id,x,y});}}/>
        <button type="button" aria-label={`Move ${catalogue[node.type]?.label ?? node.type} up`} disabled={!i} onClick={() => change(moveLayer(content, node.id, -1))}>↑</button>
        <button type="button" aria-label={`Move ${catalogue[node.type]?.label ?? node.type} down`} disabled={i === nodes.length - 1} onClick={() => change(moveLayer(content, node.id, 1))}>↓</button></div>
      {node.blocks?.length && !folded.has(node.id) ? tree(node.blocks, node.id) : null}
    </li>)}</ul>;
  }
  const collect = (nodes: Layer[]): Layer[] => nodes.flatMap(n => [n,...collect(n.blocks ?? [])]);
  const places = layer && layer.type !== 'section' && !catalogue[layer.type]?.top ? collect(content.sections).filter(n => catalogue[n.type]?.holds && n.id !== layer.id && parentLayer(content.sections,layer.id)?.id !== n.id && !findLayer(layer.blocks ?? [],n.id)) : [];
  const openLibrary=(mode:LibraryMode,atEnd=false)=>{setAppend(atEnd);setScope('');setLibrary(mode);};
  const withSections=(sections:Layer[])=>{
    const current=content.sections.findIndex(n=>n.id===selected || findLayer(n.blocks??[],selected));const at=append||current<0?content.sections.length:current+1;
    return {...content,sections:[...content.sections.slice(0,at),...sections,...content.sections.slice(at)]};
  };
  const addStructure=(id:string)=>{const section=makeStructure(id);if(!section||busy.current)return;change({...content,sections:[...content.sections,section]});setSelected(section.blocks?.[0]?.blocks?.[0]?.id??section.id);setSide('layers');setPane('canvas');setChoosing(false);};
  const insertInto=useCallback((id:string)=>{const node=findLayer(content.sections,id);if(!busy.current && node && catalogue[node.type]?.holds){setSelected(id);setLibrary('blocks');}},[catalogue,content.sections]);
  const menuLayer=menu?findLayer(content.sections,menu.id):undefined;
  const fileSections=()=>{const item=scope?findLayer(content.sections,scope):undefined;return item && !catalogue[item.type]?.top && item.type!=='section' ? [{id:'template-section',type:'section',v:1,blocks:[item]}] : item ? [item] : content.sections;};
  const duplicate=(node:Layer)=>{
    const [copy]=cloneLayers([node]);if(!copy)return;
    const parent=parentLayer(content.sections,node.id);
    const insert=(siblings:Layer[])=>siblings.flatMap(n=>n.id===node.id?[n,copy]:[n]);
    change(parent?editLayer(content,parent.id,p=>({...p,blocks:insert(p.blocks??[])})):{...content,sections:insert(content.sections)});setSelected(copy.id);
  };
  const settings=layer && <InspectorTabs key={layer.id} layer={layer} change={updated=>change(editLayer(content,layer.id,()=>updated))} initial={['section','columns','box','grid'].includes(layer.type)?'layout':'content'} layout={['columns','grid'].includes(layer.type)?<BlockFields fields={layerFields(layer,catalogue)} values={layer.props??{}} change={props=>change(editLayer(content,layer.id,n=>({...n,props})))}/>:undefined}>{layer.type==='saved_section'?<SavedSectionFields value={String(layer.props?.key??'')} change={key=>change(editLayer(content,layer.id,n=>({...n,props:{...n.props,key}})))}/>:<BlockFields key={layer.id} onRemovePicture={layer.type==='picture'?()=>{change(editLayer(content,layer.id,()=>null));setInspecting(false);setSelected('');setSide('layers');}:undefined} fields={layerFields(layer,catalogue)} values={layer.props??{}} change={props=>change(editLayer(content,layer.id,n=>({...n,props})))}/>}{Array.isArray(layer.blocks)&&<Button size="sm" onClick={()=>insertInto(layer.id)}>Add block here</Button>}</InspectorTabs>;
  return <MediaRights.Provider value={{edit:canSaveTemplate,publish:canPublish}}><PictureBase.Provider value={pictureBase}>
    <div className={styles.workbar} role="group" aria-label="Page editing tools">
      <div className={styles.toolgroup}>
        <LinkButton to={builderPath} variant="ghost" size="sm" icon={<ArrowLeft size={15}/>}>Back to pages</LinkButton><span className={styles.pageCaption}>{pageName || (sharedPart ? 'Site '+sharedPart : 'Page editor')}</span>
        <Button variant="secondary" icon={<Plus size={15}/>} disabled={saving||preview} onClick={()=>openLibrary('blocks')}>Add block</Button>
        <Button variant="ghost" disabled={saving||preview} onClick={()=>openLibrary('templates')}>Templates</Button><Button variant="ghost" icon={<Undo2 size={16} />} disabled={!past.length || saving || Boolean(trial)} onClick={() => { setFuture([content, ...future]); setContent(past[past.length - 1] ?? content); setPast(past.slice(0, -1)); }}>Undo</Button>
        <Button variant="ghost" icon={<Redo2 size={16} />} disabled={!future.length || saving || Boolean(trial)} onClick={() => { setPast([...past, content]); setContent(future[0] ?? content); setFuture(future.slice(1)); }}>Redo</Button>
      </div>
      <div className={styles.devices} role="group" aria-label="Canvas width">
        {([['desktop', Monitor], ['tablet', Tablet], ['phone', Smartphone]] as const).map(([key, Icon]) =>
          <button key={key} type="button" aria-label={key[0]!.toUpperCase() + key.slice(1) + ' preview'} aria-pressed={device === key} onClick={() => { setDevice(key); setPane('canvas'); }}><Icon size={16} aria-hidden="true" /></button>)}
      </div>
      <div className={styles.toolgroup}>
        <Button icon={<Eye size={16} />} aria-pressed={preview} onClick={() => { setPreview(!preview); setPane('canvas'); }}>{preview ? 'Back to editing' : 'Preview'}</Button>
        <Button variant="secondary" loading={saving} disabled={Boolean(trial)} onClick={() => void save()}>Save draft</Button>
        {canPublish && <Button variant="primary" disabled={saving || Boolean(trial) || (published && !dirty)} onClick={()=>setConfirmPublish(true)}>Publish</Button>}
        {published && publicUrl && <a href={publicUrl} target="_blank" rel="noopener noreferrer">View live page</a>}
      </div>
    </div>
    {error && <p role="alert">{error}</p>}
    {!preview && <div className={styles.mobilePanes} role="group" aria-label="Editor panels">
      {(['layers', 'canvas', 'settings'] as const).map((p) => <button type="button" key={p} aria-pressed={p === pane} onClick={() => setPane(p)}>{p[0]!.toUpperCase() + p.slice(1)}</button>)}
    </div>}
    {!preview&&<div className={styles.sideTabs} role="group" aria-label="Editing panel"><button type="button" aria-pressed={side==='layers'} onClick={()=>setSide('layers')}>Layers</button><button type="button" aria-pressed={side==='settings'} onClick={()=>{if(layer && !sharedPart){setInspecting(true);setSide('layers');setPane('canvas');}else{setSide('settings');setPane('settings');}}}>Settings</button>{!sharedPart && <button type="button" aria-haspopup="dialog" onClick={() => setSeoOpen(true)}>SEO</button>}</div>}
    {!sharedPart && <PageSeoPanel key={pageKey} open={seoOpen} close={() => setSeoOpen(false)} pageKey={pageKey} builder canSave={canPublish}/>} 
    <div className={styles.workspace} data-side={side} data-pane={pane} data-preview={preview}>
      {!preview && <section className={styles.layerPanel} aria-label="Layers">
        <LayerTreeHeader collapse={()=>setFolded(new Set(collect(content.sections).filter(n=>n.blocks?.length).map(n=>n.id)))} expand={()=>setFolded(new Set())}/>
        {content.sections.length ? tree(content.sections) : <p>No sections yet.</p>}
        <Button size="sm" icon={<Plus size={15} />} disabled={saving} onClick={() => add('section')}>Add section</Button>
      </section>}
      <section data-builder-canvas="" aria-label="Page canvas" className={styles.canvasPanel}>
        <h2><LayoutGrid size={17} aria-hidden="true" />Page canvas</h2>
        {choosing&&<SectionLayoutPicker choose={addStructure} close={()=>setChoosing(false)}/>}
        {trial&&<TemplatePreviewBar name={trial.name} cancel={()=>setTrial(null)} insert={()=>{setPast([...past.slice(-39),content]);setFuture([]);setContent(trial.doc);setSelected(trial.id);setTrial(null);}}/>}
        {content.sections.length || sharedPart || frameUrl ? <VisualCanvas key={frameUrl ?? ''} src={frameUrl || ''} device={device} content={trial?.doc??content} reveal={trial?.id ?? insertedTable} onCell={edit=>change(editLayer(content,edit.id,node=>writeTableCell(node,edit)))} onCanvasInsert={mode=>{if(typeof mode!=='string')return;if(mode==='table'){const node=makeLayer('table');const section={...makeLayer('section'),blocks:[node]};change({...content,sections:[...content.sections,section]});setSelected(node.id);setInsertedTable(node.id);setInspecting(false);}else if(mode.startsWith('structure:'))addStructure(mode.slice(10));else if(mode==='section')add('section');else if(mode==='import'||mode==='templates')openLibrary(mode,true);}} onAction={(id,action,x,y)=>{const n=findLayer(content.sections,id);if(!n)return;setSelected(id);if(action==='edit'){setInspecting(true);return;}if(action==='duplicate'){duplicate(n);return;}if(action==='delete'){change(editLayer(content,id,()=>null));setSelected('');return;}setMenu({id,x,y});}} selected={selected} preview={preview} pageKey={pageKey} pageName={pageName || (sharedPart ? 'Site '+sharedPart : pageKey)} sharedPart={sharedPart} previewSignedIn={previewSignedIn} onSelect={select} onInsert={insertInto} onText={(id,value)=>{const node=findLayer(content.sections,id); const field=node && catalogue[node.type]?.fields?.text; if (!busy.current && field?.kind === 'text' && value.length <= (field.max ?? 2000)) change(editLayer(content,id,n=>({...n,props:{...n.props,text:value}})));}} />
          : <div className={styles.emptyCanvas}><LayoutGrid size={28} aria-hidden="true" /><p>This page has no sections yet.</p>
            {!preview && <Button onClick={() => add('section')} disabled={saving}>Add first section</Button>}</div>}
      </section>
      {!preview && <section className={styles.inspector} aria-label={sharedPart ? 'Site design settings' : 'Block settings'}>
        <Button size="sm" variant="ghost" icon={<ArrowLeft size={14}/>} onClick={()=>{setSide('layers');setPane('layers');}}>Back to Layers</Button>
        {sharedPart && <label className={styles.form}>Preview menu as<select value={previewSignedIn ? 'member' : 'guest'} onChange={e => setPreviewSignedIn(e.target.value === 'member')}><option value="guest">Signed-out visitor</option><option value="member">Signed-in member</option></select></label>}
        {sharedPart === 'header' && <NoticeFields notice={content.notice ?? defaultNotice ?? { enabled: false, text: '', link_text: '', url: '' }} onChange={notice => change({ ...content, notice })} />}
        {sharedPart === 'header' && <details className={styles.form}><summary>Site pictures</summary>
          <BuilderPictureField label="Site logo" value={content.brand?.logo ?? ''} change={logo => change({ ...content, brand: { ...content.brand, logo } })} />
          <BuilderPictureField label="Default share picture" value={content.brand?.share_image ?? ''} change={share_image => change({ ...content, brand: { ...content.brand, share_image } })} />
        </details>}
        {sharedPart === 'footer' && <label className={styles.field}>
          <input type="checkbox" checked={content.phone_menus ?? Boolean(content.navigation?.length || Object.keys(content.social ?? {}).length)}
            onChange={event => change({ ...content, phone_menus: event.target.checked })} /> Show footer menus on phones
        </label>}
        {sharedPart === 'footer' && <SocialFields social={content.social ?? {}} onChange={social => change({ ...content, social })} />}
        {sharedPart && <MenuFields part={sharedPart} groups={content.navigation ?? []} change={navigation=>change({...content,navigation})} />}
        {(!sharedPart || layer) && <h2><Settings2 size={17} aria-hidden="true" />{layer ? catalogue[layer.type]?.label ?? layer.type : 'Block settings'}</h2>}{layer ? <>
        {!inspecting && settings}
        {places.length > 0 && <label className={styles.field}>Move to container<select value="" onChange={e => { if (e.target.value) change(relocateLayer(content,layer.id,e.target.value,Number.MAX_SAFE_INTEGER,type=>Boolean(catalogue[type]?.holds))); }}><option value="">Choose a container</option>{places.map(n => <option key={n.id} value={n.id}>{catalogue[n.type]?.label} · {n.advanced?.label ? String(n.advanced.label) : collect(content.sections).indexOf(n)+1}</option>)}</select></label>}
        {layer.from && <p>Older app versions keep this original section. Hide it on all devices to hide it there too.</p>}
        <Button variant="ghost" disabled={saving} onClick={() => { change(editLayer(content, layer.id, () => null)); setSelected(''); }}>Remove from draft</Button>
      </> : !sharedPart && <p>Select a block on the canvas or in Layers.</p>}</section>}
    </div>
    {library&&<DesignLibrary mode={library} onTry={(sections,name)=>{setTrial({doc:withSections(sections),name,id:sections[0]?.id??''});setPane('canvas');}} catalogue={catalogue} initialName={scope && layer?layerName(layer):pageName||'Page template'} canSave={canSaveTemplate} onClose={()=>setLibrary(null)} onAdd={add} onInsert={sections=>{change(withSections(sections));setSelected(sections[0]?.id??'');}} makeFile={()=>({format:'sniffspace-layout',version:1,name:pageName||'Page template',sections:fileSections()})}/>}
    {menu&&menuLayer&&<LayerActions point={menu} close={()=>setMenu(null)} actions={[
      {name:'Edit',run:()=>setInspecting(true)},{name:'Rename',run:()=>setRename(layerName(menuLayer))},{name:'Duplicate',run:()=>duplicate(menuLayer)},
      {name:'Save as template',run:()=>{setScope(menuLayer.id);setLibrary('save');}},
      {name:'Delete '+(menuLayer.type==='section'?'section':'block'),danger:true,run:()=>{change(editLayer(content,menuLayer.id,()=>null));setSelected('');}}
    ]}/>}
    {inspecting&&layer&&<Modal open title={layerName(layer)+' settings'} onClose={()=>{setInspecting(false);setSide('layers');setPane('layers');}}>{settings}</Modal>}
    {rename!==null&&layer&&<Modal open title="Rename layer" onClose={()=>setRename(null)}><label>Layer name<input maxLength={100} value={rename} onChange={e=>setRename(e.target.value)}/></label><Button disabled={!rename.trim()||/[<>]/.test(rename)} onClick={()=>{change(editLayer(content,layer.id,n=>({...n,advanced:{...n.advanced,label:rename.trim()}})));setRename(null);}}>Save name</Button></Modal>}
    <ConfirmDialog open={confirmPublish} title={'Publish '+(pageName||'page')+'?'} message="Visitors will see this version when they open the page." confirmLabel="Publish" busy={saving} onCancel={()=>setConfirmPublish(false)} onConfirm={()=>void publishCurrent()}/>
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="Your unsaved changes will be lost." confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
  </PictureBase.Provider></MediaRights.Provider>;
}
