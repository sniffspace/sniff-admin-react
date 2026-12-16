import { parseLayout } from './layoutImport';
import type { AppPage } from '../app-pages/api';
import { InsertPosition, type Destination } from './InsertPosition';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpDown, Box, Columns2, FileDown, FileUp, Grid2X2, Heading, Image, Images, LayoutGrid,
  LayoutTemplate, Link2, List, Menu, Minus, PanelTop, Pilcrow, Quote, Search, SquareMousePointer,
  Star, Table2, Type, Video, type LucideIcon,
} from 'lucide-react';
import { EditorPopover as Modal } from './EditorPopover';
import { Button } from '@/components/ui';
import { http } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import {MediaGallery} from './MediaGallery';
import {TemplateThumbnail} from './TemplateThumbnail';
import { TemplatePreview, type Choice } from './TemplatePreview';
import { SavedSectionFields } from './SavedSectionFields';
import { copyPublishedSections } from './copyPublishedSections';
import { templateVersion } from './templateVersion';
import preview from './TemplatePreview.module.css';
import {BuilderPictureField} from './BuilderPictureField';
import {editLayer} from './layers';
import { recoverArticleSections } from './articleTemplate';
import { PAGE_TEMPLATES } from './pageTemplates';
import { builderApi, type Catalogue } from './api';
import { LIBRARY, libraryApi, libraryKey, type LibraryKind } from './library';
import { cloneLayers, downloadLayout, type LayoutFile } from '../app-pages/nativeDesign';
import type { Layer } from './layers';
import styles from './DesignTools.module.css';

const blockIcons: Record<string, LucideIcon> = {
  heading: Heading, text: Type, rich_text: Pilcrow, picture: Image, gallery: Images, button: SquareMousePointer,
  section: PanelTop, columns: Columns2, box: Box, grid: LayoutGrid, spacer: ArrowUpDown, divider: Minus,
  menu: Menu, list: List, link: Link2, video: Video, table: Table2, icon: Star, quote: Quote,
};
const priority=['heading','rich_text','text','picture','button','box','columns','grid','section'];
const blockOrder=(kind:string)=>{const index=priority.indexOf(kind);return index<0?priority.length:index;};
export type LibraryMode='blocks'|'templates'|'import'|'save'|'media';
type Props={/** Whole page layouts are offered only where a whole page is built, and first on a new one. */pageTemplates?:'first'|'listed';destination?:Destination;mode:LibraryMode;catalogue:Catalogue;initialName:string;canSave:boolean;onClose:()=>void;
  onTry?:(layers:Layer[],name:string)=>void;onAdd:(kind:string)=>void;onInsert:(layers:Layer[],file?:LayoutFile)=>void;makeFile:()=>LayoutFile;pageKey?:string;originalPage?:AppPage;onRestore?:(file:LayoutFile)=>void};

/** Returns the full set of nested template blocks for validation and preview. */
const flatten = (nodes: Layer[]): Layer[] => nodes.flatMap(node => [node, ...flatten(node.blocks ?? [])]);
/** Chooses a block, inserts a responsive template, or saves and imports a portable design. */
export function DesignLibrary({pageTemplates,destination,mode,catalogue,initialName,canSave,onClose,onAdd,onInsert,makeFile,pageKey,originalPage,onRestore,onTry}:Props) {
  const [tab,setTab]=useState(mode);const [search,setSearch]=useState('');const [name,setName]=useState(()=>{const value=initialName.replace(/\b(?:copies|copy|blocks?|sections?)\b/gi,'').replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9 '’-]/g,' ').replace(/\s+/g,' ').trim();return (value && value.toLowerCase()!=='new' && /^[A-Za-zÀ-ÖØ-öø-ÿ]/.test(value)?value:'Page layout').slice(0,50);});
  const [choice, setChoice] = useState<Choice | null>(null);
  const [sample,setSample]=useState<{name:string;sections:Layer[];choice?:string;variants?:{key:string;name:string;sections:Layer[]}[]}|null>(null);

  const [confirmReplace,setConfirmReplace] = useState(false);
  const [savedKey, setSavedKey] = useState<string | null>(null);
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
  const previewPublished = async () => {
    if (!savedKey || busy) return;
    setBusy(true);
    setError('');
    try {
      await previewCopy([{ id: 'selection', type: 'saved_section', v: 1, props: { key: savedKey } }], 'Saved section');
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
  const matchesByType = Object.entries(catalogue).filter(([, spec]) => matches(spec.label))
    .sort(([a], [b]) => blockOrder(a) - blockOrder(b));
  const matchingLayouts = layouts.filter(t => matches([t.name, t.description, ...(t.variants ?? []).map(v => v.name),
    t.key === 'image_text' ? 'zigzag left right' : ''].join(' ')));
  const visibleLayouts = matchingLayouts.filter(t => category === 'All' || t.category === category);
  return <Modal open backLabel="Back to canvas" title={sample?sample.name:tab==='save'?'Save template':tab==='blocks'?'Add block':'Design library'} onClose={onClose} size="lg" busy={busy}>
    {tab !== 'save' && tab !== 'media' && !confirmReplace && !(tab === 'templates' && pageTemplates === 'first') && <InsertPosition destination={destination} whole={tab !== 'blocks'} />}
    {savedKey !== null ? <div className={preview.copyPicker}>
      <button type="button" className={styles.back} disabled={busy} onClick={() => { setSavedKey(null); setError(''); }}>Back to blocks</button>
      <p>This page gets an editable copy. Later changes to the saved section will not change this copy.</p>
      <SavedSectionFields disabled={busy} value={savedKey} change={key => { setSavedKey(key); setError(''); }} />
      {error && <p role="alert">{error}</p>}
      <Button variant="primary" disabled={!savedKey || busy} loading={busy} onClick={() => void previewPublished()}>Preview copy on canvas</Button>
    </div> : sample ? <><button type="button" className={styles.back} onClick={()=>setSample(null)}>Back to templates</button>
      <div className={styles.sampleActions}><span>See this layout on your page before inserting it.</span><Button variant="primary" onClick={()=>tryTemplate(sample.sections,sample.name)}>Preview on canvas</Button></div>
      {sample.variants&&<fieldset className={styles.variantChoices}><legend>Layout</legend>{sample.variants.map(v=><label key={v.key}><input type="radio" name="story-layout" checked={sample.choice===v.key} onChange={()=>setSample({...sample,choice:v.key,sections:cloneLayers(v.sections)})}/>{v.name}</label>)}</fieldset>}
      {flatten(sample.sections).filter(n=>n.type==='columns'&&n.props?.image_position || n.type==='picture').map(layer=>
        layer.type==='picture'?<details className={styles.pictureDisclosure} key={layer.id}><summary>Change picture · {String(layer.props?.alt||'Picture')}</summary><BuilderPictureField key={layer.id} label={String(layer.props?.alt || 'Picture')} onRemove={()=>setSample({...sample,sections:editLayer({sections:sample.sections},layer.id,()=>null).sections})} value={String(layer.props?.src??'')} change={src=>setSample({...sample,sections:editLayer({sections:sample.sections},layer.id,n=>({...n,props:{...n.props,src}})).sections})}/></details>:
        <label className={styles.position} key={layer.id}>{String(layer.advanced?.label || 'Card')} · Image position<select value={String(layer.props?.image_position??'auto')} onChange={e=>setSample({...sample,sections:editLayer({sections:sample.sections},layer.id,n=>({...n,props:{...n.props,image_position:e.target.value}})).sections})}><option value="auto">Automatic (alternate)</option><option value="left">Left</option><option value="right">Right</option></select></label>)}
      </>:<>
    <div className={styles.tabs} role="group" aria-label="Design library tools">{(['blocks','templates','media','import','save'] as const).map(t=><button type="button" key={t} aria-pressed={tab===t} disabled={busy} onClick={()=>{if (t === tab) return; setTab(t);setSearch('');setLibraryPage(1);setChoice(null);setError('');setConfirmReplace(false);setSelectedFile(null);}}>{t==='save'?'Save template':t[0]!.toUpperCase()+t.slice(1)}</button>)}</div>
    {(tab==='blocks'||tab==='templates')&&<label className={styles.search}><Search size={16} aria-hidden="true"/><input type="search" maxLength={100} aria-label="Search designs" value={search} onChange={e=>{setSearch(e.target.value);setLibraryPage(1);setChoice(null);}} placeholder={tab==='blocks'?'Search blocks':'Search templates'}/></label>}
    {error&&<p role="alert">{error}</p>}
    {tab === 'blocks' && matchesByType.length === 0 && <p role="status">No blocks match. Try a different search.</p>}
    {tab === 'blocks' && <div className={styles.grid}>{matchesByType.map(([type, spec]) => {
      const Icon = blockIcons[type] ?? (spec.holds ? Columns2 : Grid2X2);
      return <button type="button" key={type} className={styles.tile} onClick={() => {
        if (copyFor && type === 'saved_section') { setSavedKey(''); setError(''); return; }
        onAdd(type);
        onClose();
      }}>
        <Icon size={20} aria-hidden="true" />{spec.label}
      </button>;
    })}</div>}
    {tab === 'templates' && <div className={preview.library} onMouseLeave={() => {
      if (!document.activeElement?.matches('[data-preview]')) setChoice(null);
    }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setChoice(null); }}>
      <TemplatePreview choice={choice} />
      <div className={preview.list}>
        <div className={styles.templateToolbar}>
          <h3>Ready-made templates</h3>
          <label>Category<select value={category} onChange={e => { setCategory(e.target.value); setChoice(null); }}>
            {['All', ...new Set(layouts.map(t => t.category).filter((c): c is string => Boolean(c)))]
              .map(c => <option key={c}>{c}</option>)}
          </select></label>
        </div>
        {builtins.isLoading && <p role="status">Loading templates…</p>}
        {builtins.error && <p role="alert">{builtins.error.message} <Button size="sm" onClick={() => void builtins.refetch()}>Try again</Button></p>}
        {builtins.isSuccess && !visibleLayouts.length && <div className={preview.empty}>
          <span role="status">{matchingLayouts.length ? 'Matching templates are in another category.' : 'No ready-made templates match this search.'}</span>
          {matchingLayouts.length ? <Button size="sm" onClick={() => setCategory('All')}>Search all categories</Button>
            : search && <Button size="sm" onClick={() => { setSearch(''); setLibraryPage(1); }}>Clear search</Button>}
        </div>}
        <div className={styles.grid}>
          {visibleLayouts.map(t => <button type="button" className={styles.tile} key={t.key} disabled={busy}
              data-preview={choice && 'sections' in choice && choice.key === t.key ? 'true' : 'false'}
              onKeyDown={dismissPreview} onMouseMove={() => setChoice(t)} onFocus={() => setChoice(t)}
              onClick={() => {
                setChoice(null);
                if (flatten(t.sections).some(n => n.type === 'picture')) {
                  setSample({ name: t.name, sections: cloneLayers(t.sections), variants: t.variants, choice: t.variants?.[0]?.key });
                } else tryTemplate(t.sections, t.name);
              }}>
              <TemplateThumbnail design={t.key} /><strong>{t.name}</strong>{t.description && <small>{t.description}</small>}
            </button>)}
        </div>
        <h3>Saved templates</h3>
        {library.error ? <p role="alert">{library.error.message}</p>
          : library.isLoading ? <p role="status">Loading saved templates…</p> : <>
            {!library.data?.rows.length && <p>No saved templates match.</p>}
            <div className={styles.grid}>{library.data?.rows.map(row => {
              const version = row.draft_version || row.live_version;
              const inspect = () => { if (version) setChoice(current => current && current.key === row.key && 'version' in current && current.version === version ? current : { key: row.key, name: row.name, version }); };
              return <button type="button" key={row.key} className={styles.tile}
                data-preview={choice && 'version' in choice && choice.key === row.key ? 'true' : 'false'}
                disabled={!version} aria-disabled={busy || !version} onKeyDown={dismissPreview} onMouseMove={inspect} onFocus={inspect}
                onClick={() => void openSaved(row.key, version, row.name)}>
                <LayoutTemplate aria-hidden="true" />{row.name}
              </button>;
            })}</div>
            {(library.data?.total_pages ?? 0) > 1 && <div className={styles.tools}>
              <Button disabled={libraryPage < 2} onClick={() => { setChoice(null); setLibraryPage(n => n - 1); }}>Previous</Button>
              <span>{libraryPage} / {library.data?.total_pages}</span>
              <Button disabled={libraryPage >= (library.data?.total_pages ?? 1)}
                onClick={() => { setChoice(null); setLibraryPage(n => n + 1); }}>Next</Button>
            </div>}
          </>}
      </div>
    </div>}
    {tab==='media'&&<MediaGallery/>}
    {tab === 'import' && !confirmReplace && <label className={matchingFile ? styles.uploadButton : styles.upload}>
      <FileUp size={matchingFile ? 16 : 24} aria-hidden="true" />
      {matchingFile ? <strong>Choose another file</strong> : <>
        <strong>Import a page, section or block</strong><span>Choose a Sniffspace layout JSON file.</span>
      </>}
      <input type="file" accept=".json,application/json" aria-label="Import layout file" disabled={busy}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          void importFile(file);
        }} />
    </label>}
    {tab === 'import' && matchingFile && <div className={styles.importSummary}>
      <div role="status">
        <strong>{matchingFile.name}</strong>
        <bdi>{selectedFile?.filename}</bdi>
      </div>
      {confirmReplace ? <>
        <p role="status">Replace the layout and text in this draft? You can undo the replacement before saving. The published page stays unchanged.</p>
        <div className={styles.tools}>
          <Button onClick={() => setConfirmReplace(false)}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={() => {onRestore?.(matchingFile);onClose();}}>Replace draft</Button>
        </div>
      </> : <div className={styles.tools}>
        {matchingFile.sections.length > 0 && <Button disabled={busy} onClick={() => tryTemplate(matchingFile.sections,matchingFile.name)}>Preview as new sections</Button>}
        <Button variant="secondary" disabled={busy} onClick={() => setConfirmReplace(true)}>Replace this draft with saved layout</Button>
      </div>}
    </div>}
    {tab==='save'&&<div className={styles.form}>
      <p>Saving <strong>{initialName}</strong> as a reusable layout.</p>
      {includesBlog &&
        <p role="status">Includes the live Blog article cards. Each copy loads the latest articles.</p>}
      {sources.length > 0 && <p role="status">Live content from Home includes {sources.join(', ')}. Each copy loads the latest data.</p>}
      {canSave&&<label>Keep as<select value={keepAs} onChange={e=>setKeepAs(e.target.value as LibraryKind)}><option value="template">Template: each page gets its own copy</option><option value="saved_section">Saved section: change it once for every page</option></select></label>}
      {keepAs==='saved_section'&&<p>{LIBRARY.saved_section.about}</p>}
      <label>Template name<input value={name} maxLength={50} onChange={e=>setName(e.target.value)}/></label><div className={styles.tools}>{canSave&&<Button variant="primary" loading={busy} onClick={()=>void save()}>Save to library</Button>}<Button variant="secondary" icon={<FileDown size={16}/>} onClick={()=>downloadLayout({...makeFile(),name:name.trim()||initialName})}>Download JSON</Button></div></div>}
  </>}</Modal>;
}
