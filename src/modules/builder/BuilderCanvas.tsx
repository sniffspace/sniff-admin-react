import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLibraryRequest } from './useLibraryRequest';
import { endOfPage, insertLayerCopy, insertLayers, panelTypes, pastePlacement, type Placement } from './layerInsertion';
import {writeTableCell} from './tableCells';
import { PageSeoPanel } from './PageSeoPanel';
import { focusLayer, navigateLayers } from './layerKeys';
import { useEditorShortcuts } from './useEditorShortcuts';
import { ChevronRight, ExternalLink, Eye, EyeOff, GripVertical, LayoutGrid, LayoutTemplate, Pencil, Plus, Redo2, Trash2, Undo2 } from 'lucide-react';
import { useBlocker } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import {EditorPopover as Modal} from './EditorPopover';
import { toast } from '@/hooks/useToast';
import {emptyNote, layerFields} from './layerFields';
import {MediaRights} from './MediaGallery';
import {PictureBase} from './BuilderPictureField';
import {TemplatePreviewBar} from './TemplatePreviewBar';
import { DesignLibrary, type LibraryMode } from './DesignLibrary';
import { RenameLayer } from './RenameLayer';
import { MoreActions, LayerActions, RenameAction, type MenuPoint } from './LayerActions';
import {makeStructure} from './sectionStructures';
import { layerPath } from './layerPath';
import { LayerPath } from './LayerLocation';
import { LayerTreeHeader } from './LayerTreeHeader';
import { blockChoices } from './blockChoices';
import {SectionLayoutPicker} from './SectionLayoutPicker';
import { ApiError } from '@/lib/http';
import { cloneLayers, downloadLayout, layerName, makeLayer } from '../app-pages/nativeDesign';
import { BlockFields } from './BlockFields';
import {InspectorTabs} from './InspectorTabs';
import { builderApi, builderPath, type BuilderKind, type Catalogue } from './api';
import { editLayer, findLayer, hiddenEverywhere, moveLayer, parentLayer, publicationMessage, showLayer, type BuilderContent, type Layer } from './layers';
import { SavedSectionFields } from './SavedSectionFields';
import { SitePartDialog, SitePartNavigator, type SiteSelection } from './SitePartTools';
import { dropLayer, dropSide, relocateLayer, type DropSide } from './relocate';
import { typedPath } from './typing';
import { copyLayer, copyStyle, readLayer, readStyle } from './layerClipboard';
import { useDraftCopy } from './draftCopy';
import { LIBRARY, libraryPath, type LibraryKind } from './library';
import { useOnline } from './useOnline';
import { useOtherEditor } from './useOtherEditor';
import { checkPage, refusedBlocks, serverProblems, siteLinks, type PageProblem } from './pageCheck';
import { useAutosave } from './useAutosave';
import { isNewPage, startPage } from './pageTemplates';
import { formatClock } from '@/lib/format';
import { EditorError, EditorNotice, EditorNotices, PageProblems, PublishAdvice } from './EditorNotices';
import { VisualCanvas, type CanvasDevice } from './VisualCanvas';
import { Studio, StudioBar, StudioDevices, StudioHistoryLink, StudioPanelSwitch, StudioStatus, StudioWork } from './Studio';
import { startingDevice, useNarrow } from './viewport';
import { blockDetail, blockIcon, blockName } from './blockIcons';
import styles from './Builder.module.css';
import rows from './Layers.module.css';
import inspector from './Inspector.module.css';
import fields from './EditorFields.module.css';
import studio from './Studio.module.css';

// What one publish check can look up (builder.validator.js).
const MAX_LINKS = 200;

/**
 * Flattens a page once for layer numbers, container targets and Collapse all.
 *
 * @param nodes - Ordered roots of a page or subtree.
 * @returns Layers in reading order.
 */
function collect(nodes: Layer[]): Layer[] {
  return nodes.flatMap(node => [node, ...collect(node.blocks ?? [])]);
}

interface Props { alreadyLive?:boolean; defaultNotice?: BuilderContent['notice']; pictureBase?:string|null; canPublish?:boolean; canSaveTemplate?:boolean; publicUrl?:string|null; sharedPart?: 'header'|'footer'; entryKind?: LibraryKind; pageName?: string; pageKey: string; initial: BuilderContent; marker: string; catalogue: Catalogue; frameUrl?: string | null }

/** Edits nested page layers while preserving the original content and the draft's optimistic lock. */
export function BuilderCanvas({ pageKey, entryKind, alreadyLive=false, initial, marker, catalogue: blocks, frameUrl, pageName, sharedPart, defaultNotice, canPublish=false, canSaveTemplate=false, publicUrl, pictureBase=null }: Props) {
  // The server refuses a Saved section inside a Saved section, so it is not offered there.
  const catalogue = useMemo(() => entryKind === 'saved_section' ? Object.fromEntries(Object.entries(blocks).filter(([type]) => type !== 'saved_section')) : blocks, [blocks, entryKind]);
  const kind: BuilderKind = entryKind ?? (sharedPart ? 'shared_part' : 'page');
  const viewPath = entryKind ? libraryPath(entryKind, pageKey) : sharedPart ? builderPath + '/site/' + sharedPart : builderPath + '/' + encodeURIComponent(pageKey);
  const store = (token: string, value: BuilderContent) => entryKind ? builderApi.saveEntry(entryKind, pageKey, token, value)
    : sharedPart ? builderApi.saveShared(pageKey, token, value) : builderApi.save(pageKey, token, value);
  const cache = useQueryClient();
  const [previewSignedIn, setPreviewSignedIn] = useState(false);
  const [content, setContent] = useState(initial);
  const latestContent = useRef(content);
  useLayoutEffect(() => { latestContent.current = content; }, [content]);
  const saveButton = useRef<HTMLButtonElement>(null);
  const [past, setPast] = useState<BuilderContent[]>([]);
  const [future, setFuture] = useState<BuilderContent[]>([]);
  // Counts Undo and Redo, so the open settings are drawn again from the page that came back.
  const [steps, setSteps] = useState(0);
  const [folded,setFolded]=useState<Set<string>>(new Set());
  const [selected, setSelected] = useState(initial.sections[0]?.id ?? '');
  const [titleEdit, setTitleEdit] = useState<{ child: string; request: number } | null>(null);
  const [panel, setPanel] = useState<SiteSelection | LibraryMode | 'settings' | 'rename' | 'seo' | 'structure' | null>(null);
  const [libraryVisit, showLibrary] = useLibraryRequest(setPanel);
  const siteControls = panel && typeof panel === 'object' ? panel : null;
  const library = typeof panel === 'object' || panel === 'settings' || panel === 'rename' || panel === 'seo' || panel === 'structure' ? null : panel;
  const inspecting = panel === 'settings';
  const [trial,setTrial]=useState<{doc:BuilderContent;name:string;id:string}|null>(null);
  const [insertedTable, setInsertedTable] = useState<string>();
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [scope,setScope]=useState('');
  const [menu,setMenu]=useState<MenuPoint|null>(null);
  const [rename, setRename] = useState('');
  // The rename box goes back to the settings it was opened from, or to the Layers list.
  const [renameBack, setRenameBack] = useState<'settings' | null>(null);
  const lastPanel = useRef(panel);
  const [confirmPublish,setConfirmPublish]=useState(false);
  const [checking, setChecking] = useState(false);
  const [advice, setAdvice] = useState<PageProblem[]>([]);
  const [side,setSide]=useState<'layers'|'settings'>(sharedPart ? 'settings' : 'layers');
  const [published,setPublished]=useState(false);
  const [device, setDevice] = useState<CanvasDevice>(startingDevice);
  const [pane, setPane] = useState<'layers' | 'canvas' | 'settings'>('canvas');
  const [preview, setPreview] = useState(false);
  const narrow = useNarrow();
  const [error, setError] = useState('');
  const [conflict,setConflict] = useState(false);
  const [problems, setProblems] = useState<PageProblem[]>([]);
  const reportFailure = (failure:unknown, fallback:string, sent = content) => {
    const changed = failure instanceof ApiError && ((failure.status === 409 && failure.type === 'changed') || failure.type === 'no_draft');
    setConflict(changed);
    const refused = refusedBlocks(failure, sent);
    setProblems(refused);
    if (refused.length) { setError(''); return; }
    setError(changed ? 'The saved version has changed. Your edits are still here. Download your layout before opening the latest version.' :
      failure instanceof Error ? failure.message : fallback);
  };
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const dragged = useRef('');
  const [drop, setDrop] = useState<{ id: string; side: DropSide } | null>(null);
  const typing = useRef({ path: '', at: 0 });
  const [baseMarker,setBaseMarker] = useState(marker);
  // A recovered copy must keep its original revision through reconnects, undo and browser restarts.
  const [recoveryMarker, setRecoveryMarker] = useState<string | null>(null);
  // The same revision for code that waits: a save that starts behind another needs the newest one.
  const token = useRef(marker);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const keep = (next: string, value: BuilderContent) => { token.current = next; setBaseMarker(next); setBaseline(value); setSavedAt(new Date()); };
  const [baseline,setBaseline] = useState(initial);
  const dirty = content !== baseline;
  const online = useOnline();
  const other = useOtherEditor(kind, pageKey);
  const copy = useDraftCopy({ id: kind + ':' + pageKey, value: content, marker: recoveryMarker ?? baseMarker, dirty });
  const needsReview = dirty && recoveryMarker !== null;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const entryKeys = kind === 'page' ? ['builder-entry', pageKey] : ['builder-entry', kind, pageKey];
  /** Marks what other screens show of this page as old, so they ask again when they are opened. */
  const refreshLater = () => {
    for (const queryKey of [entryKeys, ['builder-history', kind, pageKey], ['builder-pages'], ['app-pages']]) void cache.invalidateQueries({ queryKey, refetchType: 'none' });
  };
  const auto = useAutosave({
    value: content, dirty, paused: saving || Boolean(trial) || conflict || needsReview || !online,
    send: async value => {
      keep((await store(token.current, value)).draft_token, value);
      setError('');
      refreshLater();
    },
    refused: (failure, value) => reportFailure(failure, 'The draft could not be saved. Your changes are still here.', value),
  });
  const layer = findLayer(content.sections, selected);
  const select = useCallback((id: string, childId?: string) => {
    if (!findLayer(content.sections, id)) return;
    setTitleEdit(previous => childId ? { child: childId, request: (previous?.request ?? 0) + 1 } : null);
    setSelected(id);
    setPanel('settings');
    setSide('layers');
    setPane(current => current === 'settings' ? 'layers' : current);
  }, [content.sections]);
  function change(next: BuilderContent) {
    if (next === content || trial || confirmPublish) return;
    if (!dirty && recoveryMarker !== null) setRecoveryMarker(null);
    // Letters typed without a pause are one step, so a sentence never pushes earlier work out of Undo.
    const path = typedPath(content, next);
    const now = Date.now();
    const joined = path !== null && path === typing.current.path && now - typing.current.at < 750 && past.length > 0;
    typing.current = { path: path ?? '', at: now };
    if (!joined) setPast([...past.slice(-99), content]);
    setFuture([]); setContent(next); setError(''); setProblems([]);
  }
  const treeForInsert = { blocks: content.sections, order: content.sections.map(section => section.id) };
  const point: Placement = placement ?? {
    id: selected, side: layer && catalogue[layer.type]?.holds ? 'inside' : 'after',
  };
  const destination = { tree: treeForInsert, point, choose: setPlacement };
  function add(kind: string, target = point) {
    if (trial || !catalogue[kind]) return;
    const top = kind === 'section' || catalogue[kind]?.top;
    if(kind==='section'){setPlacement(target);setPanel('structure');setPane('canvas');return;}
    const next = makeLayer(kind,Boolean(catalogue[kind]?.holds));
    const inserted = insertLayers(treeForInsert, [next], target, Boolean(top));
    change({...content, sections: inserted.blocks});
    setInsertedTable(next.id);
    setSelected(next.id);
    setSide('layers');
    setPane('canvas');
    setPanel('settings');
  }
  async function save() {
    if (busy.current || trial) return;
    busy.current = true; setSaving(true); setError(''); setProblems([]);
    try {
      await auto.settled();
      // Work can go on while this runs: what is added now stays unsaved and goes with the next save.
      keep((await store(token.current, content)).draft_token, content);
      setRecoveryMarker(null);
      copy.forget();
      setConflict(false);
      refreshLater();
      toast.success('Draft saved');
    } catch (failure) { reportFailure(failure,'The draft could not be saved. Your changes are still here.'); }
    finally { busy.current = false; setSaving(false); }
  }
  async function publishCurrent(){
    if(busy.current || !canPublish || trial)return;
    busy.current=true;setSaving(true);setError('');setProblems([]);
    try{
      await auto.settled();
      if(dirty || token.current==='none'){
        keep((await store(token.current,content)).draft_token,content);copy.forget();
        setRecoveryMarker(null);
      }
      const reviewed=token.current;
      const result=entryKind?await builderApi.publishEntry(entryKind,pageKey,reviewed):sharedPart?await builderApi.publishShared(pageKey,reviewed):await builderApi.publish(pageKey,reviewed);
      keep('none',content);setPublished(true);setConflict(false);
      await Promise.all([['app-pages'],['builder-pages'],['builder-entry'],['builder-library'],['builder-canvas-parts'],['saved-section-picker']].map(queryKey=>cache.invalidateQueries({queryKey,refetchType:'none'})));
      toast.success('Version '+result.version+' published');
    }catch(failure){reportFailure(failure,'The page could not be published. Your changes are still here.');}
    finally{busy.current=false;setSaving(false);setConfirmPublish(false);}
  }
  const locked = Boolean(trial) || confirmPublish || checking;
  const step = (direction: 'undo' | 'redo') => {
    const undo = direction === 'undo';
    const next = undo ? past.at(-1) : future[0];
    if (!next || locked) return;
    typing.current = { path: '', at: 0 };
    setPast(undo ? past.slice(0, -1) : [...past, content]);
    setFuture(undo ? [content, ...future] : future.slice(1));
    setContent(next);
    if (!findLayer(next.sections, selected)) setSelected(next.sections[0]?.id ?? '');
    setMenu(null);
    // The settings stay open while their block is still on the page, so a setting can be undone and
    // tried again without choosing the block a second time. Every other tool closes.
    if (panel !== 'settings' || !findLayer(next.sections, selected)) setPanel(null);
    setSteps(count => count + 1);
    setPlacement(null);
    setError('');
    setProblems([]);
    setInsertedTable(undefined);
  };
  useEffect(() => {
    // A control that was drawn again cannot keep the keyboard, so its panel takes it: the next key still reaches the editor.
    if (steps && document.activeElement === document.body) document.querySelector<HTMLElement>('[data-layer-settings]')?.focus({ preventScroll: true });
  }, [steps]);
  useEffect(() => {
    const closed = (lastPanel.current === 'settings' || lastPanel.current === 'rename') && panel === null;
    lastPanel.current = panel;
    // Settings that came back after a rename have no control of their own to hand the keyboard to, so the chosen layer's row takes it.
    if (closed && selected && document.activeElement === document.body) document.querySelector<HTMLElement>('[data-layer-id="' + CSS.escape(selected) + '"] [data-layer-name]')?.focus({ preventScroll: true });
  }, [panel, selected]);
  const holds = (type: string) => Boolean(catalogue[type]?.holds);
  const removeLayer = (id: string) => { change(editLayer(content, id, () => null)); setSelected(''); setPanel(null); };
  const keepCopy = (node: Layer) => {
    const stored = copyLayer(node);
    if (stored) toast.success('Copied', layerName(node));
    else toast.error('Not copied', 'This browser is blocking storage.');
    return stored;
  };
  const pasteAt = (id: string) => {
    const node = readLayer(catalogue);
    if (!node) { toast.error('Nothing to paste', 'Copy a section or block first.'); return; }
    const target = findLayer(content.sections, id);
    if (id && !target) return;
    const whole = node.type === 'section' || Boolean(catalogue[node.type]?.top);
    const at: Placement = !target ? endOfPage : whole ? { id, side: 'after' }
      : pastePlacement(content.sections, id, holds(target.type));
    change({ ...content, sections: insertLayers(treeForInsert, [node], at, whole).blocks });
    setSelected(node.id);
    setInsertedTable(node.id);
    setPanel(null);
  };
  const commandTarget = (id = selected) => findLayer(content.sections, id);
  const press = useEditorShortcuts({
    disabled: locked || preview || Boolean(panel && panel !== 'settings') || Boolean(menu),
    undo: () => step('undo'), redo: () => step('redo'), save: () => void save(),
    layer: {
      copy: id => { const target = commandTarget(id); if (target) keepCopy(target); },
      cut: id => { const target = commandTarget(id); if (target && keepCopy(target)) removeLayer(target.id); },
      paste: (id = selected) => pasteAt(id),
      duplicate: id => { const target = commandTarget(id); if (target) duplicate(target); },
      remove: id => { const target = commandTarget(id); if (target) removeLayer(target.id); },
    },
  });
  const askToPublish = async () => {
    if (!dirty && token.current === 'none' && (published || alreadyLive)) {
      toast.info('Nothing to publish yet', 'Change something on the page first.');
      return;
    }
    const { errors, warnings } = sharedPart ? { errors: [], warnings: [] } : checkPage(content, catalogue, !entryKind);
    setProblems(errors);
    if (errors.length) return;
    if (kind === 'page') {
      setChecking(true);
      const links = siteLinks(content, catalogue);
      try {
        const found = serverProblems(await builderApi.publishCheck(pageKey, [...new Set(links.map(link => link.address))].slice(0, MAX_LINKS)), links);
        errors.push(...found.errors);
        warnings.push(...found.warnings);
      } catch {
        // This check only advises: the page itself can still be published without it.
        warnings.push({ id: '', message: 'The links and search title could not be checked just now.' });
      } finally { setChecking(false); }
      if (latestContent.current !== content) {
        setProblems([]);
        setError('The page changed during the check. Choose Publish to check it again.');
        return;
      }
      setProblems(errors);
      if (errors.length) return;
    }
    setAdvice(warnings);
    setConfirmPublish(true);
  };
  const state = saving ? 'Saving…' : dirty ? auto.failed ? 'Not saved yet' : 'Unsaved changes'
    : baseMarker !== 'none' ? savedAt ? 'Draft saved at ' + formatClock(savedAt) : 'Draft saved'
    : published || alreadyLive ? 'Published' : sharedPart ? 'Original design' : 'Original layout';
  function tree(nodes: Layer[]) {
    return <ul className={rows.list}>{nodes.map(node => {
      const name = layerName(node);
      const kindName = blockName(node.type, catalogue[node.type]?.label);
      const words = typeof node.props?.text === 'string' ? node.props.text : '';
      const open = !folded.has(node.id);
      const shown = !hiddenEverywhere(node);
      const Icon = blockIcon(node.type);
      return <li key={node.id} data-layer-id={node.id} draggable={!locked}
        onContextMenu={e => { e.preventDefault(); e.stopPropagation(); setSelected(node.id); setMenu({ id: node.id, x: e.clientX, y: e.clientY }); }}
        onDragStart={e => { e.stopPropagation(); dragged.current = node.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', node.id); }}
        onDragEnd={() => { dragged.current = ''; setDrop(null); }}>
        <div className={rows.row} data-on={node.id === selected} data-off={!shown} data-drop={drop?.id === node.id ? drop.side : undefined}
          onDragOver={e => {
            if (!dragged.current) return;
            const box = e.currentTarget.getBoundingClientRect();
            const side = dropSide(content, dragged.current, node.id, box.height ? (e.clientY - box.top) / box.height : 0.5, holds);
            if (side) e.preventDefault();
            if (drop?.id !== node.id || drop.side !== side) setDrop(side && { id: node.id, side });
          }}
          onDragLeave={e => { if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDrop(null); }}
          onDrop={e => {
            e.preventDefault();
            e.stopPropagation();
            const id = dragged.current;
            dragged.current = '';
            setDrop(null);
            if (!id || locked) return;
            // The pointer can cross the row midpoint after the last dragover.
            const box = e.currentTarget.getBoundingClientRect();
            const at = box.height ? (e.clientY - box.top) / box.height : 0.5;
            const side = dropSide(content, id, node.id, at, holds);
            if (side) change(dropLayer(content, id, node.id, side, holds));
          }}>
          {node.blocks?.length
            ? <button type="button" className={rows.caret} aria-label={(open ? 'Collapse ' : 'Expand ') + name} aria-expanded={open}
                onClick={() => setFolded(old => { const next = new Set(old); if (next.has(node.id)) next.delete(node.id); else next.add(node.id); return next; })}>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            : <span className={rows.noCaret} />}
          <button type="button" className={rows.name} data-layer-name="" onKeyDown={event => navigateLayers(event, setSelected)} onKeyUp={event => focusLayer(event, setSelected)} title={name} aria-pressed={node.id === selected} onClick={() => select(node.id)}>
            <Icon size={16} aria-hidden="true" />
            <span className={rows.words}><span>{node.advanced?.label ? name : kindName}</span>{words && <small>{words}</small>}</span>
          </button>
          <RenameAction name={name} disabled={locked} open={() => { setSelected(node.id); setRename(name); setRenameBack(null); setPanel('rename'); }} />
          <span className={rows.grip} title="Drag to move" aria-hidden="true"><GripVertical size={15} /></span>
          <button type="button" role="switch" className={rows.act} data-keep={!shown} aria-checked={shown} aria-label={'Show ' + name + ' on the page'}
            title={shown ? 'Shown on the page. Press to hide it.' : 'Hidden on every device. Press to show it.'} disabled={locked}
            onClick={() => change(editLayer(content, node.id, layer => showLayer(layer, !shown)))}>
            {shown ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
          </button>
          <MoreActions name={name} expanded={menu?.id === node.id} open={(x, y) => { setSelected(node.id); setMenu({ id: node.id, x, y }); }} />
        </div>
        {node.blocks?.length && open ? tree(node.blocks) : null}
      </li>;
    })}</ul>;
  }
  const layers = useMemo(() => collect(content.sections), [content.sections]);
  const places = useMemo(() => {
    if (!inspecting || !layer || layer.type === 'section' || catalogue[layer.type]?.top) return [];
    const excluded = new Set(collect([layer]).map(node => node.id));
    const parent = parentLayer(content.sections, layer.id);
    if (parent) excluded.add(parent.id);
    return layers.flatMap((node, index) =>
      catalogue[node.type]?.holds && !excluded.has(node.id) ? [{ node, number: index + 1 }] : []);
  }, [catalogue, content.sections, inspecting, layer, layers]);
  const openLibrary = (mode: LibraryMode, atEnd = false, at?: Placement) => {
    setPlacement(atEnd ? endOfPage : at ?? null);
    setScope('');
    showLibrary(mode);
  };
  const withSections = (sections: Layer[], at = point) =>
    ({...content, sections: insertLayers(treeForInsert, sections, at, true).blocks});
  const addStructure = (id: string, at = point) => {
    const section = makeStructure(id);
    if (!section || trial) return;
    change(withSections([section], at));
    setSelected(section.blocks?.[0]?.blocks?.[0]?.id ?? section.id);
    setInsertedTable(section.id);
    setSide('layers');
    setPane('canvas');
    setPanel(current => current === 'structure' ? null : current);
  };
  /** Opens the library to add a block beside the content of one tab or answer. */
  const addTo = (id: string) => openLibrary('blocks', false, { id, side: 'with' });
  const insertInto = useCallback((id:string) => {
    const node = findLayer(content.sections, id);
    if (node && catalogue[node.type]?.holds) {
      setSelected(id);
      setPlacement({id,side:'inside'});
      showLibrary('blocks');
    }
  }, [catalogue,content.sections,showLibrary]);
  const menuLayer=menu?findLayer(content.sections,menu.id):undefined;
  const siblings = menuLayer && (parentLayer(content.sections, menuLayer.id)?.blocks ?? content.sections);
  const position = siblings?.findIndex(item => item.id === menuLayer?.id) ?? -1;
  const fileSections=()=>{const item=scope?findLayer(content.sections,scope):undefined;return item && !catalogue[item.type]?.top && item.type!=='section' ? [{id:'template-section',type:'section',v:1,blocks:[item]}] : item ? [item] : content.sections;};
  const duplicate=(node:Layer)=>{
    const [copy]=cloneLayers([node]);if(!copy)return;
    const next = insertLayerCopy(treeForInsert, node.id, copy);
    if (next === treeForInsert) return;
    change({ ...content, sections: next.blocks });
    setSelected(copy.id);
  };
  const settings=layer && <InspectorTabs key={layer.id} titleChild={titleEdit?.child} revision={steps} layer={layer} openLayer={select} addTo={addTo} change={updated=>change(editLayer(content,layer.id,()=>updated))} initial={['section','columns','box','grid'].includes(layer.type)?'layout':'content'} layout={['columns','grid'].includes(layer.type)?<BlockFields fields={layerFields(layer,catalogue)} values={layer.props??{}} change={props=>change(editLayer(content,layer.id,n=>({...n,props})))}/>:undefined}>{layer.type==='saved_section'?<SavedSectionFields value={String(layer.props?.key??'')} change={key=>change(editLayer(content,layer.id,n=>({...n,props:{...n.props,key}})))}/>:<BlockFields key={layer.id} onRemovePicture={layer.type==='picture'?()=>{change(editLayer(content,layer.id,()=>null));setPanel(null);setSelected('');setSide('layers');}:undefined} emptyNote={emptyNote(layer.type)} fields={['columns','grid'].includes(layer.type) ? {} : layerFields(layer,catalogue)} values={layer.props??{}} change={props=>change(editLayer(content,layer.id,n=>({...n,props})))}/>}{Array.isArray(layer.blocks)&&!panelTypes.has(layer.type)&&<Button size="sm" icon={<Plus size={15} />} onClick={()=>insertInto(layer.id)}>Add block here</Button>}</InspectorTabs>;
  const layerActions = layer && <div className={inspector.foot}>
        {places.length > 0 && <label className={fields.field}>Move into another section or box<select value="" onChange={e => { if (e.target.value) change(relocateLayer(content,layer.id,e.target.value,Number.MAX_SAFE_INTEGER,type=>Boolean(catalogue[type]?.holds))); }}><option value="">Choose a container</option>{places.map(({ node: n, number }) => <option key={n.id} value={n.id}>{catalogue[n.type]?.label} · {n.advanced?.label ? String(n.advanced.label) : number}</option>)}</select></label>}
        {layer.from && <p className={inspector.note}>Older app versions keep this original section. Hide it on all devices to hide it there too.</p>}
        <Button variant="dangerQuiet" icon={<Trash2 size={16} />} fullWidth disabled={locked} onClick={() => { change(editLayer(content, layer.id, () => null)); setSelected(''); setPanel(null); }}>Remove from draft</Button>
  </div>;
  const showLayers = side === 'layers' || !sharedPart;
  const openTab = (tab: 'layers' | 'settings') => { setPanel(null); setSide(tab); setPane(tab); };
  return <MediaRights.Provider value={{edit:canSaveTemplate,publish:canPublish}}><PictureBase.Provider value={pictureBase}><Studio>
    <StudioBar back={entryKind ? libraryPath(entryKind) : builderPath} backLabel={entryKind && 'Back to ' + LIBRARY[entryKind].many.toLowerCase()} title={pageName || 'Page'}
      status={<StudioStatus tone={dirty ? 'unsaved' : state === 'Published' ? 'live' : 'quiet'}>{state}</StudioStatus>}
      tools={!preview && <>
        <StudioPanelSwitch closeTool={() => setPanel(null)} />
        <Button variant="secondary" className={studio.tight} icon={<Plus size={16} />} aria-label="Add block" title="Add block" disabled={locked} aria-haspopup="dialog" onClick={()=>openLibrary('blocks')}>Add block</Button>
        <Button variant="ghost" className={studio.compact} icon={<LayoutTemplate size={16} />} aria-label="Templates" title="Templates" disabled={locked} aria-haspopup="dialog" onClick={()=>openLibrary('templates')}>Templates</Button>
      </>}
      centre={<StudioDevices device={device} choose={next => { setPanel(null); setDevice(next); setPane('canvas'); }} />}
      quick={<>
        {!preview && <>
          <button type="button" className={studio.iconButton} aria-label="Undo" title="Undo (Ctrl+Z)" aria-keyshortcuts="Control+z Meta+z" disabled={!past.length || locked} onClick={() => step('undo')}><Undo2 size={18} aria-hidden="true" /></button>
          <button type="button" className={studio.iconButton} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y" disabled={!future.length || locked} onClick={() => step('redo')}><Redo2 size={18} aria-hidden="true" /></button>
        </>}
        <StudioHistoryLink to={viewPath} />
        {(published || alreadyLive) && publicUrl && <a className={studio.iconButton} href={publicUrl} target="_blank" rel="noopener noreferrer" aria-label="View live page" title="View live page (opens a new tab)"><ExternalLink size={18} aria-hidden="true" /></a>}
        <Button variant="ghost" className={studio.compact} icon={preview ? <Pencil size={16} /> : <Eye size={16} />} aria-pressed={preview} aria-label={preview ? 'Back to editing' : 'Preview'} title={preview ? 'Back to editing' : 'See the page as a visitor does'} onClick={() => { setPanel(null); setPreview(!preview); setPane('canvas'); }}>{preview ? 'Back to editing' : 'Preview'}</Button>
      </>}
      actions={<>
        <Button ref={saveButton} variant="secondary" loading={saving} disabled={Boolean(trial)} onClick={() => void save()}>Save draft</Button>
        {canPublish && <Button variant="primary" loading={checking} disabled={saving || Boolean(trial)} onClick={() => void askToPublish()}>Publish</Button>}
      </>} />
    <div className={studio.notices}>
      <EditorNotices online={online} kept={copy.kept} other={other} saveButton={saveButton}
        found={copy.found && { at: copy.found.at, changed: copy.found.marker !== baseMarker }}
        restore={() => {
          if (!copy.found || !Array.isArray(copy.found.value.sections) || trial || confirmPublish) return;
          change(copy.found.value);
          if (copy.found.marker !== baseMarker) setRecoveryMarker(copy.found.marker);
          copy.taken();
        }} discard={copy.forget} />
      {needsReview && <EditorNotice tone="warning">Automatic saving is paused. Review your recovered changes before you replace the newer draft with Save draft{canPublish && ' or Publish'}.</EditorNotice>}
      <PageProblems title="Finish these parts first. Choose one to open it." problems={problems} open={id => { setSelected(id); setPanel('settings'); }} />
      {(error || conflict) && <EditorError>{error || 'The saved version has changed. Your edits are still here. Download your layout before opening the latest version.'}
        {conflict && <>
          <Button size="sm" onClick={()=>downloadLayout({format:'sniffspace-layout',version:1,name:pageName || 'My layout',sections:content.sections})}>Download my layout</Button>
          <a href={viewPath} target="_blank" rel="noopener noreferrer">View saved page</a>
        </>}
      </EditorError>}
    </div>
    {kind === 'page' && <PageSeoPanel key={pageKey} open={panel === 'seo'} close={() => setPanel(null)} pageKey={pageKey} builder canSave={canPublish}/>}
    <StudioWork pane={pane === 'canvas' ? 'canvas' : 'side'} side={!preview && <>
      <div className={`${studio.tabs} ${studio.twin}`} role="group" aria-label="Editing panel">
        {sharedPart && <button type="button" aria-pressed={!showLayers} onClick={() => openTab('settings')} title={sharedPart === 'header' ? 'Header and menus' : 'Footer and menus'}>Menus</button>}
        <button type="button" aria-pressed={showLayers} onClick={() => openTab('layers')}>Layers</button>
        {kind === 'page' && <button type="button" aria-haspopup="dialog" onClick={() => setPanel('seo')}>SEO</button>}
      </div>
      {showLayers ? <div inert={Boolean(trial)} className={studio.sideBody} data-layer-keys="">
        <LayerTreeHeader collapse={()=>setFolded(new Set(layers.filter(n=>n.blocks?.length).map(n=>n.id)))} expand={()=>setFolded(new Set())} choices={() => blockChoices(content.sections, select)}>
        <LayerPath path={layerPath(content.sections, selected)} select={setSelected}
          reveal={ids => setFolded(current => current.size ? new Set([...current].filter(id => !ids.includes(id))) : current)}
          drop={drop && { side: drop.side, label: layerPath(content.sections, drop.id).at(-1)?.label || 'block' }} />
        <section aria-label="Layers">
        {/* A phone shows the page first: a long page's layers are drawn when they are opened. */}
        {narrow && pane === 'canvas' ? null : content.sections.length ? tree(content.sections) : <p className={rows.none}>No sections yet. Add one to start the page.</p>}
        <div className={rows.foot}><Button icon={<Plus size={16} />} fullWidth disabled={locked} onClick={() => add('section', endOfPage)}>Add section</Button></div>
        </section>
        </LayerTreeHeader>
      </div> : sharedPart && <section className={studio.sideBody} aria-label="Site design settings" inert={Boolean(trial)}>
        <SitePartNavigator part={sharedPart} content={content} change={change} defaultNotice={defaultNotice}
          member={previewSignedIn} audience={setPreviewSignedIn} active={siteControls?.target}
          open={target => setPanel({ target, from: 'tools' })}
          addSection={() => add('section', endOfPage)} />
      </section>}
    </>}>
      <section data-builder-canvas="" aria-label="Page canvas" className={studio.canvas} data-device={device}>
        {panel === 'structure' && <SectionLayoutPicker destination={destination} choose={addStructure} close={() => setPanel(null)}/>}
        {trial || content.sections.length || sharedPart || frameUrl ? <VisualCanvas key={frameUrl ?? ''} src={frameUrl || ''} onLayerFocus={id=>{if(findLayer(content.sections,id))setSelected(id);}} onKey={press} device={device} content={trial?.doc??content} reveal={trial?.id ?? insertedTable} onCell={edit=>!trial && change(editLayer(content,edit.id,node=>writeTableCell(node,edit)))} onCanvasInsert={mode=>{if(trial||typeof mode!=='string')return;if(mode==='table'){const node=makeLayer('table');const section={...makeLayer('section'),blocks:[node]};change({...content,sections:[...content.sections,section]});setSelected(node.id);setInsertedTable(node.id);setPanel(null);}else if(mode.startsWith('structure:'))addStructure(mode.slice(10),endOfPage);else if(mode==='section')add('section', endOfPage);else if(mode==='blocks'||mode==='import'||mode==='templates')openLibrary(mode,true);}} onAction={(id,action,x,y)=>{if(trial)return;const n=findLayer(content.sections,id);if(!n)return;setSelected(id);if(action==='insert'){openLibrary('blocks', false, {id,side:catalogue[n.type]?.holds?'inside':'after'});return;}if(action==='edit'){setPanel('settings');return;}if(action==='duplicate'){duplicate(n);return;}if(action==='delete'){change(editLayer(content,id,()=>null));setSelected('');return;}setMenu({id,x,y});}} selected={selected} preview={preview || Boolean(trial)} pageKey={pageKey} pageName={pageName || (sharedPart ? 'Site '+sharedPart : pageKey)} sharedPart={sharedPart} previewSignedIn={previewSignedIn} onSelect={(id,childId)=>{
          if (trial || preview) return;
          if (sharedPart && (id === '@site-content' || id.startsWith('@site:'))) {
            setPanel({ target: id === '@site-content' ? 'content' : id.slice(6), from: 'canvas' });
            return;
          }
          select(id, childId);
        }} onInsert={trial ? () => {} : insertInto} onText={(id,value)=>{const node=findLayer(content.sections,id); const field=node && catalogue[node.type]?.fields?.text; if (field?.kind === 'text' && value.length <= (field.max ?? 2000)) change(editLayer(content,id,n=>({...n,props:{...n.props,text:value}})));}} />
          : <div className={styles.emptyCanvas}><LayoutGrid size={28} aria-hidden="true" /><p>This page has no sections yet.</p>
            {!preview && <Button onClick={() => add('section', endOfPage)} disabled={locked}>Add first section</Button>}</div>}
        {trial&&<TemplatePreviewBar name={trial.name} cancel={()=>setTrial(null)} insert={()=>{setPast([...past.slice(-99),content]);setFuture([]);setContent(trial.doc);setSelected(trial.id);setTrial(null);}}/>}
      </section>
    </StudioWork>
    {!preview && <div className={studio.panes} role="group" aria-label="Editor panels">
      {sharedPart && <button type="button" aria-pressed={pane === 'settings'} onClick={() => openTab('settings')} title={sharedPart === 'header' ? 'Header and menus' : 'Footer and menus'}>Menus</button>}
      <button type="button" aria-pressed={pane === 'layers'} onClick={() => openTab('layers')}>Layers</button>
      <button type="button" aria-pressed={pane === 'canvas'} onClick={() => { setPanel(null); setPane('canvas'); }}>Canvas</button>
      {kind === 'page' && <button type="button" aria-haspopup="dialog" onClick={() => setPanel('seo')}>SEO</button>}
    </div>}
    {sharedPart && !preview && !trial && siteControls && <SitePartDialog key={siteControls.target} part={sharedPart}
      content={content} defaultNotice={defaultNotice} selection={siteControls} change={change} close={() => setPanel(null)} />}
    {library&&<DesignLibrary key={libraryVisit} pageKey={sharedPart ? pageKey : undefined} mode={library} destination={destination} pageTemplates={sharedPart || entryKind === 'saved_section' ? undefined : isNewPage(content) ? 'first' : 'listed'} onTry={(sections,name)=>{setTrial({doc:startPage(content,sections) ?? withSections(sections),name,id:sections[0]?.id??''});setPane('canvas');}} catalogue={catalogue} initialName={scope && layer?layerName(layer):pageName||'Page template'} canSave={canSaveTemplate} onClose={()=>setPanel(current => current === library ? null : current)} onAdd={add} onInsert={sections=>{change(withSections(sections));setSelected(sections[0]?.id??'');setInsertedTable(sections[0]?.id);}} makeFile={()=>({format:'sniffspace-layout',version:1,name:pageName||'Page template',sections:fileSections()})}/>}
    {menu&&menuLayer&&<LayerActions point={menu} close={()=>setMenu(null)} actions={[
      {name:'Edit',run:()=>setPanel('settings')},{name:'Rename',run:()=>{setRename(layerName(menuLayer));setRenameBack(null);setPanel('rename');}},{name:'Duplicate',run:()=>duplicate(menuLayer)},
      {name:'Copy',run:()=>keepCopy(menuLayer)},{name:'Paste',run:()=>pasteAt(menuLayer.id)},
      {name:'Copy style',run:()=>{if(copyStyle(menuLayer))toast.success('Style copied',layerName(menuLayer));}},
      {name:'Paste style',run:()=>{const style=readStyle();if(style)change(editLayer(content,menuLayer.id,n=>({...n,style})));else toast.error('Nothing to paste','Copy a style first.');}},
      {name:'Add above',run:()=>openLibrary('blocks',false,{id:menuLayer.id,side:'before'})},
      ...(catalogue[menuLayer.type]?.holds ? [{name:'Add inside',run:()=>openLibrary('blocks',false,{id:menuLayer.id,side:'inside'})}] : []),
      {name:'Add below',run:()=>openLibrary('blocks',false,{id:menuLayer.id,side:'after'})},
      {name:'Move up', disabled: position <= 0, run: () => change(moveLayer(content, menuLayer.id, -1))},
      {name:'Move down', disabled: position < 0 || position >= (siblings?.length ?? 0) - 1, run: () => change(moveLayer(content, menuLayer.id, 1))},
      {name:'Save as template',run:()=>{setScope(menuLayer.id);showLibrary('save');}},
      {name:'Delete '+(menuLayer.type==='section'?'section':'block'),danger:true,run:()=>removeLayer(menuLayer.id)}
    ]}/>}
    {inspecting && layer && <Modal key={titleEdit?.request} open layerSettings title={blockName(layer.type, catalogue[layer.type]?.label) + ' settings'} detail={blockDetail(blockName(layer.type, catalogue[layer.type]?.label), layerName(layer))} backLabel={pane === 'canvas' ? 'Back to canvas' : 'Back to Layers'} onClose={() => { setPanel(null); setTitleEdit(null); }}
      nameTool={{ label: 'Rename ' + layerName(layer), disabled: locked, run: () => { setRename(layerName(layer)); setRenameBack('settings'); setPanel('rename'); } }}>
      {settings}
      {layerActions}
    </Modal>}
    {panel==='rename' && layer && <RenameLayer section={layer.type==='section'} value={rename} change={setRename} backLabel={renameBack ? 'Back to settings' : undefined} close={()=>setPanel(renameBack)} save={clean=>{change(editLayer(content,layer.id,n=>({...n,advanced:{...n.advanced,label:clean}})));setPanel(renameBack);}}/>}
    <ConfirmDialog open={confirmPublish} title={'Publish '+(pageName||'page')+'?'} message={<PublishAdvice message={entryKind === 'saved_section' ? 'This changes every page that shows it.' : entryKind ? 'New pages can start from this version. Pages made from it earlier stay as they are.' : publicationMessage(sharedPart ? undefined : content, 'Visitors will see this version when they open the page.')} warnings={advice} />} confirmLabel="Publish" busy={saving} onCancel={()=>setConfirmPublish(false)} onConfirm={()=>void publishCurrent()}/>
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="Your unsaved changes will be lost." confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => { copy.forget(); blocker.proceed?.(); }} />
  </Studio></PictureBase.Provider></MediaRights.Provider>;
}
