import { BuilderLoading } from '../builder/BuilderLoading';
import {endOfPage, insertLayerCopy, insertLayers, panelTypes, pastePlacement, type Placement} from '../builder/layerInsertion';
import { CardOrder, movedCards } from './cardOrder';
import { focusLayer, navigateLayers } from '../builder/layerKeys';
import { copyLayer, readLayer } from '../builder/layerClipboard';
import { useEditorShortcuts } from '../builder/useEditorShortcuts';
import { toast } from '@/hooks/useToast';
import {useCallback,useEffect,useImperativeHandle,useMemo,useRef,useState,type DragEvent,type MouseEvent,type ReactNode} from 'react';
import {useQuery} from '@tanstack/react-query';
import {ChevronRight, Eye, EyeOff, GripVertical, Plus, Trash2, RotateCcw} from 'lucide-react';
import {EditorPopover as Modal} from '../builder/EditorPopover';
import {Button} from '@/components/ui';
import {builderApi} from '../builder/api';
import {emptyNote, layerFields} from '../builder/layerFields';
import {MediaRights} from '../builder/MediaGallery';
import {PictureBase} from '../builder/BuilderPictureField';
import {BlockFields} from '../builder/BlockFields';
import {InspectorTabs} from '../builder/InspectorTabs';
import {DesignLibrary,type LibraryMode} from '../builder/DesignLibrary';
import { useLibraryRequest } from '../builder/useLibraryRequest';
import { SavedSectionFields } from '../builder/SavedSectionFields';
import { layerPath } from '../builder/layerPath';
import { LayerPath } from '../builder/LayerLocation';
import { LayerTreeHeader } from '../builder/LayerTreeHeader';
import { blockChoices } from '../builder/blockChoices';
import { originalChoices } from './originalChoices';
import { RenameLayer } from '../builder/RenameLayer';
import {LayerActions,MoreActions,RenameAction,type MenuPoint} from '../builder/LayerActions';
import {editLayer,findLayer,hiddenEverywhere,parentLayer,moveLayer,showLayer,type Layer} from '../builder/layers';
import { dropLayer, type DropSide } from '../builder/relocate';
import {LayerSection,PageSettingsRow,type LayersPanelProps} from './SectionNav';
import {materialiseLayer,convertOriginal,DESIGN_PATH,designOf,exportDesign,layerName,makeLayer,placeOriginal,portableSection,type Design} from './nativeDesign';
import {entryName,isList,type Selection,type Value,type Values} from './pageParts';
import { fieldBlock, paragraphTarget } from './fieldCopy';
import {blankBlock,blankEntry,insertAfter,withIds,copyOf,moveEntry,wordsOf,type LocalEntry,type LocalBlock,type LocalList} from './listOps';
import type { AppPageSection } from './api';
import { blockDetail, blockIcon, blockName } from '../builder/blockIcons';
import rows from '../builder/Layers.module.css';
import studio from '../builder/Studio.module.css';

const ContentIcon = blockIcon('rich_text');

export type CanvasAction={path:string;action:string;x:number;y:number;serial:number};
interface Props extends LayersPanelProps {
  shortcuts?: {ref:React.Ref<(key:string,shift:boolean,id?:string)=>void>;disabled:boolean;save:()=>void;undo:()=>void;redo:()=>void};
  layerState?:[string, (id:string) => void];brochures?:React.ReactNode;onReplace?:(fields:Values)=>void;previewing?:boolean;onChange:(path:string,value:Value)=>void;openEditor:(part:Selection)=>void;canSave:boolean;canManageMedia?:boolean;onTry:(design:Design,name:string,id:string)=>void;canvasAction?:CanvasAction;onChooseStructure:(point:Placement)=>void;onReveal?:(id:string)=>void;requestedLibrary:{mode:LibraryMode|null;serial:number;append?:boolean;target?:string}|null;canvasBlock:string;canvasChild?:string;onCanvasHandled:()=>void}

/** Edits original page sections and newly inserted blocks in one ordered layer tree. */
export function NativeDesigner({shortcuts,layerState,brochures,onReplace,previewing,page,values,problems,selection,busy,onSelect,onToggle,onChange,openEditor,canSave,canManageMedia=false,onTry,canvasAction,onChooseStructure,onReveal,requestedLibrary,canvasBlock,canvasChild,onCanvasHandled}:Props){
  const design=useMemo(()=>designOf(page,values[DESIGN_PATH]),[page,values]);
  const [library, setLibraryMode] = useState<LibraryMode | null>(null);
  const [libraryVisit, setLibrary] = useLibraryRequest(setLibraryMode);
  const [position, setPosition] = useState<Placement | null>(null);
  const localLayer = useState('');
  const [active, setActive] = layerState ?? localLayer;
  const dragging = useRef('');
  const [dropMark, setDropMark] = useState<{ id: string; side: DropSide } | null>(null);
  useEffect(() => {
    if (!requestedLibrary) return;
    setOnly('');
    setPosition(requestedLibrary.append ? endOfPage : null);
    if (requestedLibrary.target?.startsWith('sections/')) {
      setPosition({id:requestedLibrary.target,side:'inside'});
      setActive(requestedLibrary.target.split('/')[1]!);
    } else if (requestedLibrary.target) setActive(requestedLibrary.target);
    else if (requestedLibrary.append) setActive('');
    setDialog(null);
    setLibrary(requestedLibrary.mode);
  }, [requestedLibrary, setActive, setLibrary]);
  const [only,setOnly]=useState('');
  const [rowContext,setRowContext]=useState<{part:Selection;index:number}|null>(null);
  const [handled,setHandled]=useState(-1);
  const [menu,setMenu]=useState<(MenuPoint & { paragraph?: string; target?: { label: string; part: Selection } }) | null>(null);
  const [dialog,setDialog]=useState<'edit'|'rename'|'place'|null>(null);
  const [titleEdit, setTitleEdit] = useState<{ child: string; request: number } | null>(null);
  const [name,setName]=useState('');
  // The rename box goes back to the settings it was opened from, or to the Layers list.
  const [renameBack,setRenameBack]=useState<'edit'|null>(null);
  const lastDialog=useRef(dialog);
  const [expanded,setExpanded]=useState<Set<string>>(new Set());
  const catalogue=useQuery({queryKey:['builder-catalogue'],queryFn:({signal})=>builderApi.catalogue(signal),enabled:Boolean(active || library || dialog==='edit'),staleTime:300000});
  const specs=catalogue.data??{};
  const node=findLayer(design.blocks,active);
  const original=page.sections.find(s=>s.id===active);
  const title=design.names[active] || original?.label || (node?layerName(node):page.name);
  const chosen=selection && selection.kind!=='page'?selection.section:'';
  const toggle=useCallback((id:string,open:boolean)=>setExpanded(old=>{const next=new Set(old);if(open)next.add(id);else next.delete(id);return next;}),[]);
  useEffect(()=>{if(chosen){toggle(chosen,true);setActive(chosen);}},[chosen,toggle,setActive]);
  useEffect(() => {
    if (!canvasBlock || !findLayer(design.blocks, canvasBlock)) return;
    setLibrary(null);
    setActive(canvasBlock);
    setTitleEdit(previous => canvasChild ? { child: canvasChild, request: (previous?.request ?? 0) + 1 } : null);
    setDialog('edit');
    onCanvasHandled();
  }, [canvasBlock, canvasChild, design.blocks, onCanvasHandled, setActive, setLibrary]);
  useEffect(()=>{
    const closed=(lastDialog.current==='edit'||lastDialog.current==='rename')&&dialog===null;
    lastDialog.current=dialog;
    // Settings that came back after a rename have no control of their own to hand the keyboard to, so the chosen layer's row takes it.
    if(closed&&active&&document.activeElement===document.body)document.querySelector<HTMLElement>('[data-layer-id="'+CSS.escape(active)+'"] [data-layer-name]')?.focus({preventScroll:true});
  },[dialog,active]);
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
  /**
   * Inserts page-level sections relative to the visible host of the selected item.
   *
   * @param sections Sections to add in display order.
   * @param after Selected layer, original section or card.
   * @returns The updated page design.
   */
  const insertDesign = (sections: Layer[], after = active) =>
    insertLayers(design, sections, { id: after, side: 'after' }, true);

  const cards = useMemo(() => {
    const labels:Record<string,string> = {};
    for (const section of page.sections) {
      if (section.locked) continue;
      if (section.switch?.path) labels[section.switch.path] = section.label;
      for (const field of section.fields) {
        if ((section.type === 'hero_section' || section.id === 'hero_section') && !field.locked && field.kind === 'text' &&
            /^sections\/[^/]+\/data\/(title|kicker|description|mobile_description|desktop_description)$/.test(field.path)) {
          labels[field.path] = section.label + ' · ' + field.label;
        }
        const entries = values[field.path];
        if (section.locked || field.locked || !isList(field) || field.of !== 'object' || field.fixed || field.path.endsWith('/ctas') || !Array.isArray(entries)) continue;
        entries.forEach((entry,index) => {
          if (typeof entry !== 'string') labels[field.path+'/'+index] = entryName(field,entry,index,wordsOf).replace(': ', ' · ');
        });
      }
    }
    return labels;
  },[page.sections,values]);
  const anchor = original?.switch?.path;
  const insideOriginal = anchor && cards[anchor] ? anchor : '';
  const point: Placement = position ?? (insideOriginal ? {id:insideOriginal,side:'inside'}
    : { id: active, side: node?.blocks || (node && specs[node.type]?.holds) ? 'inside' : 'after' });
  const rowHosts = new Map(design.blocks.flatMap(layer => {
    const path = design.rowSlots?.[layer.id];
    return path ? [[path,layer] as const] : [];
  }));
  const destination = {
    tree: design, point, choose: setPosition, cards,
    originals: Object.fromEntries(page.sections.map(section => [section.id, section.label])),
  };
  const insertTemplate = (sections: Layer[]) => insertLayers(design, sections, point, true);
  const addBlock = (type: string, target = point) => {
    if (busy || previewing) return;
    if (type === 'section') { onChooseStructure(target); return; }
    const block = makeLayer(type, Boolean(specs[type]?.holds));
    if (target.id.startsWith('sections/') && !cards[target.id]) return;
    const next = insertLayers(design, [block], target, Boolean(specs[type]?.top));
    if (target.id.startsWith('sections/')) toggle(target.id.split('/')[1]!,true);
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
  /**
   * Starts a move from the selected row.
   *
   * @param event Drag start on a layer.
   * @param id Source layer ID.
   * @returns Nothing.
   */
  const drag = (event: DragEvent, id: string) => {
    event.stopPropagation();
    dragging.current = id;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-sniff-layer', id);
  };
  /**
   * Clears the source and marker after a move or cancellation.
   *
   * @returns Nothing.
   */
  const finishDrag = () => {
    dragging.current = '';
    setDropMark(null);
  };
  /**
   * Checks whether a layer accepts children.
   *
   * @param type Layer type.
   * @returns Whether the layer is a container.
   */
  const holds = (type: string) => Boolean(specs[type]?.holds || ['section', 'columns', 'box', 'grid', 'accordion', 'tabs'].includes(type));

  /**
   * Uses the visible row, excluding its expanded descendants, for both the guide and the saved drop.
   *
   * @param event - Drag over or drop on a layer.
   * @param id - Target layer or original section.
   * @returns The permitted side, or null for an invalid destination.
   */
  const sideAt = (event: DragEvent, id: string): DropSide | null => {
    const from = dragging.current;
    if (!from || busy || previewing || from === id) return null;
    const box = event.currentTarget.firstElementChild?.getBoundingClientRect();
    const at = box?.height ? (event.clientY - box.top) / box.height : 0.5;
    const edge = at < 0.5 ? 'before' : 'after';
    const centre = at > 0.25 && at < 0.75;
    if (design.order.includes(from)) {
      if (centre && page.sections.some(s => s.id === from) && destinations.some(item => item.id === id)) return 'inside';
      return roots.includes(id) && roots.includes(from) ? edge : null;
    }
    const source = findLayer(design.blocks, from);
    const target = findLayer(design.blocks, id);
    if (!target || !source || findLayer(source.blocks ?? [], id)) return null;
    if (holds(target.type) && (centre || !parentLayer(design.blocks, id))) return 'inside';
    return parentLayer(design.blocks, id) ? edge : null;
  };
  /**
   * Shows the destination that the drop will use.
   *
   * @param event Pointer over the visible row.
   * @param id Destination layer ID.
   * @returns Nothing.
   */
  const dragOver = (event: DragEvent, id: string) => {
    event.stopPropagation();
    const side = sideAt(event, id);
    if (side) event.preventDefault();
    if (dropMark?.id !== id || dropMark.side !== side) setDropMark(side ? { id, side } : null);
  };
  /**
   * Applies a valid move once at the indicated edge or inside a container.
   *
   * @param event Drop on the visible row.
   * @param id Destination layer ID.
   * @returns Nothing.
   */
  const drop = (event: DragEvent, id: string) => {
    // Even a cancelled drop must not bubble to the parent and append the child there.
    event.preventDefault();
    event.stopPropagation();
    const from = dragging.current;
    const side = sideAt(event, id);
    finishDrag();
    if (!side) return;
    if (design.order.includes(from)) {
      if (side === 'inside') { place(from, id); return; }
      const order = design.order.filter(key => key !== from);
      order.splice(order.indexOf(id) + Number(side === 'after'), 0, from);
      if (order.some((key, index) => key !== design.order[index])) save({ ...design, order });
    } else {
      const next = dropLayer({ sections: design.blocks }, from, id, side, holds);
      if (next.sections === design.blocks) return;
      save({ ...design, blocks: next.sections });
      if (side === 'inside') toggle(id, true);
    }
    setActive(from);
    onReveal?.(from);
  };
  /**
   * Resolves action IDs again at command time so prior selection cannot change the target.
   *
   * @param id - Focused or explicitly requested layer.
   * @returns Nothing. A successful copy becomes the new selection.
   */
  const dup = (id = active) => {
    const source = page.sections.find(section => section.id === id);
    if (source?.locked || busy || previewing) return;
    const block = findLayer(design.blocks, id);
    const copy = source ? portableSection(source, values, design.hiddenFields)
      : block && materialiseLayer(page, values, design, block, true);
    if (!copy) return;
    if (source) {
      copy.advanced = { label: (design.names[id] || source.label) + ' copy' };
      if (design.styles[id]) copy.style = design.styles[id];
    }
    const next = insertLayerCopy(design, id, copy);
    if (next === design) return;
    save(next);
    setActive(copy.id);
    toggle(parentLayer(next.blocks, copy.id)?.id ?? copy.id, true);
    onReveal?.(copy.id);
  };
  const remove = (id = active) => {
    const source = page.sections.find(section => section.id === id);
    const block = findLayer(design.blocks, id);
    if (source?.locked || (!source && !block)) return;
    if (source || (block && (block.type === 'section' || block.type === 'saved_section') && design.order.includes(id))) {
      save({ ...design, hidden: [...new Set([...design.hidden, id])] });
    } else {
      const names = { ...design.names };
      delete names[id];
      save({ ...design, names, order: design.order.filter(key => key !== id),
        blocks: editLayer({ sections: design.blocks }, id, () => null).sections });
    }
    setActive('');
    setDialog(null);
  };
  const keepCopy = (id = active) => {
    const block = findLayer(design.blocks, id);
    const source = page.sections.find(section => section.id === id);
    const copy = block ? materialiseLayer(page, values, design, block)
      : source && !source.locked ? portableSection(source, values, design.hiddenFields) : null;
    if (!copy) return false;
    if (!copyLayer(copy)) { toast.error('Not copied', 'This browser is blocking storage.'); return false; }
    toast.success('Copied', design.names[id] || source?.label || layerName(copy));
    return true;
  };
  const press = useEditorShortcuts({
    disabled: busy || Boolean(previewing || library || menu || shortcuts?.disabled),
    save: () => shortcuts?.save(), undo: () => shortcuts?.undo(), redo: () => shortcuts?.redo(),
    layer: {
      copy: keepCopy,
      cut: id => { if (keepCopy(id)) remove(id); },
      duplicate: dup,
      remove,
      paste: (id = active) => {
        const block = findLayer(design.blocks, id);
        const source = page.sections.find(section => section.id === id);
        if (source?.locked || (id && !block && !source && id !== 'page_body')) return;
        const host = source?.switch?.path;
        const copy = readLayer(specs);
        if (!copy) { toast.error('Nothing to paste', 'Copy a section or block first.'); return; }
        const whole = copy.type === 'section' || copy.type === 'saved_section' || Boolean(specs[copy.type]?.top);
        const at: Placement = whole ? { id, side: 'after' } : host && cards[host] ? { id: host, side: 'inside' }
          : pastePlacement(design.blocks, id, Boolean(block && holds(block.type)));
        save(insertLayers(design,[copy],at,whole));
        if (id && at.side === 'inside') toggle(id,true);
        setActive(copy.id);
        setDialog(null);
        onReveal?.(copy.id);
      },
    },
  });
  useImperativeHandle(shortcuts?.ref, () => press, [press]);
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
    if (action === 'edit' || action === 'menu') setLibrary(null);
    const id=path.startsWith('design/')?path.slice(7):path.split('/')[1];
    if(!id)return;
    const native=page.sections.find(s=>s.id===id);
    const field=native?.fields.find(f=>f.path===path || path.startsWith(f.path+'/'));
    if (action === 'duplicate' && path.startsWith('design/')) {
      if (findLayer(design.blocks, id)) press('d', false, id);
      return;
    }
    if (native && field && isList(field) && (action === 'duplicate' || action === 'menu')) {
      const items = values[field.path];
      const parts = path.slice(field.path.length + 1).split('/');
      if (native.locked || field.locked || !Array.isArray(items)) return;
      if (field.of === 'text' || parts.length > 2 || field.keys?.some(key => key.key === parts[1] && key.kind === 'paragraphs')) {
        const paragraph = paragraphTarget(field, items, path);
        if (!paragraph) return;
        if (action === 'duplicate') {
          if (!busy && !previewing && !paragraph.full) onChange(field.path, paragraph.copy());
          return;
        }
        const row = items[Number(parts[0])];
        const part: Selection = row && typeof row !== 'string'
          ? { kind: 'entry', section: id, path: field.path, id: row._id, property: parts[1] }
          : { kind: 'field', section: id, path: field.path };
        setActive(id);
        setRowContext(null);
        setMenu({ id, x, y, paragraph: path, target: { label: 'paragraph', part } });
        return;
      }
    }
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
    if (action === 'insert' && native && !native.locked && native.switch?.path) {
      setPosition({id:cards[path] ? path : native.switch.path,side:'inside'});
      setDialog(null);
      setOnly('');
      setLibrary('blocks');
    } else if(action==='edit'){if(native)openEditor(field?{kind:'field',section:id,path:field.path}:{kind:'section',section:id});else setDialog('edit');}
    else if (action === 'menu') {
      const target = native && !native.locked && field && !field.locked && (!isList(field) || field.of === 'text')
        ? { label: field.label, part: { kind: 'field' as const, section: id, path: field.path } }
        : undefined;
      setMenu({ id, x, y, target });
    }
  },[canvasAction,handled,setActive,page.sections,values,openEditor,rowCommand,cards,setLibrary,design.blocks,press,onChange,busy,previewing]);
  const renameLayer = (id:string,label:string) => {setActive(id);setName(label);setRenameBack(null);setDialog('rename');};
  /**
   * Keeps one source of truth for a renamed layer, including designs with an older name override.
   *
   * @param clean - Validated name from the rename form.
   * @returns Nothing. The editor records one undoable design change.
   */
  function saveName(clean: string) {
    const names = { ...design.names };
    if (node) {
      delete names[active];
      const blocks = editLayer({ sections: design.blocks }, active, layer => ({
        ...layer, advanced: { ...layer.advanced, label: clean },
      })).sections;
      save({ ...design, names, blocks });
    } else {
      save({ ...design, names: { ...names, [active]: clean } });
    }
    setDialog(renameBack);
  }
  /** Opens the menu for the list entry under the pointer, or for the part itself. */
  const contextMenu = (event: MouseEvent, id: string, source?: AppPageSection) => {
    event.preventDefault();
    event.stopPropagation();
    const fieldPath = (event.target as Element).closest<HTMLElement>('[data-field-path]')?.dataset.fieldPath;
    if (fieldPath) {
      const item = source?.fields.find(part => part.path === fieldPath);
      if (!item || item.locked || source?.locked) return;
      setActive(id);
      setRowContext(null);
      setMenu({ id, x: event.clientX, y: event.clientY, target: {
        label: item.label, part: { kind: 'field', section: id, path: fieldPath },
      } });
      return;
    }
    const row = (event.target as Element).closest<HTMLElement>('[data-entry-id]');
    const entryId = row?.dataset.entryId;
    const field = source?.fields.find(item => item.path === row?.dataset.entryPath);
    const list = field && isList(field) ? values[field.path] : undefined;
    const index = entryId && Array.isArray(list) ? list.findIndex(item => typeof item === 'object' && item._id === entryId) : -1;
    if (field && entryId && index >= 0) {
      setActive(id);
      setRowContext({ part: { kind: 'entry', section: id, path: field.path, id: entryId }, index });
      setMenu({ id, x: event.clientX, y: event.clientY });
      return;
    }
    showMenu(id, event.clientX, event.clientY);
  };
  const tree=(id:string): ReactNode=>{
    const menuButton = (name: string) => <>
      <RenameAction name={name} disabled={busy} open={() => renameLayer(id, name)} />
      <span className={rows.grip} title="Drag to move" aria-hidden="true"><GripVertical size={15} /></span>
      <MoreActions name={name} expanded={menu?.id === id} open={(x, y) => showMenu(id, x, y)} />
    </>;
    if (id === 'page_body' && !findLayer(design.blocks, id)) {
      const name = design.names.page_body || 'Page content';
      return <li key={id}>
        <div className={rows.row}>
          <span className={rows.noCaret} />
          <button type="button" className={rows.name} title={name} aria-haspopup="dialog" onClick={() => openEditor({ kind: 'page' })}>
            <ContentIcon size={16} aria-hidden="true" /><span className={rows.words}><span>{name}</span></span>
          </button>
          <RenameAction name={name} disabled={busy} open={() => renameLayer(id, name)} />
          <MoreActions name={name} expanded={menu?.id === id} open={(x, y) => showMenu(id, x, y)} />
        </div>
      </li>;
    }
    const source=page.sections.find(section=>section.id===id);
    const custom=findLayer(design.blocks,id);if(!custom&&!source)return null;
    const placedSource=design.slots?.[id];
    const label=design.names[id]||source?.label||(custom?layerName(custom):'');
    const open=expanded.has(id);
    const children = custom?.blocks;
    const visible = !custom || !hiddenEverywhere(custom);
    const Icon = blockIcon(custom?.type ?? 'section');
    return <li key={id} data-layer-id={id} draggable={!busy} data-layer-drop={dropMark?.id === id ? dropMark.side : undefined}
      onDragStart={e => drag(e, id)} onDragEnd={finishDrag} onDragOver={e => dragOver(e, id)}
      onDragLeave={e => { if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDropMark(null); }}
      onDrop={e => drop(e, id)} onContextMenu={e => contextMenu(e, id, source)}>
      {source ? <LayerSection focus={setActive} section={label === source.label ? source : { ...source, label }} tools={menuButton(label)}
        renderRow={path => {
          const inside = rowHosts.get(path)?.blocks;
          return inside?.length ? <ul className={rows.list}>{inside.map(child => tree(child.id))}</ul> : null;
        }}
        onAdd={path => { if (cards[path]) { setActive(id); setPosition({ id: path, side: 'inside' }); setOnly(''); setLibrary('blocks'); } }}
        values={values} problems={problems} selection={selection} open={open} busy={busy} onSelect={part => { setActive(id); onSelect(part); }} onToggle={onToggle} onOpen={toggle} />
        : custom && <>
          <div className={rows.row} data-on={active === id} data-off={!visible}>
            {children ? <button type="button" className={rows.caret} aria-label={'Parts of ' + label} aria-expanded={open} onClick={() => toggle(id, !open)}><ChevronRight size={15} aria-hidden="true" /></button>
              : <span className={rows.noCaret} />}
            <button type="button" className={rows.name} data-layer-name="" onKeyDown={event => navigateLayers(event, setActive)} onKeyUp={event => focusLayer(event, setActive)} title={label} aria-pressed={active === id} onClick={() => { setActive(id); setDialog('edit'); }}>
              <Icon size={16} aria-hidden="true" /><span className={rows.words}><span>{label}</span></span>
            </button>
            <button type="button" role="switch" className={rows.act} data-keep={!visible} aria-checked={visible} aria-label={'Show ' + label + ' on the page'}
              title={visible ? 'Shown on the page. Press to hide it.' : 'Hidden on every device. Press to show it.'} disabled={busy}
              onClick={() => blockChange(id, layer => showLayer(layer, !visible))}>
              {visible ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
            </button>
            {menuButton(label)}
          </div>
          {open && (children?.length || placedSource) ? <ul className={rows.list}>{placedSource && !design.hidden.includes(placedSource) && tree(placedSource)}{children?.map(child => tree(child.id))}</ul> : null}
        </>}
    </li>;
  };
  const openLibrary = (mode: LibraryMode, side?: Placement['side']) => {
    setPosition(side ? { id: side === 'inside' && insideOriginal ? insideOriginal : active, side } : null);
    setOnly('');
    setLibrary(mode);
  };
  /**
   * Opens the library to add a block beside the content of one tab or answer.
   *
   * @param id - The block that is in that tab or answer now.
   */
  const addTo = (id: string) => {
    setDialog(null);
    openLibrary('blocks');
    setPosition({ id, side: 'with' });
  };
  const target = menu?.target;
  const labels = { ...Object.fromEntries(page.sections.map(section => [section.id, section.label])), ...design.names };
  const ancestry = layerPath(design.blocks, active, design.slots, labels);
  const hostPath = ancestry[0] && design.rowSlots?.[ancestry[0].id];
  const owner = hostPath?.split('/')[1];
  const branch = owner ? [
    ...layerPath(design.blocks, owner, design.slots, labels).slice(0,-1),
    {id:owner,label:cards[hostPath!] || labels[owner] || owner},
    ...ancestry.slice(1),
  ] : ancestry;
  const originalLabel = labels[active];
  const fieldActions = target ? [{ name: 'Edit ' + target.label, run: () => openEditor(target.part) }] : [];
  const menuSection = page.sections.find(section => section.id === menu?.id);
  const menuPath = target && 'path' in target.part ? target.part.path : undefined;
  const menuField = menuSection?.fields.find(field => field.path === menuPath);
  const menuItems = menuField && values[menuField.path];
  const paragraph = menu?.paragraph && menuField && isList(menuField) && Array.isArray(menuItems)
    ? paragraphTarget(menuField, menuItems, menu.paragraph) : undefined;
  const fieldCopy = menuSection && menuField && !isList(menuField) && target?.part.kind === 'field'
    ? fieldBlock(menuSection, menuField, values) : undefined;
  const fieldMenu = [
    ...fieldActions,
    ...(paragraph && menuField ? [{
      name: 'Duplicate paragraph', disabled: busy || paragraph.full,
      run: () => onChange(menuField.path, paragraph.copy()),
    }] : []),
    ...(fieldCopy && menuSection && menuField && menuSection.switch?.path ? [{
      name: 'Duplicate ' + menuField.label.toLowerCase(), disabled: busy, run: () => {
        const host = cards[menuField.path] ? menuField.path : menuSection.switch.path;
        save(insertLayers(design, [fieldCopy], { id: host, side: 'inside' }));
        toggle(menuSection.id, true);
        setActive(fieldCopy.id);
        onReveal?.(fieldCopy.id);
      },
    }] : []),
  ];
  return <MediaRights.Provider value={{edit:canSave,publish:canManageMedia}}><PictureBase.Provider value={page.picture_base}><CardOrder.Provider value={busy || previewing ? undefined : move => {
    const result = movedCards(page,values,move);
    if (result) onChange(move.path,result);
  }}><nav inert={previewing} aria-label="Layers" className={studio.sideBody} data-layer-keys=""><LayerTreeHeader collapse={()=>setExpanded(new Set())} expand={()=>{const all=(nodes:Layer[]):string[]=>nodes.flatMap(n=>[n.id,...all(n.blocks??[])]);setExpanded(new Set([...page.sections.map(s=>s.id),...all(design.blocks)]));}} choices={() => [
      ...originalChoices(page, values, design, openEditor),
      ...blockChoices(design.blocks.filter(block => !design.hidden.includes(block.id)), id => { setActive(id); setDialog('edit'); }),
    ]}>
    <LayerPath path={branch.length || !originalLabel ? branch : [{ id: active, label: originalLabel }]}
      select={id => { setActive(id); setDialog(null); }}
      reveal={ids => setExpanded(current => new Set([...current, ...ids]))}
      drop={dropMark && { side: dropMark.side, label: labels[dropMark.id] || layerPath(design.blocks, dropMark.id).at(-1)?.label || 'section' }} />
    <PageSettingsRow open={() => openEditor({ kind: 'page' })} />
    {brochures}
    <ul className={rows.list}>{roots.map(tree)}</ul>
    <div className={rows.foot}>
      <Button icon={<Plus size={16} />} fullWidth disabled={busy} aria-haspopup="dialog" onClick={() => onChooseStructure(endOfPage)}>Add section</Button>
      {removed.length > 0 && <details className={rows.removed}>
        <summary><Trash2 size={16} aria-hidden="true" />Removed sections <span>{removed.length}</span></summary>
        <ul>{removed.map(id => {
          const item = findLayer(design.blocks, id);
          const name = design.names[id] || page.sections.find(s => s.id === id)?.label || (item ? layerName(item) : 'Section');
          return <li key={id}><span>{name}</span><Button size="sm" aria-label={'Restore ' + name} icon={<RotateCcw size={14} />} onClick={() => restoreSection(id)}>Restore</Button></li>;
        })}</ul>
      </details>}
    </div>
    </LayerTreeHeader>
    {library&&<DesignLibrary key={libraryVisit} mode={library} destination={destination} onTry={(sections,name)=>onTry(insertTemplate(sections),name,sections[0]?.id??'')} catalogue={specs} initialName={only?title:page.name} canSave={canSave} onClose={()=>setLibrary(null)} onAdd={addBlock} onInsert={sections=>{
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
    {menu&&<LayerActions point={menu} close={()=>setMenu(null)} actions={menu.paragraph || target?.part.kind === 'field' ? fieldMenu : active==='page_body' && !node ? [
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
      {name:'Edit',run:edit},{name:'Appearance',run:()=>setDialog('edit')},{name:'Rename',run:()=>{setName(title);setRenameBack(null);setDialog('rename');}},{name:original ? 'Duplicate section' : 'Duplicate',run:()=>dup(menu.id)},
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
      {name:'Save as template',run:()=>{setOnly(active);setLibrary('save');}},{name:original||node?.type==='section'||node?.type==='saved_section'?'Delete section':'Delete block',danger:true,run:()=>remove(menu.id)}
    ]}/>}
    {dialog==='place' && original && <Modal open title={'Move '+title} onClose={()=>setDialog(null)}>
      <p>Choose where this section appears. Its content and live data move with it.</p>
      <Button fullWidth onClick={()=>place(original.id,'')}>Page level</Button>
      {destinations.map(item=><Button fullWidth key={item.id} onClick={()=>place(original.id,item.id)}>{item.label}</Button>)}
      <Button fullWidth onClick={()=>{
        const wrapper=makeLayer('section',true);
        wrapper.advanced={label:title+' layout'};
        const next=placeOriginal(insertDesign([wrapper],original.id),original.id,title,wrapper.id);
        save(next);
        const box=Object.keys(next.slots??{}).find(key=>next.slots?.[key]===original.id);
        setExpanded(current=>new Set([...current,wrapper.id,...(box?[box]:[])]));
        setActive(original.id);setDialog(null);
      }}>Create a section here</Button>
    </Modal>}
    {dialog==='rename'&&<RenameLayer section={!node || node.type==='section'} value={name} change={setName} backLabel={renameBack ? 'Back to settings' : undefined} close={()=>setDialog(renameBack)} save={saveName}/>}
    {dialog==='edit'&&(node||original)&&<Modal key={titleEdit?.request} open layerSettings title={(node ? blockName(node.type, specs[node.type]?.label) : title) + ' settings'} detail={node ? blockDetail(blockName(node.type, specs[node.type]?.label), title) : 'Section'} onClose={() => { setDialog(null); setTitleEdit(null); }}
      nameTool={{label:'Rename '+title,disabled:busy,run:()=>{setName(title);setRenameBack('edit');setDialog('rename');}}}>
      {catalogue.isLoading&&<BuilderLoading label="Loading block settings…" />}{catalogue.error&&<p role="alert">{catalogue.error.message} <button type="button" onClick={()=>void catalogue.refetch()}>Try again</button></p>}
      <InspectorTabs key={active} titleChild={titleEdit?.child} openLayer={setActive} addTo={addTo} advanced={Boolean(node)} layer={node??{id:active,type:'section',v:1,style:design.styles[active]}} initial={!node||['section','columns','grid','box'].includes(node.type)?'layout':'content'} change={updated=>{if(node)blockChange(active,()=>updated);else save({...design,styles:{...design.styles,[active]:updated.style??{}}});}}
        layout={node&&['columns','grid'].includes(node.type)?<BlockFields fields={layerFields(node,specs)} values={node.props??{}} change={props=>blockChange(active,n=>({...n,props}))}/>:undefined}>
        {node?.type==='saved_section'?<><p>Linked to Saved sections. Publish changes there to update every linked page.</p><SavedSectionFields value={String(node.props?.key??'')} change={key=>blockChange(active,n=>({...n,props:{key}}))}/></>:node&&<BlockFields onRemovePicture={node.type==='picture'?remove:undefined} emptyNote={catalogue.isSuccess ? emptyNote(node.type) : undefined} fields={['columns','grid'].includes(node.type) ? {} : layerFields(node,specs)} values={node.props??{}} change={props=>blockChange(active,n=>({...n,props}))}/>}
        {node?.blocks&&!panelTypes.has(node.type)&&<Button size="sm" icon={<Plus size={15} />} onClick={()=>{setDialog(null);openLibrary('blocks');}}>Add block here</Button>}
        {original&&<Button onClick={()=>{setDialog(null);openEditor({kind:'section',section:original.id});}}>Edit section content</Button>}
      </InspectorTabs>
    </Modal>}
  </nav></CardOrder.Provider></PictureBase.Provider></MediaRights.Provider>;
}
