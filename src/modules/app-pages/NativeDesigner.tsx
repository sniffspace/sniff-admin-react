import {endOfPage, insertLayers, type Placement} from '../builder/layerInsertion';
import {useCallback,useEffect,useMemo,useState,type DragEvent} from 'react';
import {useQuery} from '@tanstack/react-query';
import {ChevronDown, ChevronRight, GripVertical, Square, Trash2, RotateCcw} from 'lucide-react';
import {EditorPopover as Modal} from '../builder/EditorPopover';
import {Button} from '@/components/ui';
import {builderApi} from '../builder/api';
import {layerFields} from '../builder/layerFields';
import {MediaRights} from '../builder/MediaGallery';
import {PictureBase} from '../builder/BuilderPictureField';
import {BlockFields} from '../builder/BlockFields';
import {InspectorTabs} from '../builder/InspectorTabs';
import {DesignLibrary,type LibraryMode} from '../builder/DesignLibrary';
import { LayerTreeHeader } from '../builder/LayerTreeHeader';
import { blockChoices } from '../builder/blockChoices';
import { originalChoices } from './originalChoices';
import { RenameLayer } from '../builder/RenameLayer';
import {LayerActions,MoreActions,type MenuPoint} from '../builder/LayerActions';
import {editLayer,findLayer,parentLayer,moveLayer,type Layer} from '../builder/layers';
import {relocateLayer} from '../builder/relocate';
import {LayerSection,type LayersPanelProps} from './SectionNav';
import {materialiseLayer,convertOriginal,DESIGN_PATH,designOf,exportDesign,layerName,makeLayer,placeOriginal,portableSection,type Design} from './nativeDesign';
import {entryName,isList,type Selection,type Value,type Values} from './pageParts';
import {blankBlock,blankEntry,insertAfter,withIds,copyOf,moveEntry,wordsOf,type LocalEntry,type LocalBlock,type LocalList} from './listOps';
import styles from './PageBuilder.module.css';
import tools from '../builder/DesignTools.module.css';

export type CanvasAction={path:string;action:string;x:number;y:number;serial:number};
interface Props extends LayersPanelProps {onReplace?:(fields:Values)=>void;previewing?:boolean;onChange:(path:string,value:Value)=>void;openEditor:(part:Selection)=>void;canSave:boolean;canManageMedia?:boolean;onTry:(design:Design,name:string,id:string)=>void;canvasAction?:CanvasAction;onChooseStructure:(point:Placement)=>void;onReveal?:(id:string)=>void;requestedLibrary:{mode:LibraryMode|null;serial:number;append?:boolean;target?:string}|null;canvasBlock:string;onCanvasHandled:()=>void}

/** Edits original page sections and newly inserted blocks in one ordered layer tree. */
export function NativeDesigner({onReplace,previewing,page,values,problems,selection,busy,onSelect,onToggle,onChange,openEditor,canSave,canManageMedia=false,onTry,canvasAction,onChooseStructure,onReveal,requestedLibrary,canvasBlock,onCanvasHandled}:Props){
  const design=useMemo(()=>designOf(page,values[DESIGN_PATH]),[page,values]);
  const [library,setLibrary]=useState<LibraryMode|null>(null);
  const [position, setPosition] = useState<Placement | null>(null);
  useEffect(() => {
    if (!requestedLibrary) return;
    setOnly('');
    setPosition(requestedLibrary.append ? endOfPage : null);
    if (requestedLibrary.target) setActive(requestedLibrary.target);
    else if (requestedLibrary.append) setActive('');
    setDialog(null);
    setLibrary(requestedLibrary.mode);
  }, [requestedLibrary]);
  const [active,setActive]=useState('');
  const [only,setOnly]=useState('');
  const [rowContext,setRowContext]=useState<{part:Selection;index:number}|null>(null);
  const [handled,setHandled]=useState(-1);
  const [menu,setMenu]=useState<(MenuPoint & { target?: { label: string; part: Selection } }) | null>(null);
  const [dialog,setDialog]=useState<'edit'|'rename'|'place'|null>(null);
  const [name,setName]=useState('');
  const [expanded,setExpanded]=useState<Set<string>>(new Set());
  const catalogue=useQuery({queryKey:['builder-catalogue'],queryFn:({signal})=>builderApi.catalogue(signal),enabled:Boolean(library || dialog==='edit'),staleTime:300000});
  const specs=catalogue.data??{};
  const node=findLayer(design.blocks,active);
  const original=page.sections.find(s=>s.id===active);
  const title=design.names[active] || original?.label || (node?layerName(node):page.name);
  const chosen=selection && selection.kind!=='page'?selection.section:'';
  const toggle=useCallback((id:string,open:boolean)=>setExpanded(old=>{const next=new Set(old);if(open)next.add(id);else next.delete(id);return next;}),[]);
  useEffect(()=>{if(chosen){toggle(chosen,true);setActive(chosen);}},[chosen,toggle]);
  useEffect(()=>{if(canvasBlock && findLayer(design.blocks,canvasBlock)){setActive(canvasBlock);setDialog('edit');onCanvasHandled();}},[canvasBlock,design.blocks,onCanvasHandled]);
  const save=(next:Design)=>{
    if (!next.slots && !next.rowSlots) { onChange(DESIGN_PATH, JSON.stringify(next)); return; }
    if (next.rowSlots) {
      const blocks = next.blocks.filter(root => !next.rowSlots?.[root.id] || root.blocks?.length);
      const rowSlots = Object.fromEntries(blocks.flatMap(root => next.rowSlots?.[root.id] ? [[root.id,next.rowSlots[root.id]!]] : []));
      next = {...next, blocks, rowSlots};
    }
    const exists = (id:string) => next.order.includes(id) || page.sections.some(section=>section.id===id) || Boolean(findLayer(next.blocks,id));
    const slots=Object.fromEntries(Object.entries(next.slots ?? {}).filter(([box])=>findLayer(next.blocks,box)));
    onChange(DESIGN_PATH,JSON.stringify({...next,slots,hidden:next.hidden.filter(exists),names:Object.fromEntries(Object.entries(next.names).filter(([id])=>exists(id)))}));
  };
  const blockChange=(id:string,update:(n:Layer)=>Layer|null)=>save({...design,blocks:editLayer({sections:design.blocks},id,update).sections});
  const showMenu=(id:string,x:number,y:number)=>{setRowContext(null);setActive(id);setMenu({id,x,y});};

  const removed=design.hidden.filter(id=>!design.rowSlots?.[id] && (page.sections.some(s=>s.id===id)||findLayer(design.blocks,id)));
  const restoreSection=(id:string)=>{save({...design,hidden:design.hidden.filter(item=>item!==id)});setActive(id);toggle(id,true);};
  const placed=new Set(Object.values(design.slots??{}));
  const roots=design.order.filter(id=>!design.hidden.includes(id) && !placed.has(id));
  const destinations:{id:string;label:string}[]=[];
  const collectContainers=(nodes:Layer[],prefix='')=>{
    for(const layer of nodes) {
      if(!layer.blocks || design.slots?.[layer.id] || design.hidden.includes(layer.id))continue;
      const label=prefix+(design.names[layer.id]||layerName(layer));
      destinations.push({id:layer.id,label});
      collectContainers(layer.blocks,label+' / ');
    }
  };
  collectContainers(design.blocks);
  const place=(id:string,destination:string)=>{
    const section=page.sections.find(item=>item.id===id);
    if(!section)return;
    const next=placeOriginal(design,id,design.names[id]??section.label,destination);
    save(next);
    if(destination){toggle(destination,true);const box=Object.keys(next.slots??{}).find(key=>next.slots?.[key]===id);if(box)toggle(box,true);}
    setActive(id);setDialog(null);
  };
  const insertDesign=(sections:Layer[],after=active)=>{
    const parentRoot=design.blocks.find(n=>n.id===after || findLayer(n.blocks??[],after));
    const at=design.order.indexOf(parentRoot?.id??after);
    const order=design.order.slice();order.splice(at<0?order.length:at+1,0,...sections.map(n=>n.id));
    return {...design,order,blocks:[...design.blocks,...sections]};
  };
  const addSections=(sections:Layer[],after=active)=>{
    save(insertDesign(sections,after));setActive(sections[0]?.id??'');
    if(sections[0])toggle(sections[0].id,true);
  };
  const point: Placement = position ?? { id: active, side: node?.blocks || (node && specs[node.type]?.holds) ? 'inside' : 'after' };
  const cards = useMemo(() => {
    const labels:Record<string,string> = {};
    for (const section of page.sections) for (const field of section.fields) {
      const entries = values[field.path];
      if (section.locked || field.locked || !isList(field) || field.of !== 'object' || field.fixed || field.path.endsWith('/ctas') || !Array.isArray(entries)) continue;
      entries.forEach((entry,index) => {
        if (typeof entry !== 'string') labels[field.path+'/'+index] = entryName(field,entry,index,wordsOf).replace(': ', ' · ');
      });
    }
    return labels;
  },[page.sections,values]);
  const rowHosts = new Map(design.blocks.flatMap(layer => {
    const path = design.rowSlots?.[layer.id];
    return path ? [[path,layer] as const] : [];
  }));
  const destination = {
    tree: design, point, choose: setPosition, cards,
    originals: Object.fromEntries(page.sections.map(section => [section.id, section.label])),
  };
  const insertTemplate = (sections: Layer[]) => insertLayers(design, sections, point, true);
  const addBlock = (type: string) => {
    if (busy || previewing) return;
    if (type === 'section') { onChooseStructure(point); return; }
    const block = makeLayer(type, Boolean(specs[type]?.holds));
    if (point.id.startsWith('sections/') && !cards[point.id]) return;
    const next = insertLayers(design, [block], point, Boolean(specs[type]?.top));
    if (point.id.startsWith('sections/')) toggle(point.id.split('/')[1]!,true);
    save(next);
    const parent = parentLayer(next.blocks, block.id);
    if (parent) toggle(parent.id, true);
    setActive(block.id);
    onReveal?.(block.id);
    setDialog('edit');
  };
  const move=(id:string,distance:number)=>{
    const box=Object.keys(design.slots??{}).find(key=>design.slots?.[key]===id);
    if(box){save({...design,blocks:moveLayer({sections:design.blocks},box,distance).sections});return;}
    if(!design.order.includes(id)){save({...design,blocks:moveLayer({sections:design.blocks},id,distance).sections});return;}
    const to=roots.indexOf(id)+distance;const other=roots[to];if(!other)return;
    const order=design.order.slice();const from=order.indexOf(id);order.splice(from,1);order.splice(design.order.indexOf(other),0,id);save({...design,order});
  };
  const drag=(e:DragEvent,id:string)=>{e.stopPropagation();e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-sniff-layer',id);};
  const drop=(e:DragEvent,id:string)=>{
    const from=e.dataTransfer.getData('application/x-sniff-layer');if(!from||from===id)return;
    e.preventDefault();e.stopPropagation();
    if(page.sections.some(section=>section.id===from) && destinations.some(item=>item.id===id)){place(from,id);return;}
    if(design.order.includes(from)&&design.order.includes(id)){move(from,roots.indexOf(id)-roots.indexOf(from));return;}
    const target=findLayer(design.blocks,id);const source=findLayer(design.blocks,from);
    if(!target || !source || design.order.includes(from))return;
    const receiver=Array.isArray(target.blocks)?target:parentLayer(design.blocks,id);if(!receiver)return;
    const where=receiver===target?(receiver.blocks?.length??0):(receiver.blocks?.findIndex(n=>n.id===target.id)??0);
    const next=relocateLayer({sections:design.blocks},from,receiver.id,where,kind=>Boolean(specs[kind]?.holds || ['section','columns','box','grid','accordion','tabs'].includes(kind)));
    save({...design,blocks:next.sections});toggle(receiver.id,true);
  };
  const dup=()=>{
    if(original){const section=portableSection(original,values,design.hiddenFields);section.advanced={label:title+' copy'};if(design.styles[active])section.style=design.styles[active];addSections([section]);return;}
    if (!node) return;
    const copy = materialiseLayer(page, values, design, node, true);
    const parent=parentLayer(design.blocks,node.id);
    if(!parent){addSections([copy]);return;}
    blockChange(parent.id,n=>({...n,blocks:n.blocks?.flatMap(child=>child.id===active?[child,copy]:[child])}));setActive(copy.id);
  };
  const remove=()=>{
    if(original || (node?.type==='section' && design.order.includes(active))){save({...design,hidden:[...new Set([...design.hidden,active])]});}
    else if(node){const { [active]:removed,...names}=design.names;void removed;save({...design,names,order:design.order.filter(id=>id!==active),blocks:editLayer({sections:design.blocks},active,()=>null).sections});}
    setActive('');setDialog(null);
  };
  const edit=()=>{if(original)openEditor({kind:'section',section:original.id});else setDialog('edit');};
  const rowAt=rowContext && rowContext.part.kind==='entry'?rowContext.part:null;
  const rowField=rowAt?page.sections.find(s=>s.id===rowAt.section)?.fields.find(f=>f.path===rowAt.path):undefined;
  const rowList=rowAt && Array.isArray(values[rowAt.path])?values[rowAt.path] as (LocalEntry|LocalBlock)[]:[];
  const rowFull = Boolean(rowField && isList(rowField) && rowField.max != null && rowList.length >= rowField.max);
  const rowCommand = useCallback((part: Extract<Selection, { kind: 'entry' }>, index: number, command: string) => {
    const list = values[part.path] as (LocalEntry | LocalBlock)[];
    const section = page.sections.find(s => s.id === part.section);
    const field = section?.fields.find(f => f.path === part.path);
    if (busy || section?.locked || !field || !isList(field) || field.fixed || field.locked || !Array.isArray(list)) return;
    const item = list[index];
    if (!item || item._id !== part.id) return;
    if (command === 'duplicate' || command === 'add') {
      if (field.max != null && list.length >= field.max) return;
      const made = command === 'duplicate' ? copyOf(item)
        : field.of === 'block' ? blankBlock((item as LocalBlock).type) : blankEntry(field, item as LocalEntry);
      onChange(part.path, insertAfter(list, item._id, made) as LocalList);
      if (command === 'add') openEditor({ kind: 'entry', section: part.section, path: part.path, id: made._id });
    } else if (command === 'delete' && list.length > field.min) {
      onChange(part.path, list.filter((_, i) => i !== index) as LocalList);
    } else if (command === 'up' || command === 'down') {
      onChange(part.path, moveEntry(list, item._id, command === 'up' ? -1 : 1) as LocalList);
    }
  }, [busy, values, page.sections, onChange, openEditor]);
  useEffect(()=>{
    if(!canvasAction || handled===canvasAction.serial)return;
    setHandled(canvasAction.serial);
    const {path,action,x,y}=canvasAction;
    const id=path.startsWith('design/')?path.slice(7):path.split('/')[1];
    if(!id)return;
    const native=page.sections.find(s=>s.id===id);
    const field=native?.fields.find(f=>f.path===path || path.startsWith(f.path+'/'));
    if(native&&field&&isList(field)&&field.of!=='text'){
      const [segment, key] = path.slice(field.path.length + 1).split('/');
      const index=segment&&/^\d+$/.test(segment)?Number(segment):-1;const list=values[field.path];
      const row=Array.isArray(list)&&Number.isInteger(index)?list[index]:null;
      if(row && typeof row!=='string'){
        const part:Selection={kind:'entry',section:id,path:field.path,id:row._id};
        const property = field.keys?.find(item => item.key === key && !item.locked);
        const target = property && !field.locked && !native.locked
          ? { label: property.label, part: { ...part, property: property.key } }
          : undefined;
        if (action === 'insert' && cards[field.path+'/'+index]) {
          setRowContext(null);
          setActive(id);
          setOnly('');
          setPosition({id:field.path+'/'+index,side:'inside'});
          setDialog(null);
          setLibrary('blocks');
        } else if (action === 'edit') openEditor(target?.part ?? part);
        else if (action === 'menu') {
          setActive(id);
          setRowContext({ part, index });
          setMenu({ id, x, y, target });
        } else rowCommand(part, index, action);
        return;
      }
      // A card can disappear while the canvas is sending its menu request.
      if (index >= 0) {
        setMenu(null);
        setRowContext(null);
        return;
      }
    }
    setRowContext(null);setActive(id);
    if(action==='edit'){if(native)openEditor(field?{kind:'field',section:id,path:field.path}:{kind:'section',section:id});else setDialog('edit');}
    else if (action === 'menu') {
      const target = native && !native.locked && field && !field.locked && (!isList(field) || field.of === 'text')
        ? { label: field.label, part: { kind: 'field' as const, section: id, path: field.path } }
        : undefined;
      setMenu({ id, x, y, target });
    }
  },[canvasAction,handled,page.sections,values,openEditor,rowCommand,cards]);
  const renameLayer = (id:string,label:string) => {setActive(id);setName(label);setDialog('rename');};
  const tree=(id:string): React.ReactNode=>{
    if (id === 'page_body' && !findLayer(design.blocks, id)) return <li key={id} className={tools.treeItem}>
      <div className={tools.treeTools}><MoreActions name={design.names.page_body || 'Page content'} open={(x,y)=>showMenu(id,x,y)} /></div>
      <button type="button" className={styles.layer} onClick={() => openEditor({kind:'page'})}>{design.names.page_body || 'Page content'}</button>
    </li>;
    const source=page.sections.find(section=>section.id===id);
    const custom=findLayer(design.blocks,id);if(!custom&&!source)return null;
    const placedSource=design.slots?.[id];
    const label=design.names[id]||source?.label||(custom?layerName(custom):'');
    const shown=expanded.has(id);const section=source&&label!==source.label?{...source,label}:source;
    return <li key={id} draggable={!busy} className={tools.treeItem} onDragStart={e=>drag(e,id)} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,id)} onContextMenu={e=>{e.preventDefault();e.stopPropagation();const row=(e.target as Element).closest<HTMLElement>('[data-entry-id]');const field=source?.fields.find(f=>f.path===row?.dataset.entryPath);if(row && field && isList(field)){const list=values[field.path];const index=Array.isArray(list)?list.findIndex(item=>typeof item==='object'&&item._id===row.dataset.entryId):-1;if(index>=0){setActive(id);setRowContext({part:{kind:'entry',section:id,path:field.path,id:row.dataset.entryId!},index});setMenu({id,x:e.clientX,y:e.clientY});return;}}showMenu(id,e.clientX,e.clientY);}}>
      <div className={tools.treeTools}><GripVertical size={14} aria-hidden="true"/><MoreActions name={label} open={(x,y)=>showMenu(id,x,y)}/></div>
      {section?<ul className={styles.layerList}><LayerSection section={section} onRename={()=>renameLayer(id,label)} renderRow={path=>{
          const children = rowHosts.get(path)?.blocks;
          return children?.length ? <ul className={styles.layerList}>{children.map(child=>tree(child.id))}</ul> : null;
        }} onAdd={path=>{if(cards[path]){setActive(id);setPosition({id:path,side:'inside'});setOnly('');setLibrary('blocks');}}} values={values} problems={problems} selection={selection} open={shown} busy={busy} onSelect={part=>{setActive(id);onSelect(part);}} onToggle={onToggle} onOpen={toggle}/></ul>:custom&&<>
        <div className={tools.treeLine}>{custom.blocks && <button type="button" aria-label={'Parts of '+label} aria-expanded={shown} onClick={()=>toggle(id,!shown)}>{shown?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button>}<button type="button" aria-pressed={active===id} onClick={()=>{setActive(id);setDialog('edit');}}><Square size={12} aria-hidden="true"/><span className={styles.layerText} title={label}>{label}</span></button></div>
        {shown && (custom.blocks?.length || placedSource) ? <ul className={styles.layerList}>{placedSource && !design.hidden.includes(placedSource) && tree(placedSource)}{custom.blocks?.map(n=>tree(n.id))}</ul>:null}
      </>}
    </li>;
  };
  const openLibrary = (mode: LibraryMode, side?: Placement['side']) => {
    setPosition(side ? { id: active, side } : null);
    setOnly('');
    setLibrary(mode);
  };
  const target = menu?.target;
  const fieldActions = target ? [{ name: 'Edit ' + target.label, run: () => openEditor(target.part) }] : [];
  return <MediaRights.Provider value={{edit:canSave,publish:canManageMedia}}><PictureBase.Provider value={page.picture_base}><nav inert={previewing} aria-label="Layers" className={styles.layers}><LayerTreeHeader collapse={()=>setExpanded(new Set())} expand={()=>{const all=(nodes:Layer[]):string[]=>nodes.flatMap(n=>[n.id,...all(n.blocks??[])]);setExpanded(new Set([...page.sections.map(s=>s.id),...all(design.blocks)]));}} choices={() => [
      ...originalChoices(page, values, design, openEditor),
      ...blockChoices(design.blocks.filter(block => !design.hidden.includes(block.id)), id => { setActive(id); setDialog('edit'); }),
    ]}>
    <button type="button" className={styles.layer} aria-haspopup="dialog" onClick={() => openEditor({ kind: 'page' })}>Page details</button>
    <ul className={styles.layerList}>{roots.map(tree)}</ul>
    {removed.length>0&&<details className={tools.removed}><summary><Trash2 size={15} aria-hidden="true"/>Removed sections <span>{removed.length}</span></summary><ul>{removed.map(id=>{const item=findLayer(design.blocks,id);const name=design.names[id]||page.sections.find(s=>s.id===id)?.label||(item?layerName(item):'Section');return <li key={id}><span>{name}</span><button type="button" aria-label={'Restore '+name} onClick={()=>restoreSection(id)}><RotateCcw size={14} aria-hidden="true"/>Restore</button></li>;})}</ul></details>}
    </LayerTreeHeader>
    {library&&<DesignLibrary key={library} mode={library} destination={destination} onTry={(sections,name)=>onTry(insertTemplate(sections),name,sections[0]?.id??'')} catalogue={specs} initialName={only?title:page.name} canSave={canSave} onClose={()=>setLibrary(null)} onAdd={addBlock} onInsert={sections=>{
      save(insertTemplate(sections));
      if (sections[0]) { setActive(sections[0].id); toggle(sections[0].id,true); onReveal?.(sections[0].id); }
    }} makeFile={()=>exportDesign(page,values,design,only?title:page.name,only||undefined)} onRestore={file=>{
      if (file.native?.key !== page.key) return;
      const fields = file.native.fields;
      const next: Values = { [DESIGN_PATH]: JSON.stringify(file.native.design) };
      for (const field of [...(page.page_fields ?? []), ...page.sections.filter(s => !s.locked).flatMap(s => s.fields)]) {
        const value = fields[field.path];
        if (value === undefined || field.locked) continue;
        if (isList(field) && Array.isArray(value)) next[field.path] = withIds(field, value as LocalList);
        else if (!isList(field) && typeof value === 'string') next[field.path] = value;
      }
      for (const section of page.sections) {
        const value = fields[section.switch.path];
        if (typeof value === 'boolean' && !section.locked) next[section.switch.path] = value;
      }
      if (onReplace) onReplace(next);
      else for (const [path, value] of Object.entries(next)) if (value !== undefined) onChange(path, value);
    }} pageKey={page.key} originalPage={page}/>}
    {menu&&<LayerActions point={menu} close={()=>setMenu(null)} actions={active==='page_body' && !node ? [
      {name:'Edit page content',run:()=>openEditor({kind:'page'})},
      {name:'Rename section',run:()=>renameLayer('page_body',design.names.page_body || 'Page content')},
      {name:'Add above',run:()=>openLibrary('blocks','before')},
      {name:'Add inside',run:()=>openLibrary('blocks','inside')},
      {name:'Add below',run:()=>openLibrary('blocks','after')},
    ] : rowAt&&rowField&&isList(rowField)?[
      ...fieldActions,
      {name:'Edit '+rowField.entry.toLowerCase(),run:()=>openEditor(rowAt)},
      ...(cards[rowAt.path+'/'+rowContext!.index] ? [{
        name:'Add block inside '+rowField.entry.toLowerCase(),
        run:()=>{setPosition({id:rowAt.path+'/'+rowContext!.index,side:'inside'});setOnly('');setLibrary('blocks');}
      }] : [{name:'Add block below section',run:()=>openLibrary('blocks','after')}]),
      {name:'Rename section',run:()=>renameLayer(active,title)},
      ...(!rowField.fixed && !rowField.locked && !original?.locked ? [
        { name: 'Add ' + rowField.entry.toLowerCase() + ' after', disabled: busy || rowFull, run: () => rowCommand(rowAt,rowContext!.index,'add') },
        { name: 'Duplicate ' + rowField.entry.toLowerCase(), disabled: busy || rowFull, run: () => rowCommand(rowAt,rowContext!.index,'duplicate') },
        { name: 'Move up', disabled: busy || rowContext!.index === 0, run: () => rowCommand(rowAt,rowContext!.index,'up') },
        { name: 'Move down', disabled: busy || rowContext!.index === rowList.length - 1, run: () => rowCommand(rowAt,rowContext!.index,'down') },
        { name: 'Delete ' + rowField.entry.toLowerCase(), danger: true, disabled: busy || rowList.length <= rowField.min, run: () => rowCommand(rowAt,rowContext!.index,'delete') },
      ] : [])
    ]:[
      ...fieldActions,
      {name:target?'Edit section':'Edit',run:edit},{name:'Appearance',run:()=>setDialog('edit')},{name:'Rename',run:()=>{setName(title);setDialog('rename');}},{name:original ? 'Duplicate section' : 'Duplicate',run:dup},
      ...(original?[{name:'Move into layout',run:()=>setDialog('place')}]:[]),
      ...(original && ['section_heading','value_cards','story_rows','cta_copy','rich_text_section'].includes(original.type) ? [{
        name:'Convert to editable blocks',run:()=>{
          const next=convertOriginal(design,original,values);save(next);
          const box=Object.keys(design.slots??{}).find(key=>design.slots?.[key]===original.id);
          const target=box??next.blocks.find(layer=>!design.blocks.some(old=>old.id===layer.id))?.id;
          if(target){setActive(target);toggle(target,true);}
        },
      }]:[]),
      {name:'Add above',run:()=>openLibrary('blocks','before')},
      ...(original || node?.blocks ? [{name:'Add inside',run:()=>openLibrary('blocks','inside')}] : []),
      {name:'Add below',run:()=>openLibrary('blocks','after')},
      {name:'Move up',run:()=>move(active,-1)},{name:'Move down',run:()=>move(active,1)},
      {name:'Save as template',run:()=>{setOnly(active);setLibrary('save');}},{name:original||node?.type==='section'?'Delete section':'Delete block',danger:true,run:remove}
    ]}/>}
    {dialog==='place' && original && <Modal open title={'Move '+title} onClose={()=>setDialog(null)}>
      <p>Choose where this section appears. Its content and live data move with it.</p>
      <div className={tools.treeLine}><Button onClick={()=>place(original.id,'')}>Page level</Button></div>
      {destinations.map(item=><div key={item.id}><Button onClick={()=>place(original.id,item.id)}>{item.label}</Button></div>)}
      <Button onClick={()=>{
        const wrapper=makeLayer('section',true);
        wrapper.advanced={label:title+' layout'};
        const next=placeOriginal(insertDesign([wrapper],original.id),original.id,title,wrapper.id);
        save(next);
        const box=Object.keys(next.slots??{}).find(key=>next.slots?.[key]===original.id);
        setExpanded(current=>new Set([...current,wrapper.id,...(box?[box]:[])]));
        setActive(original.id);setDialog(null);
      }}>Create a section here</Button>
    </Modal>}
    {dialog==='rename'&&<RenameLayer section={!node || node.type==='section'} value={name} change={setName} close={()=>setDialog(null)} save={clean=>{if(node)blockChange(active,n=>({...n,advanced:{...n.advanced,label:clean}}));else save({...design,names:{...design.names,[active]:clean}});setDialog(null);}}/>}
    {dialog==='edit'&&(node||original)&&<Modal open title={title+' settings'} onClose={()=>setDialog(null)}>
      {catalogue.isLoading&&<p role="status">Loading block settings…</p>}{catalogue.error&&<p role="alert">{catalogue.error.message} <button type="button" onClick={()=>void catalogue.refetch()}>Try again</button></p>}
      <InspectorTabs key={active} advanced={Boolean(node)} layer={node??{id:active,type:'section',v:1,style:design.styles[active]}} initial={!node||['section','columns','grid','box'].includes(node.type)?'layout':'content'} change={updated=>{if(node)blockChange(active,()=>updated);else save({...design,styles:{...design.styles,[active]:updated.style??{}}});}}
        layout={node&&['columns','grid'].includes(node.type)?<BlockFields fields={layerFields(node,specs)} values={node.props??{}} change={props=>blockChange(active,n=>({...n,props}))}/>:undefined}>
        {node&&<BlockFields onRemovePicture={node.type==='picture'?remove:undefined} fields={layerFields(node,specs)} values={node.props??{}} change={props=>blockChange(active,n=>({...n,props}))}/>}
        {node?.blocks&&<Button onClick={()=>{setDialog(null);openLibrary('blocks');}}>Add block here</Button>}
        {original&&<Button onClick={()=>{setDialog(null);openEditor({kind:'section',section:original.id});}}>Edit section content</Button>}
      </InspectorTabs>
    </Modal>}
  </nav></PictureBase.Provider></MediaRights.Provider>;
}
