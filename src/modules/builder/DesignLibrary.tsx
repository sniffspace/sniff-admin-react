import { BuilderLoading } from './BuilderLoading';
import { parseLayout } from './layoutImport';
import type { AppPage } from '../app-pages/api';
import type { Placement } from './layerInsertion';
import { useBlockDrag } from './useBlockDrag';
import { InsertPosition, type Destination } from './InsertPosition';
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bookmark, FileDown, FileUp, Images, LayoutTemplate, Plus, Search } from 'lucide-react';
import { EditorPopover } from './EditorPopover';
import { Modal } from '@/components/common/Modal';
import { groupBlocks } from './blockGroups';
import { Button } from '@/components/ui';
import { http } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import {MediaGallery} from './MediaGallery';
import {TemplateThumbnail} from './TemplateThumbnail';
import { TemplatePreview, type Choice } from './TemplatePreview';
import { SavedSectionFields } from './SavedSectionFields';
import { copyPublishedSections } from './copyPublishedSections';
import { templateVersion } from './templateVersion';
import {BuilderPictureField} from './BuilderPictureField';
import {editLayer} from './layers';
import { recoverArticleSections } from './articleTemplate';
import { PAGE_TEMPLATES } from './pageTemplates';
import { builderApi, type Catalogue } from './api';
import { LIBRARY, libraryApi, libraryKey, type LibraryKind } from './library';
import { cloneLayers, downloadLayout, type LayoutFile } from '../app-pages/nativeDesign';
import type { Layer } from './layers';
import { blockIcon } from './blockIcons';
import fields from './EditorFields.module.css';
import styles from './DesignLibrary.module.css';

export type LibraryMode='blocks'|'templates'|'import'|'save'|'media';
const LIBRARY_TABS = [
  ['blocks', 'Blocks', Plus], ['templates', 'Templates', LayoutTemplate], ['media', 'Media', Images], ['import', 'Import', FileUp], ['save', 'Save template', Bookmark],
] as const;
type Props={/** Whole page layouts are offered only where a whole page is built, and first on a new one. */pageTemplates?:'first'|'listed';destination?:Destination;mode:LibraryMode;catalogue:Catalogue;initialName:string;canSave:boolean;onClose:()=>void;
  onTry?:(layers:Layer[],name:string)=>void;onAdd:(kind:string, point?:Placement)=>void;onInsert:(layers:Layer[],file?:LayoutFile)=>void;makeFile:()=>LayoutFile;pageKey?:string;originalPage?:AppPage;onRestore?:(file:LayoutFile)=>void};

/** Returns the full set of nested template blocks for validation and preview. */
const flatten = (nodes: Layer[]): Layer[] => nodes.flatMap(node => [node, ...flatten(node.blocks ?? [])]);
/** Chooses a block, inserts a responsive template, or saves and imports a portable design. */
export function DesignLibrary({pageTemplates,destination,mode,catalogue,initialName,canSave,onClose,onAdd,onInsert,makeFile,pageKey,originalPage,onRestore,onTry}:Props) {
  const [tab,setTab]=useState(mode);const [search,setSearch]=useState('');const [name,setName]=useState(()=>{const value=initialName.replace(/\b(?:copies|copy|blocks?|sections?)\b/gi,'').replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9 '’-]/g,' ').replace(/\s+/g,' ').trim();return (value && value.toLowerCase()!=='new' && /^[A-Za-zÀ-ÖØ-öø-ÿ]/.test(value)?value:'Page layout').slice(0,50);});
  const [choice, setChoice] = useState<Choice | null>(null);
  const [sample,setSample]=useState<{name:string;sections:Layer[];choice?:string;variants?:{key:string;name:string;sections:Layer[]}[]}|null>(null);

  const [confirmReplace,setConfirmReplace] = useState(false);
  const [over, setOver] = useState(false);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [returnTile, setReturnTile] = useState<string>();
  const focusTarget = useRef<HTMLButtonElement>(null);
  const showingDetails = sample !== null || savedKey !== null;
  // The tile and Back button replace each other. Editing a detail must leave focus on the current field.
  useLayoutEffect(() => {
    focusTarget.current?.focus();
  }, [showingDetails]);
  const copyFor = originalPage?.key ?? (pageKey === 'site_header' || pageKey === 'site_footer' ? pageKey : undefined);
  const [selectedFile, setSelectedFile] = useState<{layout: LayoutFile; filename: string} | null>(null);
  const matchingFile = selectedFile?.layout;
  const [keepAs,setKeepAs]=useState<LibraryKind>('template');
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');const cache=useQueryClient();
  const feeds = useMemo(() => tab === 'save' ? flatten(makeFile().sections)
    .filter(layer => layer.type === 'news_list' || layer.type === 'home_feed') : [], [makeFile, tab]);
  const includesBlog = feeds.some(layer => layer.type === 'news_list');
  const sources = [...new Set(feeds.filter(layer => layer.type === 'home_feed').map(layer => String(layer.props?.source ?? '')))].filter(Boolean);
  const builtins=useQuery({queryKey:['builder-layout-templates'],queryFn:({signal})=>builderApi.layoutTemplates(signal),enabled:tab==='templates',staleTime:300000});
  const [libraryPage,setLibraryPage]=useState(1);const [category,setCategory]=useState(pageTemplates==='first'?PAGE_TEMPLATES:'All');
  const layouts=(builtins.data??[]).filter(item=>pageTemplates||item.category!==PAGE_TEMPLATES);
  const library=useQuery({queryKey:['editor-template-library',search,libraryPage],queryFn:({signal})=>http.get<{rows:{key:string;name:string;live_version:number;draft_version:number|null}[];total_pages:number}>('/builder/library/template',{params:{search,page:libraryPage,per_page:10,sort:'name',order:'asc'},signal}),enabled:tab==='templates'});
  const fail=(e:unknown)=>setError(e instanceof Error?e.message:'The template could not be opened.');
  const matches=(text:string)=>text.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  const insert=(sections:Layer[],file?:LayoutFile)=>{onInsert(cloneLayers(sections),file);onClose();};
  const tryTemplate = (sections: Layer[], label: string) => {
    const ready = catalogue.news_list?.versions.includes(1) ? recoverArticleSections(sections) : sections;
    if (onTry) { onTry(cloneLayers(ready), label); onClose(); }
    else insert(ready);
  };
  const previewCopy = async (sections: Layer[], title: string) => {
    if (copyFor && sections.some(node => node.type === 'saved_section')) {
      const copies = await copyPublishedSections(copyFor, sections, catalogue);
      tryTemplate(copies, title + ' (editable copy)');
    } else tryTemplate(sections, title);
  };
  const previewPublished = async (linked = false) => {
    if (!savedKey || busy) return;
    setBusy(true);
    setError('');
    try {
      const reference = [{ id: 'selection', type: 'saved_section', v: 1, props: { key: savedKey } }];
      if (linked && copyFor) {
        await copyPublishedSections(copyFor, reference, catalogue);
        tryTemplate(reference, 'Linked section');
      } else await previewCopy(reference, 'Saved section');
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  };
  const openSaved = async (key: string, version: number, title: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const value = await cache.fetchQuery(templateVersion(key, version));
      const sections = value.content?.sections;
      if (!Array.isArray(sections) || !sections.length) throw new Error('This template has no visible sections. Save a visible section and try again.');
      if (flatten(sections).some(node => !Object.hasOwn(catalogue, node.type) || !catalogue[node.type]?.versions.includes(node.v))) {
        throw new Error('This template includes an unsupported block. Refresh the editor and check the template before inserting it.');
      }
      await previewCopy(sections, title);
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  };
  const save=async()=>{if(busy)return;setBusy(true);setError('');try{
    if(!/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9 '’-]{1,49}$/.test(name.trim()))throw new Error('Use a name of 2 to 50 characters, starting with a letter. Spaces, apostrophes and hyphens are allowed.');
    const content={sections:makeFile().sections};
    if (!content.sections.length) throw new Error('Choose a visible section before saving a template.');
    if(keepAs==='saved_section'){
      await libraryApi.create(keepAs,name.trim(),content);
      await cache.invalidateQueries({queryKey:libraryKey});
      toast.success('Saved section added','Publish it in Pages, Saved sections, to choose it on a page.');onClose();return;
    }
    await http.post('/builder/library/template',{name:name.trim(),description:'',content},{quiet:true});
    await cache.invalidateQueries({queryKey:['editor-template-library']});toast.success('Template saved',name.trim());onClose();
  }catch(e){fail(e);}finally{setBusy(false);}};
  const importFile=async (file?: File) => {
    if (busy) return;
    setSelectedFile(null);
    setConfirmReplace(false);
    setError('');
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('Choose a template of up to 4 MB.');
      const data = parseLayout(await file.text(), catalogue, onRestore ? pageKey : undefined, originalPage);
      if (onRestore && pageKey && data.native?.key === pageKey) {
        if (data.native.design.blocks.some(node => node.type === 'saved_section')) {
          throw new Error('This backup contains linked sections. Add the published sections as editable copies before replacing this draft.');
        }
        const sections = copyFor ? await copyPublishedSections(copyFor, data.sections, catalogue) : data.sections;
        setSelectedFile({layout: { ...data, sections }, filename: file.name});
      } else await previewCopy(data.sections, data.name);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const dismissPreview = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && choice) { event.preventDefault(); setChoice(null); }
  };
  const matchesByType = Object.entries(catalogue).filter(([type, spec]) =>
    matches(spec.label) || (type === 'video' && matches('YouTube Vimeo MP4 WebM MOV')));
  const matchingLayouts = layouts.filter(t => matches([t.name, t.description, ...(t.variants ?? []).map(v => v.name),
    t.key === 'image_text' ? 'zigzag left right' : ''].join(' ')));
  const visibleLayouts = matchingLayouts.filter(t => category === 'All' || t.category === category);
  /** Moves to another part of the window, with nothing left over from the last one. */
  const openTab = (next: LibraryMode) => {
    if (next === tab) return;
    setTab(next);
    setSearch('');
    setLibraryPage(1);
    setChoice(null);
    setError('');
    setConfirmReplace(false);
    setSelectedFile(null);
  };
  // A new page starts with a whole layout, so there is nothing to place it beside.
  const placed = tab !== 'save' && tab !== 'media' && !confirmReplace && !(tab === 'templates' && pageTemplates === 'first');
  const position = placed && <InsertPosition destination={destination} whole={tab !== 'blocks' || savedKey !== null} />;
  const problem = error && <p role="alert">{error}</p>;
  // One small window for one small form: the other tools are offered only where a layout is being looked for.
  const savingOnly = mode === 'save' && tab === 'save';

  const linkedSection = savedKey !== null && <>
    <button ref={focusTarget} type="button" className={styles.back} disabled={busy} onClick={() => { setSavedKey(null); setError(''); }}>
      <ArrowLeft size={16} aria-hidden="true" />Back to blocks
    </button>
    {position}
    <p>Link to get future published changes here, or make an independent copy to edit on this page.</p>
    <SavedSectionFields disabled={busy} value={savedKey} change={key => { setSavedKey(key); setError(''); }} />
    {problem}
    <div className={styles.actions}>
      <Button variant="primary" disabled={!savedKey || busy} onClick={() => void previewPublished(true)}>Preview linked section</Button>
      <Button disabled={!savedKey || busy} onClick={() => void previewPublished()}>Preview copy on canvas</Button>
    </div>
    {busy && <BuilderLoading label="Loading published section…" />}
  </>;

  /**
   * Uses an explicit drop target in preference to the last selected insertion point.
   *
   * @param type - Chosen catalogue entry.
   * @param point - Optional destination on the canvas.
   * @returns Nothing.
   */
  const insertBlock = (type: string, point?: Placement) => {
    if (busy) return;
    if (copyFor && type === 'saved_section') {
      if (point) destination?.choose(point);
      setReturnTile(type);
      setSavedKey('');
      setError('');
      return;
    }
    if (point) onAdd(type, point);
    else onAdd(type);
    onClose();
  };
  const drag = useBlockDrag(destination, catalogue, insertBlock, setError);
  const blocks = <>
    <label className={styles.search}>
      <Search size={17} aria-hidden="true" />
      <input type="search" maxLength={100} aria-label="Search designs" placeholder="Search blocks" value={search} onChange={e => setSearch(e.target.value)} />
    </label>
    {position}
    {problem}
    {destination && <p className={styles.hint}>Drag a block onto the page or choose a position and select a block.</p>}
    {matchesByType.length === 0 && <p role="status">No blocks match. Try a different search.</p>}
    {groupBlocks(matchesByType).map(group => <section key={group.name} className={styles.group} aria-label={group.name}>
      <h3>{group.name}</h3>
      <div className={styles.blocks}>{group.blocks.map(([type, spec]) => {
        const Icon = blockIcon(type);
        return <button type="button" key={type} ref={returnTile === type ? focusTarget : undefined} className={styles.block}
          disabled={busy} draggable={Boolean(destination) && !busy}
          onDragStart={event => drag.start(event, type)} onDragEnd={drag.end} onClick={() => insertBlock(type)}>
          <Icon size={22} strokeWidth={1.75} aria-hidden="true" /><span>{spec.label}</span>
        </button>;
      })}</div>
    </section>)}
  </>;

  const chosenSample = sample && <>
    <button ref={focusTarget} type="button" className={styles.back} onClick={() => setSample(null)}><ArrowLeft size={16} aria-hidden="true" />Back to templates</button>
    <div className={styles.callout}>
      <span>See this layout on your page before inserting it.</span>
      <Button variant="primary" onClick={() => tryTemplate(sample.sections, sample.name)}>Preview on canvas</Button>
    </div>
    {position}
    {sample.variants && <fieldset className={styles.choices}>
      <legend>Layout</legend>
      {sample.variants.map(v => <label key={v.key}>
        <input type="radio" name="story-layout" checked={sample.choice === v.key}
          onChange={() => setSample({ ...sample, choice: v.key, sections: cloneLayers(v.sections) })} />{v.name}
      </label>)}
    </fieldset>}
    {flatten(sample.sections).filter(n => n.type === 'columns' && n.props?.image_position || n.type === 'picture').map(layer => {
      const edit = (change: (node: Layer) => Layer | null) =>
        setSample({ ...sample, sections: editLayer({ sections: sample.sections }, layer.id, change).sections });
      if (layer.type === 'picture') {
        const named = String(layer.props?.alt || 'Picture');
        return <details className={styles.picture} key={layer.id}>
          <summary>Change picture · {named}</summary>
          <BuilderPictureField label={named} value={String(layer.props?.src ?? '')} onRemove={() => edit(() => null)}
            change={src => edit(n => ({ ...n, props: { ...n.props, src } }))} />
        </details>;
      }
      return <label className={fields.field} key={layer.id}>{String(layer.advanced?.label || 'Card')} · Image position
        <select value={String(layer.props?.image_position ?? 'auto')}
          onChange={e => edit(n => ({ ...n, props: { ...n.props, image_position: e.target.value } }))}>
          <option value="auto">Automatic (alternate)</option><option value="left">Left</option><option value="right">Right</option>
        </select>
      </label>;
    })}
  </>;

  const templates = <>
    <div className={styles.filters}>
      <label className={styles.search}>
        <Search size={17} aria-hidden="true" />
        <input type="search" maxLength={100} aria-label="Search designs" placeholder="Search templates" value={search}
          onChange={e => { setSearch(e.target.value); setLibraryPage(1); setChoice(null); }} />
      </label>
      <label className={fields.field}>Category<select value={category} onChange={e => { setCategory(e.target.value); setChoice(null); }}>
        {['All', ...new Set(layouts.map(t => t.category).filter((c): c is string => Boolean(c)))].map(c => <option key={c}>{c}</option>)}
      </select></label>
      {position}
    </div>
    {problem}
    <div className={styles.layouts} onMouseLeave={() => {
      if (!document.activeElement?.matches('[data-preview]')) setChoice(null);
    }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setChoice(null); }}>
      <TemplatePreview choice={choice} />
      <div className={styles.lists}>
        <section aria-label="Ready-made templates">
          <h3>Ready-made templates</h3>
          {builtins.isLoading && <BuilderLoading label="Loading templates…" collection />}
          {builtins.error && <div className={styles.empty}><span role="alert">{builtins.error.message}</span><Button size="sm" onClick={() => void builtins.refetch()}>Try again</Button></div>}
          {builtins.isSuccess && !visibleLayouts.length && <div className={styles.empty}>
            <span role="status">{matchingLayouts.length ? 'Matching templates are in another category.' : 'No ready-made templates match this search.'}</span>
            {matchingLayouts.length ? <Button size="sm" onClick={() => setCategory('All')}>Search all categories</Button>
              : search && <Button size="sm" onClick={() => { setSearch(''); setLibraryPage(1); }}>Clear search</Button>}
          </div>}
          <div className={styles.tiles}>
            {visibleLayouts.map(t => <button type="button" className={styles.tile} key={t.key} disabled={busy}
              ref={returnTile === t.key ? focusTarget : undefined}
              data-preview={choice && 'sections' in choice && choice.key === t.key ? 'true' : 'false'}
              onKeyDown={dismissPreview} onMouseMove={() => setChoice(t)} onFocus={() => setChoice(t)}
              onClick={() => {
                setChoice(null);
                if (flatten(t.sections).some(n => n.type === 'picture')) {
                  setReturnTile(t.key);
                  setSample({ name: t.name, sections: cloneLayers(t.sections), variants: t.variants, choice: t.variants?.[0]?.key });
                } else tryTemplate(t.sections, t.name);
              }}>
              <TemplateThumbnail design={t.key} /><strong>{t.name}</strong>{t.description && <small>{t.description}</small>}
            </button>)}
          </div>
        </section>
        <section aria-label="Saved templates">
          <h3>Saved templates</h3>
          {library.error ? <p role="alert">{library.error.message}</p>
            : library.isLoading ? <BuilderLoading label="Loading saved templates…" collection /> : <>
              {!library.data?.rows.length && <p>{search ? 'No saved templates match.' : 'Templates you save appear here, ready for any page.'}</p>}
              {Boolean(library.data?.rows.length) && <div className={styles.tiles}>{library.data?.rows.map(row => {
                const version = row.draft_version || row.live_version;
                const inspect = () => { if (version) setChoice(current => current && current.key === row.key && 'version' in current && current.version === version ? current : { key: row.key, name: row.name, version }); };
                return <button type="button" key={row.key} className={styles.tile}
                  data-preview={choice && 'version' in choice && choice.key === row.key ? 'true' : 'false'}
                  disabled={!version} aria-disabled={busy || !version} onKeyDown={dismissPreview} onMouseMove={inspect} onFocus={inspect}
                  onClick={() => void openSaved(row.key, version, row.name)}>
                  <TemplateThumbnail design="saved" /><strong>{row.name}</strong>
                </button>;
              })}</div>}
              {(library.data?.total_pages ?? 0) > 1 && <div className={styles.pager}>
                <Button size="sm" disabled={libraryPage < 2} onClick={() => { setChoice(null); setLibraryPage(n => n - 1); }}>Previous</Button>
                <span>Page {libraryPage} of {library.data?.total_pages}</span>
                <Button size="sm" disabled={libraryPage >= (library.data?.total_pages ?? 1)}
                  onClick={() => { setChoice(null); setLibraryPage(n => n + 1); }}>Next</Button>
              </div>}
            </>}
        </section>
      </div>
    </div>
  </>;

  const importing = <>
    {position}
    {problem}
    {!confirmReplace && <label className={styles.drop} data-chosen={Boolean(matchingFile)} data-over={over}
      onDragOver={event => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={event => { event.preventDefault(); setOver(false); void importFile(event.dataTransfer.files[0]); }}>
      {matchingFile ? <span><strong>{matchingFile.name}</strong><bdi>{selectedFile?.filename}</bdi></span> : <>
        <FileUp size={26} strokeWidth={1.75} aria-hidden="true" />
        <strong>Import a page, section or block</strong><span>Drop a SniffSpace layout file here, or choose one. JSON, up to 4 MB.</span>
      </>}
      <span className={styles.dropButton}>{busy ? 'Opening…' : matchingFile ? 'Choose another file' : 'Choose file'}</span>
      <input type="file" accept=".json,application/json" aria-label="Import layout file" disabled={busy}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          void importFile(file);
        }} />
    </label>}
    {matchingFile && (confirmReplace ? <>
      <p role="status">Replace the layout and text in this draft? You can undo the replacement before saving. The published page stays unchanged.</p>
      <div className={styles.actions}>
        <Button onClick={() => setConfirmReplace(false)}>Cancel</Button>
        <Button variant="primary" disabled={busy} onClick={() => { onRestore?.(matchingFile); onClose(); }}>Replace draft</Button>
      </div>
    </> : <div className={styles.actions}>
      {matchingFile.sections.length > 0 && <Button disabled={busy} onClick={() => tryTemplate(matchingFile.sections, matchingFile.name)}>Preview as new sections</Button>}
      <Button variant="secondary" disabled={busy} onClick={() => setConfirmReplace(true)}>Replace this draft with saved layout</Button>
    </div>)}
  </>;

  const saving = <div className={styles.form}>
    <p>Saving <strong>{initialName}</strong> as a reusable layout.</p>
    {includesBlog && <p role="status">Includes the live Blog article cards. Each copy loads the latest articles.</p>}
    {sources.length > 0 && <p role="status">Live content from Home includes {sources.join(', ')}. Each copy loads the latest data.</p>}
    <label className={fields.field}>Template name<input value={name} maxLength={50} onChange={e => setName(e.target.value)} /></label>
    {canSave && <fieldset className={styles.keep}>
      <legend>Keep as</legend>
      {([['template', 'Template', 'Each page gets its own copy.'], ['saved_section', 'Saved section', 'Change it once for every page.']] as const).map(([kind, label, about]) =>
        <label key={kind}>
          <input type="radio" name="keep-as" value={kind} checked={keepAs === kind} onChange={() => setKeepAs(kind)} />
          <strong>{label}</strong><small>{about}</small>
        </label>)}
    </fieldset>}
    {keepAs === 'saved_section' && <p>{LIBRARY.saved_section.about}</p>}
    {problem}
    <div className={styles.actions}>
      {canSave && <Button variant="primary" loading={busy} onClick={() => void save()}>Save to library</Button>}
      <Button variant="secondary" icon={<FileDown size={16} />} onClick={() => downloadLayout({ ...makeFile(), name: name.trim() || initialName })}>Download JSON</Button>
    </div>
  </div>;

  // Single blocks are added beside the page. Whole layouts need room to be compared, so they get a window.
  if (savedKey !== null || (tab === 'blocks' && !sample)) {
    return <EditorPopover open backLabel="Back to canvas" title="Add block" onClose={onClose} busy={busy}>
      <div className={`${styles.library} ${fields.fields}`}>{linkedSection || blocks}</div>
    </EditorPopover>;
  }
  return <Modal open size={savingOnly ? 'md' : 'xl'} title={sample ? sample.name : tab === 'save' ? 'Save template' : 'Design library'} onClose={onClose} busy={busy}>
    <div className={`${styles.library} ${fields.fields}`} data-window={savingOnly ? undefined : ''}>
      {chosenSample || <>
        {!savingOnly && <div className={styles.tabs} role="group" aria-label="Design library tools">
          {LIBRARY_TABS.map(([key, label, Icon]) =>
            <button type="button" key={key} aria-pressed={tab === key} disabled={busy} onClick={() => openTab(key)}><Icon size={16} aria-hidden="true" />{label}</button>)}
        </div>}
        {tab === 'templates' ? templates : tab === 'import' ? importing : tab === 'media' ? <MediaGallery /> : saving}
      </>}
    </div>
  </Modal>;
}
