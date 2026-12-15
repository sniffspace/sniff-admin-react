import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Eye, FolderOpen, Layers, Plus, Search, Grid2X2, Monitor, Save, Send, Smartphone } from 'lucide-react';
import { Undo2, Redo2 } from 'lucide-react';
import { usePageHistory } from './usePageHistory';
import { useEditorShortcuts } from '../builder/useEditorShortcuts';
import { useDraftCopy } from '../builder/draftCopy';
import { useOnline } from '../builder/useOnline';
import { useOtherEditor } from '../builder/useOtherEditor';
import { EditorNotices } from '../builder/EditorNotices';
import { CanvasBar } from '../builder/CanvasBar';
import { Badge, Button, LinkButton, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { Timestamp } from '@/components/common/Timestamp';
import { APP_PAGE_STATUS, appPageKeys, appPagesApi } from './api';
import type { AppPage, AppPageField } from './api';
import type { EditorActions } from './EntryEditor';
import { replaceTarget, type LiveTarget } from './liveTargets';
import { CanvasSelectionContext } from './selection-focus';
import { LiveScreenCanvas } from './LiveScreenCanvas';
import { PageCanvas } from './PageCanvas';
import { PropertiesPanel } from './SectionEditor';
import type {LibraryMode} from '../builder/DesignLibrary';
import {endOfPage, insertLayers, type Placement} from '../builder/layerInsertion';
import {makeStructure} from '../builder/sectionStructures';
import { HomeFaqPopup } from './HomeFaqPopup';
import { HomeCardPopup } from './HomeCardPopup';
import { PageSeoPanel } from '../builder/PageSeoPanel';
import { FieldPanel } from './SectionEditor';
import {SectionLayoutPicker} from '../builder/SectionLayoutPicker';
import { editLayer } from '../builder/layers';
import { writeTableCell } from '../builder/tableCells';
import { DESIGN_PATH, designOf, makeLayer, downloadLayout, exportDesign, type Design, type HomeCardSelection } from './nativeDesign';
import {TemplatePreviewBar} from '../builder/TemplatePreviewBar';
import {UploadProgress} from '../builder/UploadProgress';
import { NativeDesigner,type CanvasAction } from './NativeDesigner';
import { EditorPopover as Modal } from '../builder/EditorPopover';
import { LayersPanel } from './SectionNav';
import { currentOf, editsOf, fieldPictureUrl, isChanged, pictureSrc, problemsOf, problemsUnder, selectionOfPath, startOf } from './pageParts';
import type { Device, Problems, Selection, Value, Values } from './pageParts';
import shared from './AppPages.module.css';
import styles from './PageBuilder.module.css';

/* Pages builder (owner, 8 Dec 2026: all of a page's content can be changed, the way a page builder
   works). Three panels under one bar: Layers (the page as a tree), the canvas (the page drawn as the
   app lays it out - choose a part there) and Properties (the form for the part chosen). Everything is
   kept as one draft: Save draft stays here, Preview shows the page with it, Publish puts it in the app. */

const IMAGE_NAME = /\.(?:jpe?g|png|webp)$/i;
const IMAGE_MAX = 5 * 1024 * 1024;
const PAGE: Selection = { kind: 'page' };

/** The server's problems from a refused save, by the path it names each with, or null. */
function serverProblems(failure: unknown): { errors: Problems; first: string } | null {
  if (!(failure instanceof ApiError) || failure.status !== 400) return null;
  const data = (failure.body as { data?: { field?: unknown; errors?: unknown } } | undefined)?.data;
  if (!data || !data.errors || typeof data.errors !== 'object') return null;
  const errors = Object.fromEntries(Object.entries(data.errors as Record<string, unknown>).filter(([, message]) => typeof message === 'string')) as Problems;
  const keys = Object.keys(errors);
  if (!keys.length) return null;
  return { errors, first: typeof data.field === 'string' && errors[data.field] ? data.field : (keys[0] as string) };
}

/** Pages: the builder for one page. */
export default function AppPageEditPage() {
  const { key = '' } = useParams();
  const valid = /^[a-z0-9_]{1,64}$/.test(key);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { can } = useAuth();
  const canEdit = can('pages.edit');
  // Read once for the editing session: a background refetch must never replace words being typed.
  const record = useQuery({ queryKey: appPageKeys.one(key), queryFn: ({ signal }) => appPagesApi.one(key, signal), enabled: valid && canEdit, refetchOnMount: 'always', refetchOnReconnect: false, refetchOnWindowFocus: false, staleTime: Infinity });
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const { values, update, reset, replace, travel, canUndo, canRedo } = usePageHistory();
  const [session, setSession] = useState<AppPage>();
  const [saved, setSaved] = useState<{ token: string; count: number; review: boolean }>();
  const [conflict, setConflict] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [baseline, setBaseline] = useState<Values>({});
  const [note, setNote] = useState('');
  const [baseNote, setBaseNote] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadProgress,setUploadProgress]=useState<number|null|undefined>(undefined);
  const [uploaded, setUploaded] = useState<Record<string, string>>({});
  const [canvasSelected, setCanvasSelected] = useState(false);
  const [selection, setSelection] = useState<Selection>(PAGE);
  const [device, setDevice] = useState<Device>(() => window.innerWidth <= 760 ? 'phone' : 'computer');
  const [layersOpen, setLayersOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [requestedLibrary,setRequestedLibrary]=useState<{mode:LibraryMode|null;serial:number;append?:boolean;target?:string}|null>(null);
  const [leftTab,setLeftTab]=useState<'layers'|'settings'>('layers');
  const [popup,setPopup]=useState(false);
  const [seoOpen, setSeoOpen] = useState(false);
  const [faqId,setFaqId]=useState<number|null>(null);
  const [homeCard, setHomeCard] = useState<HomeCardSelection>();
  const [trial,setTrial]=useState<{design:Design;name:string;id:string}|null>(null);
  const [canvasAction,setCanvasAction]=useState<CanvasAction>();
  const [choosing,setChoosing]=useState(false);
  const [structurePosition, setStructurePosition] = useState<Placement>(endOfPage);
  const [insertedTable, setInsertedTable] = useState<string>();
  const [canvasBlock,setCanvasBlock]=useState('');
  const [approval, setApproval] = useState<{ key: string; token: string; count: number }>();
  const flight = useRef(false);
  const writing = useRef(false);
  const leaving = useRef(false);

  // Pin the revision on entry. A list refresh must not rebase unsaved work on someone else's draft.
  const page = session?.key === key ? session : record.isFetchedAfterMount && record.isSuccess ? record.data : undefined;
  const pageRef = useRef<AppPage | undefined>(page);
  const latest = useRef(values);
  useEffect(() => { latest.current = values; }, [values]);
  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  // The builder starts from the page once per page and draft; never again behind the admin's back.
  const marker = page ? `${page.key}@${page.draft_token}` : null;
  if (page && marker !== loadedFor) {
    const start = startOf(page);
    const samePage = loadedFor?.startsWith(`${page.key}@`) ?? false;
    let chosen: Selection = samePage ? selection : PAGE;
    // After a save the entries are numbered by place again: the entry chosen is found by its place.
    if (chosen.kind === 'entry') {
      const { path, id, section } = chosen;
      const before = values[path];
      const place = Array.isArray(before) ? before.findIndex((entry) => typeof entry !== 'string' && entry._id === id) : -1;
      const after = start[path];
      const entry = Array.isArray(after) ? after[place] : undefined;
      chosen = entry && typeof entry !== 'string' ? { ...chosen, id: entry._id } : { kind: 'section', section };
    }
    setSession(page);
    setLoadedFor(marker);
    setSaved(undefined);
    setConflict(false);
    setFormError('');
    reset(start);
    setBaseline(start);
    setNote(page.draft?.note ?? '');
    setBaseNote(page.draft?.note ?? '');
    setProblems({});
    setSelection(chosen);
    if (!samePage) setUploaded({});
  }

  useEffect(() => {
    document.title = `${page?.name ? `Edit ${page.name}` : 'Edit a page'} · Pages · SniffSpace Admin`;
  }, [page?.name]);

  const compare = useMemo(() => (page ? currentOf(page) : undefined), [page]);
  const dirty = useMemo(() => note !== baseNote || Object.keys(values).some((path) => isChanged(values[path], baseline[path])), [note, baseNote, values, baseline]);
  const copy = useDraftCopy({ id: 'native:' + key, value: { values, note }, marker: page?.draft_token ?? '', dirty, ready: Boolean(page) && loadedFor === marker });
  const online = useOnline();
  const other = useOtherEditor('page', key, valid && canEdit && can('builder.view') && can('builder.edit'));
  /** Puts recovered work back as one undoable step, leaving out parts this page no longer has. */
  const restoreCopy = () => {
    if (!copy.found) return;
    const { values: mine, note: myNote } = copy.found.value;
    replace(Object.fromEntries(Object.entries(mine ?? {}).filter(([path, value]) =>
      Object.hasOwn(values, path) && typeof value === typeof values[path] && Array.isArray(value) === Array.isArray(values[path]))));
    if (typeof myNote === 'string') setNote(myNote);
    setSelection(PAGE);
    copy.taken();
  };
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);

  const change = useCallback((path: string, value: Value) => {
    if (writing.current) return;
    update(path, value);
    setProblems((old) => {
      const under = problemsUnder(old, path);
      if (!under.length) return old;
      const rest = { ...old };
      for (const name of under) delete rest[name];
      // What is still wrong in this part stays marked while it is being fixed.
      return pageRef.current ? { ...rest, ...problemsOf(pageRef.current, { [path]: value }) } : rest;
    });
    setFormError('');
  }, [update]);
  const changeNote = useCallback((next: string) => {
    setNote(next);
    setProblems((old) => {
      if (!old.note) return old;
      const rest = { ...old };
      delete rest.note;
      return rest;
    });
  }, []);
  const stage = useRef<HTMLDivElement>(null);
  /**
   * Keeps the keyboard's place when the panel holding it is hidden (the phone sheet, the Layers slide-over,
   * a form swapped for another): the part chosen on the page takes the focus, not the page body.
   *
   * @param {Element | null} from - What had the focus when the panel was hidden.
   * @returns {void}
   */
  const keepFocus = useCallback((from: Element | null) => {
    // After the redraw: the chosen part is only marked once the new choice is drawn, and a form that put
    // the cursor in its first box has already done so, which this leaves alone.
    requestAnimationFrame(() => {
      const now = document.activeElement;
      const hidden = !!from && (!from.isConnected || from.getClientRects().length === 0);
      if (!now || now === document.body || (now === from && hidden)) {
        stage.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
      }
    });
  }, []);
  const select = useCallback(
    (next: Selection, fromCanvas = false, keepLayers = false) => {
      setCanvasSelected(fromCanvas);
      setLeftTab('settings');
      if (!fromCanvas) keepFocus(document.activeElement);
      setSelection(next);
      setSheetOpen(true);
      if (!keepLayers) setLayersOpen(false);
    },
    [keepFocus],
  );
  const closeSheet = useCallback(() => {
    setPopup(false);setLeftTab('layers');
    keepFocus(document.activeElement);
    setSheetOpen(false);
  }, [keepFocus]);
  const toggleSection = useCallback((path: string, shown: boolean) => change(path, shown), [change]);

  const upload = useCallback(
    async (uploadPath: string, problemPath: string, file: File, apply: (name: string) => void) => {
      if (flight.current) return;
      const problem = !file.size ? 'Choose a picture that is not empty.' : !IMAGE_NAME.test(file.name) ? 'Only JPG, PNG or WEBP pictures are allowed.' : file.size > IMAGE_MAX ? 'The picture is too large. The limit is 5 MB.' : '';
      if (problem) {
        setProblems((old) => ({ ...old, [problemPath]: problem }));
        toast.error('Upload failed', problem);
        return;
      }
      flight.current = true;
      setBusy(true);setUploadProgress(0);
      try {
        const result = await appPagesApi.picture(key, uploadPath, file,setUploadProgress);
        if (result.url) setUploaded((old) => ({ ...old, [result.value]: result.url as string }));
        apply(result.value);
        toast.success('Picture uploaded', 'It is part of the draft once you save it.');
      } catch (failure) {
        setProblems((old) => ({ ...old, [problemPath]: `The picture was not uploaded: ${messageOf(failure)}` }));
        toast.error('Upload failed', messageOf(failure));
      } finally {
        flight.current = false;
        setBusy(false);setUploadProgress(undefined);
      }
    },
    [key],
  );
  const base = page?.picture_base ?? null;
  const pictureUrl = useCallback(
    (name: unknown, field?: AppPageField) => (field ? fieldPictureUrl(field, name, base, uploaded) : ((typeof name === 'string' ? uploaded[name] : undefined) ?? pictureSrc(base, name))),
    [base, uploaded],
  );
  const actions = useMemo<EditorActions>(
    () => ({ busy, uploadProgress, uploadsReady: page?.uploads_ready ?? false, pictureSizes: page?.picture_sizes, pictureUrl, onPicture: (uploadPath, problemPath, file, apply) => void upload(uploadPath, problemPath, file, apply) }),
    [busy, uploadProgress, page?.uploads_ready, page?.picture_sizes, pictureUrl, upload],
  );

  const reload = async () => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    try {
      const fresh = await record.refetch();
      if (!fresh.isSuccess || !fresh.data) {
        setFormError('The page could not be reloaded. Your changes are still here.');
        return;
      }
      if (saved?.review && fresh.data.draft_token === page?.draft_token && fresh.data.draft_token !== saved.token) {
        setFormError('The updated draft is still loading. Try again shortly. Your edits are still here.');
        return;
      }
      setSession(fresh.data);
      setLoadedFor(null);
    } finally {
      setBusy(false);
      flight.current = false;
      setConfirmReload(false);
    }
  };

  /** Shows the problems and opens the first one, so it can be fixed where it is. */
  const showProblems = (current: AppPage, found: Problems, first: string | undefined) => {
    setProblems(found);
    const where = first ? selectionOfPath(current, values, first) : null;
    if (where) {
      if (current.builder_layout || current.wording_only) openPanel(where);
      else select(where);
    }
    const count = Object.keys(found).length;
    setFormError(`${count === 1 ? '1 part needs' : `${count} parts need`} fixing before the draft can be saved. ${count === 1 ? 'It is' : 'They are'} marked in red.`);
  };

  /**
   * Saves what is in the builder as the draft and reads the page again.
   *
   * @returns The saved revision and change count, or false if pending or unsuccessful.
   */
  const saveDraft = async () => {
    if (flight.current || !page) return false;
    const found = problemsOf(page, values);
    if (/[<>]/.test(note)) found.note = "The note can't contain < or >.";
    const names = Object.keys(found);
    if (names.length) {
      showProblems(page, found, names[0]);
      return false;
    }
    flight.current = true;
    writing.current = true;
    setBusy(true);
    setFormError('');
    try {
      const result = await appPagesApi.saveDraft(page.key, { draft_token: saved?.token ?? page.draft_token, note: note.trim(), edits: editsOf(page, values) });
      const cleaned = Array.isArray(result.cleaned) ? result.cleaned.length : 0;
      if (cleaned)
        toast.warning(
          'Draft saved, with some formatting taken out',
          `Formatting the app can’t show (such as scripts, pictures or unsafe links) was taken out of ${cleaned} ${cleaned === 1 ? 'part' : 'parts'}. Please check ${cleaned === 1 ? 'it' : 'them'} before publishing.`,
        );
      else toast.success('Draft saved', 'The app keeps showing what it shows now until you publish.');
      const receipt = { token: result.draft_token, count: result.edit_count, review: cleaned > 0 };
      setSaved(receipt);
      setConflict(false);
      setBaseline(values);
      setBaseNote(note);
      await cache.invalidateQueries({ queryKey: appPageKeys.all, refetchType: 'none' });
      const refreshed = await record.refetch();
      if (refreshed.isSuccess && refreshed.data.draft_token === receipt.token) {
        setSession(refreshed.data);
      } else if (refreshed.isSuccess && refreshed.data.draft_token !== page.draft_token && refreshed.data.draft_token !== saved?.token) {
        setConflict(true);
        setFormError('The saved draft changed again. Review the latest version before publishing.');
        return false;
      }
      // Review sanitised wording before it can go live.
      if (cleaned) return false;
      return receipt;
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) setConflict(true);
      const named = serverProblems(failure);
      if (named) showProblems(page, named.errors, named.first);
      else setFormError(messageOf(failure));
      return false;
    } finally {
      flight.current = false;
      writing.current = false;
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const historyLocked = busy || Boolean(trial) || Boolean(approval) || confirmReload;
  const step = (direction: 'undo' | 'redo') => {
    if (historyLocked || !(direction === 'undo' ? canUndo : canRedo)) return;
    travel(direction);
    setProblems({});
    setFormError('');
    setSelection(PAGE);
    setCanvasSelected(false);
    setInsertedTable(undefined);
    setCanvasAction(undefined);
    setCanvasBlock('');
    setChoosing(false);
  };
  useEditorShortcuts({
    disabled: historyLocked || !page?.builder_layout || !page.table_ready || !canEdit,
    save: () => void saveDraft(), undo: () => step('undo'), redo: () => step('redo'),
  });
  const crumbs = [{ label: 'Marketing' }, { label: 'Pages', to: '/marketing/pages' }, { label: page?.name || (valid ? key : 'Not found'), to: valid ? `/marketing/pages/${key}` : undefined }, { label: 'Edit' }];
  if (!valid)
    return (
      <>
        <PageHead title="Edit a page" crumbs={crumbs} />
        <ErrorState error={new Error('That page is not one the Page manager looks after.')} />
      </>
    );
  if (!canEdit)
    return (
      <>
        <PageHead title="Edit a page" crumbs={crumbs} />
        <ErrorState error={new Error('You can see the pages, but changing them needs the “Change, publish and restore” permission.')} />
      </>
    );
  if (record.error && !page)
    return (
      <>
        <PageHead title="Edit a page" crumbs={crumbs} />
        <ErrorState error={record.error} onRetry={() => void record.refetch()} />
      </>
    );
  if (!page)
    return (
      <>
        <PageHead title="Edit a page" crumbs={crumbs} />
        <PawLoader layout="page" label="Opening the page…" />
      </>
    );

  const viewPath = `/marketing/pages/${page.key}`;
  if (page.table_ready === false)
    return (
      <>
        <PageHead title={page.name} crumbs={crumbs} />
        <p className={shared.notice} role="status">
          Changes can’t be saved yet: the Page manager’s table is not set up on this database. Ask a developer to run sniff-node/scripts/page-builder-tables-2026-12-09.sql.
        </p>
        <LinkButton to={viewPath} variant="secondary">
          Back to the page
        </LinkButton>
      </>
    );

  const preview = async () => {
    if (dirty && !(await saveDraft())) return;
    leaving.current = true;
    void navigate(viewPath, { state: { showDraftPreview: true } });
  };
  const askPublish = async () => {
    if (!dirty && (conflict || saved?.review)) {
      toast.info('Review the saved version first', 'Open the latest draft to check it before publishing.');
      return;
    }
    if (!dirty && !page.draft && !saved) {
      toast.info('Nothing to publish yet', 'Change something on the page first.');
      return;
    }
    // What is published is the draft: what is on the screen is saved as the draft first.
    const reviewed = dirty ? await saveDraft() : saved ?? { token: page.draft_token, count: page.changes.length };
    if (reviewed) setApproval({ key: page.key, ...reviewed });
  };
  const publish = async () => {
    if (flight.current || !approval || approval.key !== page.key) return;
    flight.current = true;
    setBusy(true);
    try {
      const result = await appPagesApi.publish(page.key, approval.token);
      toast.success(`Version ${result.version} published`, 'The app shows it the next time the page is opened.');
      leaving.current = true;
      await cache.invalidateQueries({ queryKey: appPageKeys.all });
      void navigate(viewPath, { replace: true });
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) setConflict(true);
      toast.error('Not published', messageOf(failure));
      setFormError(messageOf(failure));
    } finally {
      flight.current = false;
      setBusy(false);
      setApproval(undefined);
    }
  };
  /**
   * Keeps one editor open while preserving the page draft and selected layer.
   *
   * @param mode - The next library tool, or null to return to the current page.
   * @param options - The insertion target selected on the canvas.
   * @returns Nothing.
   */
  function switchPanel(mode: LibraryMode | null = null, options: { target?: string; append?: boolean } = {}) {
    setPopup(false);
    setSeoOpen(false);
    setHomeCard(undefined);
    setFaqId(null);
    setSheetOpen(false);
    setChoosing(false);
    setRequestedLibrary({ mode, serial: performance.now(), ...options });
  }
  const insertFromCanvas=(mode:string)=>{
    if(typeof mode!=='string'||trial)return;
    if(mode==='table'){
      const table=makeLayer('table');const section={...makeLayer('section'),blocks:[table]};
      const design=designOf(page,values[DESIGN_PATH]);change(DESIGN_PATH,JSON.stringify({...design,order:[...design.order,section.id],blocks:[...design.blocks,section]}));setInsertedTable(table.id);return;
    }
    if(mode==='section'){setStructurePosition(endOfPage);switchPanel();setLayersOpen(false);setChoosing(true);return;}
    if(mode.startsWith('block:')){switchPanel('blocks', { target: mode.slice(6) });return;}
    if (mode.startsWith('structure:')) {
      const section = makeStructure(mode.slice(10));
      if (!section || busy) return;
      const design = designOf(page, values[DESIGN_PATH]);
      change(DESIGN_PATH, JSON.stringify(insertLayers(design, [section], choosing ? structurePosition : endOfPage, true)));
      setInsertedTable(section.id);
      setChoosing(false);
      setLeftTab('layers');
      setSheetOpen(false);
      return;
    }
    if(mode==='blocks'||mode==='templates'||mode==='import')switchPanel(mode, { append: true });
  };
  const openPanel=(part:Selection)=>{if(trial)return;switchPanel();select(part,true,true);setLeftTab('layers');setSheetOpen(false);setPopup(true);};
  const activeDesign=page.builder_layout?designOf(page,values[DESIGN_PATH]):undefined;
  const previewValues = trial ? { ...values, [DESIGN_PATH]: JSON.stringify(trial.design) } : values;
  const contentPreview = <PageCanvas page={page} values={previewValues} device={device} compare={compare}
    problems={problems} selection={selection} pictureUrl={pictureUrl}
    onSelect={trial ? undefined : page.builder_layout || page.wording_only ? openPanel : select}
    onBlock={trial ? undefined : id => { switchPanel(); setCanvasBlock(id); }} />;
  const propertyEditor=<PropertiesPanel setFieldVisibility={(path,shown)=>{if(activeDesign){const hidden=(activeDesign.hiddenFields??[]).filter(id=>id!==path);change(DESIGN_PATH,JSON.stringify({...activeDesign,hiddenFields:shown?hidden:[...hidden,path]}));}}} design={activeDesign} openBlock={id=>{switchPanel();setCanvasBlock(id);}} updateStyle={(id,style)=>{if(activeDesign)change(DESIGN_PATH,JSON.stringify({...activeDesign,styles:{...activeDesign.styles,[id]:style}}));}} onBack={page.builder_layout && !popup?()=>{closeSheet();setLayersOpen(true);}:undefined} page={page} values={values} problems={problems} selection={selection} note={note} actions={actions} onNote={changeNote} onChange={change} onSelect={select} onClose={closeSheet}/>;
  const status = APP_PAGE_STATUS[saved ? 'draft' : page.status];
  const needsReload = conflict || saved?.review;
  const notice = formError || (conflict ? 'A newer draft is available. Keep a copy of your changes before opening it.'
    : saved?.review ? 'Formatting was removed. Open the saved draft and check it before publishing.' : '');
  const savedAt = page.draft?.updated_date;
  const state = dirty ? 'You have unsaved changes.' : saved ? 'Draft saved.' : page.draft
    ? <>Draft saved{savedAt && <> <Timestamp wall value={savedAt} /></>}.</>
    : 'No draft yet. The page is as the app shows it now.';

  return (
    <>
      <div className={styles.builder} data-studio={Boolean(page.builder_layout)}>
        <div className={styles.topBar}>
          <LinkButton to="/marketing/pages" variant="ghost" size="sm" className={styles.backLink} aria-label="Back to pages" icon={<ArrowLeft size={16} aria-hidden="true" />}>
            Back to pages
          </LinkButton>
          <div className={styles.topTitle}>
            <h1 className={styles.topName}>{page.name}</h1>
            <p className={styles.topState} role="status">
              {state}
            </p>
          </div>
          {page.builder_layout && <div role="group" aria-label="Page history" className={styles.history}>
            <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" aria-keyshortcuts="Control+z Meta+z" disabled={historyLocked || !canUndo} onClick={() => step('undo')}><Undo2 size={17} aria-hidden="true" /></button>
            <button type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y" disabled={historyLocked || !canRedo} onClick={() => step('redo')}><Redo2 size={17} aria-hidden="true" /></button>
          </div>}
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
          <div className={styles.topActions}>
            {page.builder_layout&&<><Button disabled={!!trial} size="sm" variant="secondary" icon={<Plus size={16} aria-hidden="true" />} onClick={()=>insertFromCanvas('section')}>Add section</Button><Button disabled={!!trial} size="sm" variant="secondary" icon={<Grid2X2 size={16} aria-hidden="true" />} aria-haspopup="dialog" onClick={() => switchPanel("blocks")}>Add block</Button><Button disabled={!!trial} size="sm" variant="ghost" icon={<FolderOpen size={16} aria-hidden="true" />} aria-haspopup="dialog" onClick={() => switchPanel("templates")}>Templates</Button></>}
            {page.wording_only ? null : <Button size="sm" className={styles.layersToggle} icon={<Layers size={16} aria-hidden="true" />} aria-expanded={layersOpen} onClick={() => {setLeftTab('layers');setLayersOpen((open) => !open);}}>
              Layers
            </Button>}
            <div className={styles.device} role="group" aria-label="Draw the page for">
              <button type="button" aria-label="Computer" title="Computer" aria-pressed={device === 'computer'} onClick={() => { setDevice('computer'); setLayersOpen(false); }}>
                <Monitor size={16} aria-hidden="true" /><span>Computer</span>
              </button>
              <button type="button" aria-label="Phone" title="Phone" aria-pressed={device === 'phone'} onClick={() => { setDevice('phone'); setLayersOpen(false); }}>
                <Smartphone size={16} aria-hidden="true" /><span>Phone</span>
              </button>
            </div>
            <Button variant="secondary" icon={<Eye size={16} aria-hidden="true" />} disabled={busy||Boolean(trial)} title="Saves the draft, then shows the page with it" onClick={() => void preview()}>
              Preview
            </Button>
            <Button variant="secondary" icon={<Save size={16} aria-hidden="true" />} loading={busy} disabled={Boolean(trial)} onClick={() => void saveDraft()}>
              Save draft
            </Button>
            <Button variant="primary" icon={<Send size={16} aria-hidden="true" />} disabled={busy||Boolean(trial)} onClick={() => void askPublish()}>
              Publish
            </Button>
          </div>
        </div>
        {uploadProgress!==undefined&&<UploadProgress value={uploadProgress}/>}
        <EditorNotices online={online} kept={copy.kept} other={other}
          found={copy.found && { at: copy.found.at, changed: copy.found.marker !== page.draft_token }} restore={restoreCopy} discard={copy.forget} />
        {notice ? (
          <p className={styles.formError} role="alert">
            {notice}
            {needsReload ? (
              <>
                {' '}
                {activeDesign && <button type="button" className={shared.smallButton} onClick={() => downloadLayout(exportDesign(page, values, activeDesign, page.name))}>Download my layout</button>}
                <button type="button" className={shared.smallButton} disabled={busy} onClick={() => dirty ? setConfirmReload(true) : void reload()}>
                  Open it again
                </button>
              </>
            ) : null}
          </p>
        ) : null}
        {page.draft && page.draft.stale_count > 0 ? (
          <p className={styles.formError} role="status">
            The page file changed after this draft was saved, so {page.draft.stale_count === 1 ? '1 change no longer fits' : `${page.draft.stale_count} changes no longer fit`}. Each such part starts from the file’s content and shows what the draft said.
          </p>
        ) : null}
        {page.builder_layout && <CanvasBar inline={Boolean(page.preview?.app_url)} edit={trial ? undefined : () => openPanel(selection)}
          label={selection.kind === 'page' ? 'Edit page details' : 'Edit selection'}><div className={styles.sideTabs} role="group" aria-label="Editing panel">
          <button type="button" className={styles.desktopLayers} aria-pressed={leftTab === 'layers'} onClick={() => { switchPanel(); setLeftTab('layers'); }}><Layers size={16} aria-hidden="true" />Layers</button>
          <button type="button" className={styles.mobilePanel} aria-pressed={layersOpen} onClick={() => { switchPanel(); setLeftTab('layers'); setLayersOpen(true); }}>Layers</button>
          <button type="button" className={styles.mobilePanel} aria-pressed={!layersOpen} onClick={() => { switchPanel(); setLayersOpen(false); }}>Canvas</button>
          <button type="button" aria-haspopup="dialog" onClick={() => { switchPanel(); setSeoOpen(true); }}><Search size={16} aria-hidden="true" />SEO</button>
          {page.key === 'home' && <button type="button" aria-haspopup="dialog" onClick={() => { switchPanel(); setFaqId(0); }}>FAQs</button>}
        </div></CanvasBar>}
        {faqId!==null && page.key==='home' && <HomeFaqPopup initialId={faqId||undefined} close={()=>setFaqId(null)} refresh={()=>{const frame=stage.current?.querySelector('iframe');if(frame?.contentWindow && page.preview?.app_url)frame.contentWindow.postMessage({type:'sniff:refresh-faqs'},new URL(page.preview.app_url).origin);}}/>}
        <PageSeoPanel key={page.key} open={seoOpen} close={() => setSeoOpen(false)} pageKey={page.key} canSave={canEdit} structuredData={(page.page_fields ?? []).some(f => f.path.startsWith('page/managed_content/text/seo_')) ? <details><summary>Structured data wording</summary><p>Save these wording changes with the page draft.</p>{(page.page_fields ?? []).filter(f => f.path.startsWith('page/managed_content/text/seo_')).map(f => <FieldPanel key={f.path} field={f} value={String(values[f.path] ?? '')} problem={problems[f.path]} locked={f.locked} actions={actions} onChange={change} />)}</details> : undefined} />
        <div data-wording={page.wording_only} data-studio={Boolean(page.builder_layout)} data-panel={leftTab} className={`${styles.workspace} ${layersOpen ? styles.layersOpen : ''} ${sheetOpen ? styles.propsOpen : ''}`}>
          {page.wording_only ? null : page.builder_layout ? <NativeDesigner onReplace={fields => { replace(fields); setProblems({}); setFormError(''); setSelection(PAGE); }} previewing={Boolean(trial)} page={page} values={values} problems={problems} selection={selection} busy={busy} onSelect={openPanel} onToggle={toggleSection} onChange={change} openEditor={openPanel} onTry={(design,name,id)=>{setLayersOpen(false);setTrial({design,name,id});}} onReveal={setInsertedTable} onChooseStructure={point=>{setStructurePosition(point);setLayersOpen(false);setChoosing(true);setPopup(false);setSheetOpen(false);}} requestedLibrary={requestedLibrary} canvasAction={canvasAction} canSave={can('builder.edit')} canManageMedia={can('builder.publish')} canvasBlock={canvasBlock} onCanvasHandled={()=>setCanvasBlock('')}/> : <LayersPanel page={page} values={values} problems={problems} selection={selection} busy={busy} onSelect={select} onToggle={toggleSection} />}
          <div data-builder-canvas="" ref={stage} className={styles.stage}>
            {choosing&&<SectionLayoutPicker destination={activeDesign ? {tree:activeDesign, point:structurePosition, choose:setStructurePosition, originals:Object.fromEntries(page.sections.map(section=>[section.id,section.label]))} : undefined} choose={id=>insertFromCanvas('structure:'+id)} close={()=>setChoosing(false)}/>}
            {trial&&<TemplatePreviewBar name={trial.name} cancel={()=>setTrial(null)} insert={()=>{change(DESIGN_PATH,JSON.stringify(trial.design));setTrial(null);}}/>}
            {page.preview?.app_url ? <LiveScreenCanvas key={page.key} src={page.preview.app_url} page={page} values={previewValues} fallback={contentPreview} reveal={trial?.id ?? insertedTable} onCell={edit=>{if(activeDesign&&!trial)change(DESIGN_PATH,JSON.stringify({...activeDesign,blocks:editLayer({sections:activeDesign.blocks},edit.id,n=>writeTableCell(n,edit)).sections}));}} onHomeCard={card=>{if(trial)return;switchPanel();setHomeCard(card);}} onAction={(path,action,x,y)=>{if(!trial)setCanvasAction({path,action,x,y,serial:performance.now()});}} onInsert={insertFromCanvas} device={device} onText={(path,value)=>{if(!trial)change(path,value);}} onInspect={path=>{if(trial)return;if(page.key==='home' && /^faq\/\d+$/.test(path)){switchPanel();setFaqId(Number(path.slice(4)));return;}if(path.startsWith('design/')){switchPanel();setCanvasBlock(path.slice(7));}else{const part=selectionOfPath(page,values,path);if(part){const key=part.kind==='entry'?path.slice(part.path.length+1).split('/')[1]:undefined;openPanel(part.kind==='entry' && key?{...part,property:key}:part);}}}}
              onPicture={(target: LiveTarget, file: File) => { if (trial || busy) return; const entries=values[target.field];
                const row=Array.isArray(entries) && target.index !== undefined ? entries[target.index] : undefined;
                const origin=row && typeof row === 'object' && 'origin' in row ? row.origin : undefined;
                const slot = origin ?? (target.key === 'icon_url' ? 0 : undefined);
                const path=typeof slot === 'number' ? `${target.field}/${slot}/${target.key}` : target.path;
                void upload(path,target.path,file,name=>{const next=replaceTarget(latest.current,target,name);if(next!==undefined)change(target.field,next);});
              }}
              onSelect={(path) => { const part = selectionOfPath(page, values, path); if (part && !trial) {
                if (page.builder_layout) {
                  switchPanel();
                  setLeftTab('layers');
                  setSelection(part);
                  setCanvasSelected(true);
                } else select(part, true);
              } }} />
              : page.wording_only ? contentPreview : <><p>Content preview · Select a picture, heading or section to edit it.</p>{contentPreview}</>}
          </div>
          {homeCard && activeDesign && <HomeCardPopup card={homeCard} style={activeDesign.cards?.[homeCard.key] ?? {}} base={base} close={()=>setHomeCard(undefined)} change={next=>change(DESIGN_PATH,JSON.stringify({...activeDesign,cards:{...activeDesign.cards,[homeCard.key]:next}}))}/>}
          <CanvasSelectionContext.Provider value={canvasSelected}>{popup?<Modal open contentHeading title="Edit selected part" backLabel={layersOpen ? "Back to Layers" : "Back to canvas"} onClose={closeSheet}><div className={styles.popupProperties}>{propertyEditor}
          {selection.kind === 'page' && activeDesign && Object.entries(activeDesign.cards ?? {}).some(([,card])=>card.enabled===false) && <fieldset><legend>Hidden homepage cards</legend>{Object.entries(activeDesign.cards ?? {}).filter(([,card])=>card.enabled===false).map(([key,card])=><Button key={key} onClick={()=>change(DESIGN_PATH,JSON.stringify({...activeDesign,cards:{...activeDesign.cards,[key]:{...card,enabled:true}}}))}>Show {card.title || key.split('.').at(-1)?.replaceAll('-',' ')}</Button>)}</fieldset>}
          </div></Modal>:page.builder_layout || page.wording_only ? null : propertyEditor}</CanvasSelectionContext.Provider>
        </div>
      </div>
      <ConfirmDialog
        open={confirmReload}
        title="Open the latest draft?"
        message="Opening the saved version will discard your unsaved edits in this tab."
        confirmLabel="Open saved version" tone="danger" busy={busy}
        onCancel={() => setConfirmReload(false)} onConfirm={() => void reload()}
      />
      <ConfirmDialog
        open={approval?.key === page.key}
        title={`Publish “${page.name}”?`}
        message={`${approval?.count ? `${approval.count === 1 ? '1 change' : `${approval.count} changes`} will show in the app the next time the page is opened.` : 'This draft changes nothing the app shows now.'} You can bring an earlier version back from the page’s History.`}
        confirmLabel="Publish"
        busy={busy}
        onCancel={() => setApproval(undefined)}
        onConfirm={() => void publish()}
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes to this page will be lost. The draft keeps what was saved last."
        confirmLabel="Leave"
        tone="danger"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => { copy.forget(); blocker.proceed?.(); }}
      />
    </>
  );
}
