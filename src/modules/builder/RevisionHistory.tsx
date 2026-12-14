import {useMemo,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Button} from '@/components/ui';
import {http} from '@/lib/http';
import type {AppPage,AppPageEdit} from '../app-pages/api';
import {withIds,type LocalList} from '../app-pages/listOps';
import {isList,originalOf,pictureSrc,type Values} from '../app-pages/pageParts';
import {LiveScreenCanvas} from '../app-pages/LiveScreenCanvas';
import {PageCanvas} from '../app-pages/PageCanvas';
import {VisualCanvas} from './VisualCanvas';
import type {BuilderContent,Layer} from './layers';
import {layerName} from '../app-pages/nativeDesign';
import styles from './DesignTools.module.css';

type Snapshot=BuilderContent|AppPageEdit[];
type Mark={id:string;label:string;value:string};
type Marks={side:'before'|'after';ids:string[]};
type Props={pageKey:string;name:string;src?:string|null;native?:AppPage};
const unchanged=()=>{};

/** Maps historical native edits back onto the original field values for this screen. */
function historicValues(page:AppPage,edits:AppPageEdit[]):Values{
 const values=originalOf(page);
 const fields=[...(page.page_fields??[]),...page.sections.flatMap(s=>s.fields)];
 for(const edit of edits){if(!Object.hasOwn(values,edit.path))continue;const field=fields.find(f=>f.path===edit.path);
 if(field&&isList(field)&&Array.isArray(edit.value))values[edit.path]=withIds(field,edit.value as LocalList);
 else if(typeof edit.value==='string'||typeof edit.value==='boolean')values[edit.path]=edit.value;}
 return values;
}
/** Matches stable layer and field identifiers, preserving changes of parent and order. */
function entries(document:Snapshot,page?:AppPage):Map<string,Mark>{
 const result=new Map<string,Mark>();
 const add=(id:string,label:string,value:unknown)=>result.set(id,{id,label,value:JSON.stringify(value)});
 const blocks=(list:Layer[],parent:string)=>list.forEach((node,index)=>{const {blocks:children,...own}=node;add((page?'design/':'')+node.id,layerName(node),[parent,index,own]);if(children)blocks(children,node.id);});
 if(!Array.isArray(document))blocks(document.sections,'');
 else {const fields=page?[...(page.page_fields??[]),...page.sections.flatMap(s=>s.fields)]:[];for(const edit of document){
   if(edit.path==='page/builder_layout'&&typeof edit.value==='string'){try{const d=JSON.parse(edit.value);blocks(d.blocks,'');for(const s of page?.sections??[])add(s.switch.path,s.label,[d.order.indexOf(s.id),d.hidden.includes(s.id),d.styles[s.id],d.names[s.id]]);}catch{/* Older revisions can omit the layout. */}continue;}
   add(edit.path,fields.find(f=>f.path===edit.path)?.label||page?.sections.find(s=>s.switch.path===edit.path)?.label||edit.path,edit.value);
 }}
 return result;
}
/** Displays two read-only revisions of the actual page and marks the parts that changed. */
function Compare({pageKey,name,src,native,before,after}:{before:number;after:number}&Props){
 const load=async(n:number,signal:AbortSignal):Promise<Snapshot>=>n===0?(native?[]:{sections:[]}):(await http.get<{content:Snapshot}>('/builder/page/'+encodeURIComponent(pageKey)+'/versions/'+n,{signal})).content;
 const a=useQuery({queryKey:['builder-revision',pageKey,before],queryFn:({signal})=>load(before,signal)});
 const b=useQuery({queryKey:['builder-revision',pageKey,after],queryFn:({signal})=>load(after,signal)});
 const diff=useMemo(()=>{if(!a.data||!b.data)return;const old=entries(a.data,native),now=entries(b.data,native);const ids=[...new Set([...old.keys(),...now.keys()])].filter(id=>old.get(id)?.value!==now.get(id)?.value);
 return {labels:ids.map(id=>now.get(id)?.label||old.get(id)?.label||id),before:{side:'before',ids} as Marks,after:{side:'after',ids} as Marks};},[a.data,b.data,native]);
 if(a.error||b.error)return <p role="alert">{(a.error||b.error)?.message}</p>;
 if(!diff||!a.data||!b.data)return <p role="status">Loading both previews…</p>;
 const frame=(data:Snapshot,marks:Marks)=>{
  if(native&&Array.isArray(data)){const values=historicValues(native,data);return src?<LiveScreenCanvas src={src} device="phone" page={native} values={values} history={marks} onText={unchanged} onSelect={unchanged}/>:<PageCanvas page={native} values={values} device="phone" pictureUrl={name=>pictureSrc(native.picture_base,name)}/>;}
  if(!Array.isArray(data)&&src)return <VisualCanvas src={src} device="phone" content={data} selected="" preview history={marks} pageKey={pageKey} pageName={name} onSelect={unchanged} onInsert={unchanged} onText={unchanged}/>;
  return <p>Configure the visitor app address to open this preview.</p>;
 };
 return <><p role="status">{diff.labels.length?diff.labels.length+' changed parts':'These versions match.'}</p><div className={styles.revisionPair}>{(['before','after'] as const).map(side=><section key={side} data-side={side}><h3>{side==='before'?'Before':'After'} · {(side==='before'?before:after)||'Original'}</h3>{frame(side==='before'?a.data!:b.data!,diff[side])}</section>)}</div>{diff.labels.length>0&&<details><summary>Changed parts</summary><ul>{diff.labels.map((name,i)=><li key={i}>{name}</li>)}</ul></details>}</>;
}

export function RevisionHistory(props:Props){
 const [open,setOpen]=useState(false);const [page,setPage]=useState(1);const [pair,setPair]=useState<[number,number]|null>(null);
 const history=useQuery({queryKey:['builder-history',props.pageKey,page],queryFn:({signal})=>http.get<{rows:{version:number;state:string}[];total:number}>('/builder/page/'+encodeURIComponent(props.pageKey)+'/versions',{params:{page,per_page:25},signal}),enabled:open});
 const list=history.data?.rows??[];const selected=pair??[list[1]?.version??0,list[0]?.version??0];
 const options=[...new Set([0,...list.map(r=>r.version),...selected])].sort((a,b)=>b-a);
 return <div><Button variant="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Close comparison':'Compare versions'}</Button>{open&&<>{history.error?<p role="alert">{history.error.message}</p>:history.isLoading?<p role="status">Loading history…</p>:list.length===0?<p>No saved versions yet.</p>:<><div className={styles.versionChoices}>{['Before','After'].map((label,i)=><label key={label}>{label}<select value={selected[i]} onChange={e=>{const next:[number,number]=[selected[0]!,selected[1]!];next[i]=Number(e.target.value);setPair(next);}}>{options.map(n=><option key={n} value={n}>{n?'Version '+n:'Original'}</option>)}</select></label>)}{(history.data?.total??0)>25&&<><Button disabled={page===1} onClick={()=>setPage(page-1)}>Newer versions</Button><Button disabled={page*25>=(history.data?.total??0)} onClick={()=>setPage(page+1)}>Older versions</Button></>}</div><Compare {...props} before={selected[0]!} after={selected[1]!}/></>}</>}</div>;
}
