import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Columns2, FileDown, FileUp, Grid2X2, LayoutTemplate, Search } from 'lucide-react';
import { EditorPopover as Modal } from './EditorPopover';
import { Button } from '@/components/ui';
import { http } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import {MediaGallery} from './MediaGallery';
import {TemplateThumbnail} from './TemplateThumbnail';
import {BuilderPictureField} from './BuilderPictureField';
import {editLayer} from './layers';
import { builderApi, type Catalogue } from './api';
import { cloneLayers, downloadLayout, type LayoutFile } from '../app-pages/nativeDesign';
import type { Layer } from './layers';
import styles from './DesignTools.module.css';

const priority=['heading','rich_text','text','picture','button','box','columns','grid','section'];
const blockOrder=(kind:string)=>{const index=priority.indexOf(kind);return index<0?priority.length:index;};
export type LibraryMode='blocks'|'templates'|'import'|'save'|'media';
type Props={mode:LibraryMode;catalogue:Catalogue;initialName:string;canSave:boolean;onClose:()=>void;
  onTry?:(layers:Layer[],name:string)=>void;onAdd:(kind:string)=>void;onInsert:(layers:Layer[],file?:LayoutFile)=>void;makeFile:()=>LayoutFile;pageKey?:string;onRestore?:(file:LayoutFile)=>void};

/** Chooses a block, inserts a responsive template, or saves and imports a portable design. */
export function DesignLibrary({mode,catalogue,initialName,canSave,onClose,onAdd,onInsert,makeFile,pageKey,onRestore,onTry}:Props) {
  const [tab,setTab]=useState(mode);const [search,setSearch]=useState('');const [name,setName]=useState(()=>{const value=initialName.replace(/\b(?:copies|copy|blocks?|sections?)\b/gi,'').replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9 '’-]/g,' ').replace(/\s+/g,' ').trim();return (value && value.toLowerCase()!=='new' && /^[A-Za-zÀ-ÖØ-öø-ÿ]/.test(value)?value:'Page layout').slice(0,50);});
  const [sample,setSample]=useState<{name:string;sections:Layer[];choice?:string;variants?:{key:string;name:string;sections:Layer[]}[]}|null>(null);
  const flatten=(nodes:Layer[]):Layer[]=>nodes.flatMap(node=>[node,...flatten(node.blocks??[])]);
  const [matchingFile,setMatchingFile]=useState<LayoutFile|null>(null);
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');const cache=useQueryClient();
  const builtins=useQuery({queryKey:['builder-layout-templates'],queryFn:({signal})=>builderApi.layoutTemplates(signal),enabled:tab==='templates',staleTime:300000});
  const [libraryPage,setLibraryPage]=useState(1);const [category,setCategory]=useState('All');
  const library=useQuery({queryKey:['editor-template-library',search,libraryPage],queryFn:({signal})=>http.get<{rows:{key:string;name:string;live_version:number;draft_version:number|null}[];total_pages:number}>('/builder/library/template',{params:{search,page:libraryPage,per_page:10,sort:'name',order:'asc'},signal}),enabled:tab==='templates'});
  const fail=(e:unknown)=>setError(e instanceof Error?e.message:'The template could not be opened.');
  const matches=(text:string)=>text.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  const insert=(sections:Layer[],file?:LayoutFile)=>{onInsert(cloneLayers(sections),file);onClose();};
  const tryTemplate=(sections:Layer[],label:string)=>{if(onTry){onTry(cloneLayers(sections),label);onClose();}else insert(sections);};
  const openSaved=async(key:string,version:number)=>{setBusy(true);setError('');try{const value=await http.get<{content:{sections:Layer[]}}>('/builder/template/'+encodeURIComponent(key)+'/versions/'+version);tryTemplate(value.content.sections,key.replaceAll('_',' '));}catch(e){fail(e);}finally{setBusy(false);}};
  const save=async()=>{if(busy)return;setBusy(true);setError('');try{
    if(!/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9 '’-]{1,49}$/.test(name.trim()))throw new Error('Use a name of 2 to 50 characters, starting with a letter. Spaces, apostrophes and hyphens are allowed.');
    const content={sections:makeFile().sections};
    await http.post('/builder/library/template',{name:name.trim(),description:'',content},{quiet:true});
    await cache.invalidateQueries({queryKey:['editor-template-library']});toast.success('Template saved',name.trim());onClose();
  }catch(e){fail(e);}finally{setBusy(false);}};
  const importFile=async(file?:File)=>{if(!file)return;setBusy(true);setError('');try{
    if(file.size>4*1024*1024)throw new Error('Choose a template smaller than 4 MB.');
    const data=JSON.parse(await file.text()) as LayoutFile;
    if(data.format!=='sniffspace-layout' || data.version!==1 || !Array.isArray(data.sections))throw new Error('Choose a Sniffspace layout JSON file.');
    const ids=new Set<string>();const check=(nodes:Layer[],depth:number)=>{if(depth>12)throw new Error('This template is nested too deeply.');
      for(const node of nodes){if(!node || typeof node.id!=='string' || ids.has(node.id) || !Object.hasOwn(catalogue,node.type) || !catalogue[node.type]?.versions.includes(node.v))throw new Error('This template contains an unsupported or repeated block.');ids.add(node.id);if(node.blocks){if(!Array.isArray(node.blocks))throw new Error('The template blocks must be a list.');check(node.blocks,depth+1);}}};
    check(data.sections,0);if(onRestore && pageKey && data.native?.key===pageKey && data.native.fields && data.native.design?.version===1 && Array.isArray(data.native.design.blocks)){ids.clear();check(data.native.design.blocks,0);setMatchingFile(data);}else tryTemplate(data.sections,data.name||'Imported template');
  }catch(e){fail(e);}finally{setBusy(false);}};
  return <Modal open backLabel="Back to canvas" title={sample?sample.name:tab==='save'?'Save template':tab==='blocks'?'Add block':'Design library'} onClose={onClose} size="lg" busy={busy}>
    {sample ? <><button type="button" className={styles.back} onClick={()=>setSample(null)}>Back to templates</button>
      <div className={styles.sampleActions}><span>See this layout on your page before inserting it.</span><Button variant="primary" onClick={()=>tryTemplate(sample.sections,sample.name)}>Preview on canvas</Button></div>
      {sample.variants&&<fieldset className={styles.variantChoices}><legend>Layout</legend>{sample.variants.map(v=><label key={v.key}><input type="radio" name="story-layout" checked={sample.choice===v.key} onChange={()=>setSample({...sample,choice:v.key,sections:cloneLayers(v.sections)})}/>{v.name}</label>)}</fieldset>}
      {flatten(sample.sections).filter(n=>n.type==='columns'&&n.props?.image_position || n.type==='picture').map(layer=>
        layer.type==='picture'?<details className={styles.pictureDisclosure} key={layer.id}><summary>Change picture · {String(layer.props?.alt||'Picture')}</summary><BuilderPictureField key={layer.id} label={String(layer.props?.alt || 'Picture')} onRemove={()=>setSample({...sample,sections:editLayer({sections:sample.sections},layer.id,()=>null).sections})} value={String(layer.props?.src??'')} change={src=>setSample({...sample,sections:editLayer({sections:sample.sections},layer.id,n=>({...n,props:{...n.props,src}})).sections})}/></details>:
        <label className={styles.position} key={layer.id}>{String(layer.advanced?.label || 'Card')} · Image position<select value={String(layer.props?.image_position??'auto')} onChange={e=>setSample({...sample,sections:editLayer({sections:sample.sections},layer.id,n=>({...n,props:{...n.props,image_position:e.target.value}})).sections})}><option value="auto">Automatic (alternate)</option><option value="left">Left</option><option value="right">Right</option></select></label>)}
      </>:<>
    <div className={styles.tabs} role="group" aria-label="Design library tools">{(['blocks','templates','media','import','save'] as const).map(t=><button type="button" key={t} aria-pressed={tab===t} onClick={()=>{setTab(t);setError('');}}>{t==='save'?'Save template':t[0]!.toUpperCase()+t.slice(1)}</button>)}</div>
    {(tab==='blocks'||tab==='templates')&&<label className={styles.search}><Search size={16} aria-hidden="true"/><input type="search" aria-label="Search designs" value={search} onChange={e=>{setSearch(e.target.value);setLibraryPage(1);}} placeholder={tab==='blocks'?'Search blocks':'Search templates'}/></label>}
    {error&&<p role="alert">{error}</p>}
    {tab==='blocks'&&<div className={styles.grid}>{Object.entries(catalogue).filter(([,spec])=>matches(spec.label)).sort(([a],[b])=>blockOrder(a)-blockOrder(b)).map(([type,spec])=><button type="button" key={type} className={styles.tile} onClick={()=>{onAdd(type);onClose();}}>{spec.holds?<Columns2 aria-hidden="true"/>:<Grid2X2 aria-hidden="true"/>}{spec.label}</button>)}</div>}
    {tab==='templates'&&<><div className={styles.templateToolbar}><h3>Section templates</h3><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>{['All',...new Set((builtins.data??[]).map(t=>t.category).filter((c):c is string=>Boolean(c)))].map(c=><option key={c}>{c}</option>)}</select></label></div>{builtins.isLoading&&<p role="status">Loading templates…</p>}{builtins.error&&<p role="alert">{builtins.error.message}</p>}<div className={styles.grid}>{(builtins.data??[]).filter(t=>category==='All'||t.category===category).filter(t=>matches([t.name,t.description,...(t.variants??[]).map(v=>v.name),t.key==='image_text'?'zigzag left right':''].join(' '))).map(t=><button type="button" className={styles.tile} key={t.key} onClick={()=>{if(flatten(t.sections).some(n=>n.type==='picture'))setSample({name:t.name,sections:cloneLayers(t.sections),variants:t.variants,choice:t.variants?.[0]?.key});else tryTemplate(t.sections,t.name);}}><TemplateThumbnail design={t.key}/><strong>{t.name}</strong>{t.description&&<small>{t.description}</small>}</button>)}</div><h3>Saved templates</h3>{library.error?<p role="alert">{library.error.message}</p>:library.isLoading?<p role="status">Loading saved templates…</p>:<>{!library.data?.rows.length&&<p>No saved templates match.</p>}<div className={styles.grid}>{library.data?.rows.map(row=><button type="button" key={row.key} className={styles.tile} disabled={busy || !(row.draft_version||row.live_version)} onClick={()=>void openSaved(row.key,row.draft_version||row.live_version)}><LayoutTemplate aria-hidden="true"/>{row.name}</button>)}</div>{(library.data?.total_pages??0)>1&&<div className={styles.tools}><Button disabled={libraryPage<2} onClick={()=>setLibraryPage(n=>n-1)}>Previous</Button><span>{libraryPage} / {library.data?.total_pages}</span><Button disabled={libraryPage>=(library.data?.total_pages??1)} onClick={()=>setLibraryPage(n=>n+1)}>Next</Button></div>}</>}</>}
    {tab==='media'&&<MediaGallery/>}
    {tab==='import'&&<label className={styles.upload}><FileUp aria-hidden="true"/><strong>Import a page, section or block</strong><span>Choose a Sniffspace layout JSON file.</span><input type="file" accept=".json,application/json" aria-label="Import layout file" disabled={busy} onChange={e=>void importFile(e.target.files?.[0])}/></label>}
    {tab==='import'&&matchingFile&&<div className={styles.tools}><Button onClick={()=>tryTemplate(matchingFile.sections,matchingFile.name)}>Preview as new sections</Button><Button variant="secondary" onClick={()=>{onRestore?.(matchingFile);onClose();}}>Replace this draft with saved layout</Button></div>}
    {tab==='save'&&<div className={styles.form}><label>Template name<input value={name} maxLength={50} onChange={e=>setName(e.target.value)}/></label><div className={styles.tools}>{canSave&&<Button variant="primary" loading={busy} onClick={()=>void save()}>Save to library</Button>}<Button variant="secondary" icon={<FileDown size={16}/>} onClick={()=>downloadLayout({...makeFile(),name:name.trim()||initialName})}>Download JSON</Button></div></div>}
  </>}</Modal>;
}
