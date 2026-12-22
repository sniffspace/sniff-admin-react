import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, ExternalLink, Eye, LayoutTemplate, Pencil, Plus, Redo2, Undo2 } from 'lucide-react';
import { usePageHistory } from './usePageHistory';
import { useDraftCopy } from '../builder/draftCopy';
import { useOnline } from '../builder/useOnline';
import { useOtherEditor } from '../builder/useOtherEditor';
import { EditorError, EditorNotices } from '../builder/EditorNotices';
import { Studio, StudioBar, StudioDevices, StudioHistoryLink, StudioPanelSwitch, StudioStatus, StudioWork } from '../builder/Studio';
import { StudioMessage, StudioOpening } from '../builder/StudioView';
import { builderPath } from '../builder/api';
import { startingDevice } from '../builder/viewport';
import { Button, LinkButton } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { Timestamp } from '@/components/common/Timestamp';
import { appPageKeys, appPagesApi } from './api';
import type { AppPage, AppPageField } from './api';
import type { EditorActions } from './EntryEditor';
import { replaceTarget, type LiveTarget } from './liveTargets';
import { CanvasSelectionContext } from './selection-focus';
import { AppFrame } from './AppFrame';
import { CardOrder, movedCards, type Move } from './cardOrder';
import { LiveScreenCanvas } from './LiveScreenCanvas';
import { PageCanvas } from './PageCanvas';
import { WordingCanvas } from './WordingCanvas';
import { PropertiesPanel } from './SectionEditor';
import { partName } from './partName';
import type {LibraryMode} from '../builder/DesignLibrary';
import {endOfPage, insertLayers, type Placement} from '../builder/layerInsertion';
import {makeStructure} from '../builder/sectionStructures';
import { HomeFaqPopup } from './HomeFaqPopup';
import { BrochureEditor, BrochureList } from './BrochureEditor';
import { brochureEditorPage, useBrochures } from './brochures';
import { HomeCardPopup } from './HomeCardPopup';
import { PageSeoPanel } from '../builder/PageSeoPanel';
import { FieldPanel } from './SectionEditor';
import {SectionLayoutPicker} from '../builder/SectionLayoutPicker';
import { editLayer, findLayer } from '../builder/layers';
import { writeTableCell } from '../builder/tableCells';
import { DESIGN_PATH, designOf, makeLayer, downloadLayout, exportDesign, type Design, type HomeCardSelection } from './nativeDesign';
import {TemplatePreviewBar} from '../builder/TemplatePreviewBar';
import {UploadProgress} from '../builder/UploadProgress';
import { NativeDesigner,type CanvasAction } from './NativeDesigner';
import { EditorPopover } from '../builder/EditorPopover';
import { LayersPanel } from './SectionNav';
import { currentOf, editsOf, fieldPictureUrl, isChanged, pictureSrc, problemsOf, problemsUnder, selectionOfPath, startOf } from './pageParts';
import type { Device, Problems, Selection, Value, Values } from './pageParts';
import styles from './PageBuilder.module.css';
import studio from '../builder/Studio.module.css';

/* Pages builder (owner, 8 Dec 2026: all of a page's content can be changed, the way a page builder
   works). One bar over two columns: the side panel (the page as a tree, or the form for the part chosen)
   and the page itself, drawn as the app lays it out. Everything is kept as one draft: Save draft and
   Preview stay here, Publish puts it in the app. */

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
  const manageBrochures = key === 'brochure' && canEdit && can('pages.view');
  const brochures = useBrochures(manageBrochures);
  const [brochureId, setBrochureId] = useState<number | null>(null);
  // Read once for the editing session: a background refetch must never replace words being typed.
  const record = useQuery({ queryKey: appPageKeys.one(key), queryFn: ({ signal }) => appPagesApi.one(key, signal), enabled: valid && canEdit, refetchOnMount: 'always', refetchOnReconnect: false, refetchOnWindowFocus: false, staleTime: Infinity });
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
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
  const [device, setDevice] = useState<Device>(startingDevice);
  // A phone shows the list of parts or the page, never both.
  const [pane, setPane] = useState<'layers' | 'canvas'>('canvas');
  const [previewing, setPreviewing] = useState(false);
  const [requestedLibrary,setRequestedLibrary]=useState<{mode:LibraryMode|null;serial:number;append?:boolean;target?:string}|null>(null);
  const [popup,setPopup]=useState(false);
  const [seoOpen, setSeoOpen] = useState(false);
  const [faqId,setFaqId]=useState<number|null>(null);
  const [homeCard, setHomeCard] = useState<HomeCardSelection>();
  const [trial,setTrial]=useState<{design:Design;name:string;id:string}|null>(null);
  const [canvasAction,setCanvasAction]=useState<CanvasAction>();
  const [choosing,setChoosing]=useState(false);
  const [structurePosition, setStructurePosition] = useState<Placement>(endOfPage);
  const [insertedTable, setInsertedTable] = useState<string>();
  const [canvasBlock,setCanvasBlock]=useState<{id:string; childId?:string}>();
  const [activeLayer, setActiveLayer] = useState('');
  const [approval, setApproval] = useState<{ key: string; token: string; count: number }>();
  const flight = useRef(false);
  const writing = useRef(false);
  const leaving = useRef(false);

  // Pin the revision on entry. A list refresh must not rebase unsaved work on someone else's draft.
  const page = session?.key === key ? session : record.isFetchedAfterMount && record.isSuccess ? record.data : undefined;
  const displayPage = useMemo(() => page && brochureEditorPage(page), [page]);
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
    if (!samePage) setBrochureId(null);
  }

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
  const stage = useRef<HTMLElement>(null);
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
    if (where) openPanel(where);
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
    setPopup(false);
    setProblems({});
    setFormError('');
    setSelection(PAGE);
    setCanvasSelected(false);
    setInsertedTable(undefined);
    setCanvasAction(undefined);
    setCanvasBlock(undefined);
    setActiveLayer('');
    setChoosing(false);
  };
  const frameKeys = useRef<((key:string,shift:boolean,id?:string)=>void) | null>(null);
  const shortcuts = {
    ref: frameKeys, disabled: historyLocked || previewing || !page?.builder_layout || !page.table_ready || !canEdit,
    save: () => void saveDraft(), undo: () => step('undo'), redo: () => step('redo'),
  };
  const viewPath = `${builderPath}/${key}`;
  const opening = { back: builderPath, title: page?.name, editing: true };
  if (!valid) return <StudioMessage {...opening}><ErrorState error={new Error('That page is not one the Page manager looks after.')} /></StudioMessage>;
  if (!canEdit) return <StudioMessage {...opening}>
    <p>You can see the pages, but changing them needs the “Change, publish and restore” permission.</p><LinkButton to={viewPath}>View page</LinkButton>
  </StudioMessage>;
  if (!page) return record.error ? <StudioMessage {...opening}><ErrorState error={record.error} onRetry={() => void record.refetch()} /></StudioMessage>
    : <StudioOpening {...opening} />;
  if (page.table_ready === false) return <StudioMessage {...opening}>
    <p role="status">Changes can’t be saved yet: the Page manager’s table is not set up on this database. Ask a developer to run sniff-node/scripts/page-builder-tables-2026-12-09.sql.</p>
    <LinkButton to={viewPath}>View page</LinkButton>
  </StudioMessage>;

  const preview = async () => {
    if (dirty && !(await saveDraft())) return;
    switchPanel();
    setPane('canvas');
    setPreviewing(true);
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
      await cache.invalidateQueries({ queryKey: appPageKeys.all, refetchType: 'none' });
      const now = await record.refetch();
      if (now.isSuccess) setSession(now.data);
      else {
        // The page could not be read again, and the draft on this screen no longer exists.
        leaving.current = true;
        void navigate(viewPath, { replace: true });
      }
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
    setChoosing(false);
    setRequestedLibrary({ mode, serial: performance.now(), ...options });
  }
  const insertFromCanvas=(mode:string)=>{
    if(typeof mode!=='string'||trial)return;
    if(mode==='table'){
      const table=makeLayer('table');const section={...makeLayer('section'),blocks:[table]};
      const design=designOf(page,values[DESIGN_PATH]);change(DESIGN_PATH,JSON.stringify({...design,order:[...design.order,section.id],blocks:[...design.blocks,section]}));setInsertedTable(table.id);return;
    }
    if(mode==='section'){setStructurePosition(endOfPage);switchPanel();setChoosing(true);return;}
    if(mode.startsWith('block:')){switchPanel('blocks', { target: mode.slice(6) });return;}
    if (mode.startsWith('structure:')) {
      const section = makeStructure(mode.slice(10));
      if (!section || busy) return;
      const design = designOf(page, values[DESIGN_PATH]);
      change(DESIGN_PATH, JSON.stringify(insertLayers(design, [section], choosing ? structurePosition : endOfPage, true)));
      setInsertedTable(section.id);
      setChoosing(false);
      return;
    }
    if(mode==='blocks'||mode==='templates'||mode==='import')switchPanel(mode, { append: true });
  };
  /**
   * Opens the form for a part in the side panel.
   *
   * @param part - The part chosen in the list, on the page or by a problem with it.
   * @param onPage - Whether it was chosen on the live page, where the words can be typed in place.
   * @returns Nothing.
   */
  function openPanel(part: Selection, onPage = false) {
    if (trial) return;
    switchPanel();
    setCanvasSelected(onPage);
    setActiveLayer(part.kind === 'page' ? '' : part.section);
    setSelection(part);
    setPopup(true);
  }
  const activeDesign=page.builder_layout?designOf(page,values[DESIGN_PATH]):undefined;
  const previewValues = trial ? { ...values, [DESIGN_PATH]: JSON.stringify(trial.design) } : values;
  const editorPage = displayPage ?? page;
  const openBrochure = (id: number) => {
    if (!manageBrochures || trial || busy || brochureId !== null) return;
    switchPanel();
    setBrochureId(id);
  };
  const brochureList = manageBrochures && <BrochureList list={brochures} open={openBrochure} disabled={busy || Boolean(trial)} />;
  const moveCard = busy || trial || previewing ? undefined : (move:Move) => {
    const next = movedCards(page,values,move);
    if (next) change(move.path,next);
  };
  const contentPreview = <PageCanvas page={editorPage} values={previewValues} device={device} compare={compare}
    problems={problems} selection={trial || previewing ? null : selection} pictureUrl={pictureUrl}
    selectedBlock={trial || previewing ? undefined : activeLayer}
    onSelect={trial || previewing ? undefined : openPanel}
    onInsertBlock={trial || previewing || busy ? undefined : id => switchPanel('blocks', { target: id })}
    onBlockMenu={trial || previewing || busy ? undefined : (id, x, y) => setCanvasAction({ path: 'design/' + id, action: 'menu', x, y, serial: performance.now() })}
    onBlock={trial || previewing ? undefined : (id, childId) => { switchPanel(); setCanvasBlock({ id, childId }); }} />;
  const needsReload = conflict || saved?.review;
  const notice = formError || (conflict ? 'A newer draft is available. Keep a copy of your changes before opening it.'
    : saved?.review ? 'Formatting was removed. Open the saved draft and check it before publishing.' : '');
  const savedAt = page.draft?.updated_date;
  const drafted = Boolean(saved || page.draft);
  const state = busy ? 'Saving…' : dirty ? 'Unsaved changes' : drafted
    ? <span>Draft saved{savedAt && <> <Timestamp wall value={savedAt} /></>}</span>
    : page.live ? 'Published' : 'Original page';
  const closeTools = () => switchPanel();
  const liveUrl = page.preview?.app_url;
  const seoWords = (page.page_fields ?? []).filter(field => field.path.startsWith('page/managed_content/text/seo_'));
  const chosen = partName(editorPage, values, selection);
  const hiddenCards = selection.kind === 'page' && activeDesign ? Object.entries(activeDesign.cards ?? {}).filter(([,card]) => card.enabled === false) : [];
  const setDesign = (next: Design) => change(DESIGN_PATH, JSON.stringify(next));

  return (
    <CardOrder.Provider value={moveCard}><Studio>
      <StudioBar back={builderPath} title={page.name}
        status={<StudioStatus tone={dirty ? 'unsaved' : !drafted && page.live ? 'live' : 'quiet'}>{state}</StudioStatus>}
        tools={!previewing && <>
          {page.wording_only && !liveUrl ? null : <StudioPanelSwitch closeTool={closeTools} />}
          {page.builder_layout && <>
            <Button variant="secondary" className={studio.tight} icon={<Plus size={16} aria-hidden="true" />} aria-label="Add block" title="Add block" disabled={Boolean(trial)} aria-haspopup="dialog" onClick={() => switchPanel('blocks')}>Add block</Button>
            <Button variant="ghost" className={studio.compact} icon={<LayoutTemplate size={16} aria-hidden="true" />} aria-label="Templates" title="Templates" disabled={Boolean(trial)} aria-haspopup="dialog" onClick={() => switchPanel('templates')}><span>Templates</span></Button>
          </>}
          {manageBrochures && <Button variant="ghost" className={studio.compact} icon={<BookOpen size={16} aria-hidden="true" />} aria-label="Add brochure" title="Add brochure"
            disabled={busy || Boolean(trial)} aria-haspopup="dialog" onClick={() => openBrochure(0)}><span>Add brochure</span></Button>}
        </>}
        centre={<StudioDevices device={device} choose={next => { closeTools(); setDevice(next); setPane('canvas'); }} />}
        quick={<>
          {!previewing && page.builder_layout && <>
            <button type="button" className={studio.iconButton} title="Undo (Ctrl+Z)" aria-label="Undo" aria-keyshortcuts="Control+z Meta+z" disabled={historyLocked || !canUndo} onClick={() => step('undo')}><Undo2 size={18} aria-hidden="true" /></button>
            <button type="button" className={studio.iconButton} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y" disabled={historyLocked || !canRedo} onClick={() => step('redo')}><Redo2 size={18} aria-hidden="true" /></button>
          </>}
          <StudioHistoryLink to={viewPath} />
          {liveUrl && <a className={studio.iconButton} href={liveUrl} target="_blank" rel="noopener noreferrer" aria-label="View live page" title="View live page (opens a new tab)"><ExternalLink size={18} aria-hidden="true" /></a>}
          <Button variant="ghost" className={studio.compact} icon={previewing ? <Pencil size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />} disabled={busy || Boolean(trial)}
            aria-pressed={previewing} aria-label={previewing ? 'Back to editing' : 'Preview'} title={previewing ? 'Back to editing' : 'Saves the draft, then shows the page as a visitor sees it'}
            onClick={() => previewing ? setPreviewing(false) : void preview()}><span>{previewing ? 'Back to editing' : 'Preview'}</span></Button>
        </>}
        actions={<>
          <Button ref={saveButton} variant="secondary" loading={busy} disabled={Boolean(trial)} onClick={() => void saveDraft()}>Save draft</Button>
          <Button variant="primary" disabled={busy || Boolean(trial)} onClick={() => void askPublish()}>Publish</Button>
        </>} />
      <div className={studio.notices}>
        {uploadProgress !== undefined && <UploadProgress value={uploadProgress} />}
        <EditorNotices online={online} kept={copy.kept} other={other} saveButton={saveButton}
          found={copy.found && { at: copy.found.at, changed: copy.found.marker !== page.draft_token }} restore={restoreCopy} discard={copy.forget} />
        {notice && <EditorError>
          <p>{notice}</p>
          {needsReload && <p>
            {activeDesign && <Button size="sm" onClick={() => downloadLayout(exportDesign(page, values, activeDesign, page.name))}>Download my layout</Button>}
            <Button size="sm" disabled={busy} onClick={() => dirty ? setConfirmReload(true) : void reload()}>Open it again</Button>
          </p>}
        </EditorError>}
        {page.draft && page.draft.stale_count > 0 && <EditorError>
          <p>The page file changed after this draft was saved, so {page.draft.stale_count === 1 ? '1 change no longer fits' : `${page.draft.stale_count} changes no longer fit`}. Each such part starts from the file’s content and shows what the draft said.</p>
        </EditorError>}
      </div>
      <StudioWork open={!previewing} pane={pane === 'canvas' ? 'canvas' : 'side'} side={page.wording_only && !liveUrl ? undefined : <>
        <div className={`${studio.tabs} ${studio.twin}`} role="group" aria-label="Editing panel">
          <button type="button" aria-pressed="true" onClick={closeTools}>{page.wording_only ? 'Words' : 'Layers'}</button>
          <button type="button" aria-haspopup="dialog" onClick={() => { closeTools(); setSeoOpen(true); }}>SEO</button>
          {page.key === 'home' && <button type="button" aria-haspopup="dialog" onClick={() => { closeTools(); setFaqId(0); }}>FAQs</button>}
        </div>
        {page.wording_only ? <div className={studio.sideBody}><WordingCanvas page={editorPage} values={previewValues} problems={problems} compare={compare} onSelect={openPanel} /></div>
          : page.builder_layout ? <NativeDesigner shortcuts={shortcuts} layerState={[activeLayer, setActiveLayer]} brochures={brochureList} onReplace={fields => { replace(fields); setProblems({}); setFormError(''); setSelection(PAGE); setActiveLayer(''); }} previewing={Boolean(trial) || previewing} page={editorPage} values={values} problems={problems} selection={selection} busy={busy} onSelect={openPanel} onToggle={toggleSection} onChange={change} openEditor={openPanel} onTry={(design,name,id)=>{setPane('canvas');setTrial({design,name,id});}} onReveal={setInsertedTable} onChooseStructure={point=>{closeTools();setStructurePosition(point);setChoosing(true);}} requestedLibrary={requestedLibrary} canvasAction={canvasAction} canSave={can('builder.edit')} canManageMedia={can('builder.publish')} canvasBlock={canvasBlock?.id ?? ''} canvasChild={canvasBlock?.childId} onCanvasHandled={()=>setCanvasBlock(undefined)}/>
          : <LayersPanel page={editorPage} values={values} problems={problems} selection={selection} busy={busy} onSelect={openPanel} onToggle={toggleSection} />}
      </>}>
        <section data-builder-canvas="" ref={stage} aria-label="Page canvas" className={studio.canvas} data-device={device} data-drawn={!liveUrl || undefined}>
          {previewing && liveUrl && <AppFrame src={page.preview?.draft_url && page.draft ? page.preview.draft_url : liveUrl} device={device} fill title={page.name + ' as a visitor sees it'} />}
          <div hidden={previewing && Boolean(liveUrl)}>
            {liveUrl ? <LiveScreenCanvas onLayerFocus={id=>{if(activeDesign && !trial && !previewing && findLayer(activeDesign.blocks,id))setActiveLayer(id);}} onKey={(key,shift,id)=>frameKeys.current?.(key,shift,id)} onBrochure={openBrochure} key={page.key} src={liveUrl} page={page} values={previewValues} fallback={contentPreview} reveal={trial?.id ?? insertedTable} onCell={edit=>{if(activeDesign&&!trial)setDesign({...activeDesign,blocks:editLayer({sections:activeDesign.blocks},edit.id,n=>writeTableCell(n,edit)).sections});}} onHomeCard={card=>{if(trial)return;switchPanel();setHomeCard(card);}} onAction={(path,action,x,y)=>{if(!trial)setCanvasAction({path,action,x,y,serial:performance.now()});}} onInsert={insertFromCanvas} device={device} onText={(path,value)=>{if(!trial)change(path,value);}} onInspect={(path,childId)=>{if(trial || previewing)return;if(page.key==='home' && /^faq\/\d+$/.test(path)){switchPanel();setFaqId(Number(path.slice(4)));return;}if(path.startsWith('design/')){switchPanel();setCanvasBlock({ id: path.slice(7), childId });}else{const part=selectionOfPath(page,values,path);if(part){const key=part.kind==='entry'?path.slice(part.path.length+1).split('/')[1]:undefined;openPanel(part.kind==='entry' && key?{...part,property:key}:part,true);}}}}
              onPicture={(target: LiveTarget, file: File) => { if (trial || busy) return; const entries=values[target.field];
                const row=Array.isArray(entries) && target.index !== undefined ? entries[target.index] : undefined;
                const origin=row && typeof row === 'object' && 'origin' in row ? row.origin : undefined;
                const slot = origin ?? (target.key === 'icon_url' ? 0 : undefined);
                const path=typeof slot === 'number' ? `${target.field}/${slot}/${target.key}` : target.path;
                void upload(path,target.path,file,name=>{const next=replaceTarget(latest.current,target,name);if(next!==undefined)change(target.field,next);});
              }}
              onSelect={(path) => { const part = selectionOfPath(page, values, path); if (part && !trial) {
                switchPanel();
                setSelection(part);
                setCanvasSelected(true);
              } }} />
              : <>
                {!page.wording_only && <p className={studio.hint}>Content preview. Select a picture, heading or section to edit it.</p>}
                <div className={studio.drawn}>{contentPreview}</div>
              </>}
          </div>
          {trial&&<TemplatePreviewBar name={trial.name} cancel={()=>setTrial(null)} insert={()=>{setDesign(trial.design);setTrial(null);}}/>}
        </section>
      </StudioWork>
      {!previewing && !(page.wording_only && !liveUrl) && <div className={studio.panes} role="group" aria-label="Editor panels">
        <button type="button" aria-pressed={pane === 'layers'} onClick={() => { closeTools(); setPane('layers'); }}>{page.wording_only ? 'Words' : 'Layers'}</button>
        <button type="button" aria-pressed={pane === 'canvas'} onClick={() => { closeTools(); setPane('canvas'); }}>Canvas</button>
        <button type="button" aria-haspopup="dialog" onClick={() => { closeTools(); setSeoOpen(true); }}>SEO</button>
        {page.key === 'home' && <button type="button" aria-haspopup="dialog" onClick={() => { closeTools(); setFaqId(0); }}>FAQs</button>}
      </div>}
      {choosing&&<SectionLayoutPicker destination={activeDesign ? {tree:activeDesign, point:structurePosition, choose:setStructurePosition, originals:Object.fromEntries(page.sections.map(section=>[section.id,section.label]))} : undefined} choose={id=>insertFromCanvas('structure:'+id)} close={()=>setChoosing(false)}/>}
      {faqId!==null && page.key==='home' && <HomeFaqPopup initialId={faqId||undefined} close={()=>setFaqId(null)} refresh={()=>{const frame=stage.current?.querySelector('iframe');if(frame?.contentWindow && liveUrl)frame.contentWindow.postMessage({type:'sniff:refresh-faqs'},new URL(liveUrl).origin);}}/>}
      <PageSeoPanel key={page.key} open={seoOpen} close={() => setSeoOpen(false)} pageKey={page.key} canSave={canEdit} structuredData={seoWords.length ? <details><summary>Structured data wording</summary><p>Save these wording changes with the page draft.</p>{seoWords.map(f => <FieldPanel key={f.path} field={f} value={String(values[f.path] ?? '')} problem={problems[f.path]} locked={f.locked} actions={actions} onChange={change} />)}</details> : undefined} />
      {manageBrochures && brochureId !== null && <BrochureEditor id={brochureId} list={brochures} close={() => setBrochureId(null)}
        refresh={() => {
          const target = stage.current?.querySelector('iframe')?.contentWindow;
          if (target && liveUrl) target.postMessage({ type: 'sniffspace:brochures-updated' }, new URL(liveUrl).origin);
        }} />}
      {homeCard && activeDesign && <HomeCardPopup card={homeCard} style={activeDesign.cards?.[homeCard.key] ?? {}} base={base} close={()=>setHomeCard(undefined)} change={next=>setDesign({...activeDesign,cards:{...activeDesign.cards,[homeCard.key]:next}})}/>}
      {popup && <EditorPopover open layerSettings title={chosen.title} detail={chosen.where} backLabel={pane === 'layers' ? 'Back to Layers' : 'Back to canvas'} onClose={() => setPopup(false)}>
        <CanvasSelectionContext.Provider value={canvasSelected}>
          <PropertiesPanel design={activeDesign} page={editorPage} values={values} problems={problems} selection={selection} note={note} actions={actions} onNote={changeNote} onChange={change} onSelect={openPanel}
            setFieldVisibility={(path,shown)=>{if(activeDesign){const hidden=(activeDesign.hiddenFields??[]).filter(id=>id!==path);setDesign({...activeDesign,hiddenFields:shown?hidden:[...hidden,path]});}}}
            updateStyle={(id,style)=>{if(activeDesign)setDesign({...activeDesign,styles:{...activeDesign.styles,[id]:style}});}} />
        </CanvasSelectionContext.Provider>
        {hiddenCards.length > 0 && activeDesign && <fieldset className={styles.hiddenCards}><legend>Hidden homepage cards</legend>{hiddenCards.map(([key,card])=><Button key={key} size="sm" onClick={()=>setDesign({...activeDesign,cards:{...activeDesign.cards,[key]:{...card,enabled:true}}})}>Show {card.title || key.split('.').at(-1)?.replaceAll('-',' ')}</Button>)}</fieldset>}
      </EditorPopover>}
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
    </Studio></CardOrder.Provider>
  );
}
