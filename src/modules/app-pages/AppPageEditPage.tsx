import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Eye, Layers, Monitor, Save, Send, Smartphone } from 'lucide-react';
import { Badge, Button, LinkButton, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { APP_PAGE_STATUS, appPageKeys, appPagesApi, wallTime } from './api';
import type { AppPage, AppPageField } from './api';
import type { EditorActions } from './EntryEditor';
import { PageCanvas } from './PageCanvas';
import { PropertiesPanel } from './SectionEditor';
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
  const record = useQuery({ queryKey: appPageKeys.one(key), queryFn: ({ signal }) => appPagesApi.one(key, signal), enabled: valid, refetchOnWindowFocus: false, staleTime: Infinity });
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [values, setValues] = useState<Values>({});
  const [baseline, setBaseline] = useState<Values>({});
  const [note, setNote] = useState('');
  const [baseNote, setBaseNote] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploaded, setUploaded] = useState<Record<string, string>>({});
  const [selection, setSelection] = useState<Selection>(PAGE);
  const [device, setDevice] = useState<Device>('computer');
  const [layersOpen, setLayersOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const flight = useRef(false);
  const leaving = useRef(false);

  const page = record.data;
  const pageRef = useRef<AppPage | undefined>(page);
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
    setLoadedFor(marker);
    setValues(start);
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
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);

  const change = useCallback((path: string, value: Value) => {
    setValues((old) => (old[path] === value ? old : { ...old, [path]: value }));
    setProblems((old) => {
      const under = problemsUnder(old, path);
      if (!under.length) return old;
      const rest = { ...old };
      for (const name of under) delete rest[name];
      // What is still wrong in this part stays marked while it is being fixed.
      return pageRef.current ? { ...rest, ...problemsOf(pageRef.current, { [path]: value }) } : rest;
    });
    setFormError('');
  }, []);
  const changeNote = useCallback((next: string) => {
    setNote(next);
    setProblems((old) => {
      if (!old.note) return old;
      const rest = { ...old };
      delete rest.note;
      return rest;
    });
  }, []);
  const select = useCallback((next: Selection) => {
    setSelection(next);
    setSheetOpen(true);
    setLayersOpen(false);
  }, []);
  const toggleSection = useCallback((path: string, shown: boolean) => change(path, shown), [change]);

  const upload = useCallback(
    async (uploadPath: string, problemPath: string, file: File, apply: (name: string) => void) => {
      const problem = !IMAGE_NAME.test(file.name) ? 'Only JPG, PNG or WEBP pictures are allowed.' : file.size > IMAGE_MAX ? 'The picture is too large. The limit is 5 MB.' : '';
      if (problem) {
        setProblems((old) => ({ ...old, [problemPath]: problem }));
        return;
      }
      setBusy(true);
      try {
        const result = await appPagesApi.picture(key, uploadPath, file);
        if (result.url) setUploaded((old) => ({ ...old, [result.value]: result.url as string }));
        apply(result.value);
        toast.success('Picture uploaded', 'It is part of the draft once you save it.');
      } catch (failure) {
        setProblems((old) => ({ ...old, [problemPath]: `The picture was not uploaded: ${messageOf(failure)}` }));
      } finally {
        setBusy(false);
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
    () => ({ busy, uploadsReady: page?.uploads_ready ?? false, pictureUrl, onPicture: (uploadPath, problemPath, file, apply) => void upload(uploadPath, problemPath, file, apply) }),
    [busy, page?.uploads_ready, pictureUrl, upload],
  );

  const reload = async () => {
    setLoadedFor(null);
    setFormError('');
    await record.refetch();
  };

  /** Shows the problems and opens the first one, so it can be fixed where it is. */
  const showProblems = (current: AppPage, found: Problems, first: string | undefined) => {
    setProblems(found);
    const where = first ? selectionOfPath(current, values, first) : null;
    if (where) select(where);
    const count = Object.keys(found).length;
    setFormError(`${count === 1 ? '1 part needs' : `${count} parts need`} fixing before the draft can be saved. ${count === 1 ? 'It is' : 'They are'} marked in red.`);
  };

  /**
   * Saves what is in the builder as the draft and reads the page again.
   *
   * @returns {Promise<boolean>} True when the draft was saved.
   */
  const saveDraft = async (): Promise<boolean> => {
    if (flight.current || !page) return false;
    const found = problemsOf(page, values);
    if (/[<>]/.test(note)) found.note = "The note can't contain < or >.";
    const names = Object.keys(found);
    if (names.length) {
      showProblems(page, found, names[0]);
      return false;
    }
    flight.current = true;
    setBusy(true);
    setFormError('');
    try {
      const result = await appPagesApi.saveDraft(page.key, { draft_token: page.draft_token, note: note.trim(), edits: editsOf(page, values) });
      const cleaned = Array.isArray(result.cleaned) ? result.cleaned.length : 0;
      if (cleaned)
        toast.warning(
          'Draft saved, with some formatting taken out',
          `Formatting the app can’t show (such as scripts, pictures or unsafe links) was taken out of ${cleaned} ${cleaned === 1 ? 'part' : 'parts'}. Please check ${cleaned === 1 ? 'it' : 'them'} before publishing.`,
        );
      else toast.success('Draft saved', 'The app keeps showing what it shows now until you publish.');
      await cache.invalidateQueries({ queryKey: appPageKeys.all });
      return true;
    } catch (failure) {
      const named = serverProblems(failure);
      if (named) showProblems(page, named.errors, named.first);
      else setFormError(messageOf(failure));
      return false;
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };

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
  if (record.error)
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
    void navigate(viewPath);
  };
  const askPublish = async () => {
    if (!dirty && !page.draft) {
      toast.info('Nothing to publish yet', 'Change something on the page first.');
      return;
    }
    // What is published is the draft: what is on the screen is saved as the draft first.
    if (dirty && !(await saveDraft())) return;
    setAsking(true);
  };
  const publish = async () => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    try {
      const result = await appPagesApi.publish(page.key, page.draft_token);
      toast.success(`Version ${result.version} published`, 'The app shows it the next time the page is opened.');
      leaving.current = true;
      await cache.invalidateQueries({ queryKey: appPageKeys.all });
      void navigate(viewPath, { replace: true });
    } catch (failure) {
      toast.error('Not published', messageOf(failure));
      setFormError(messageOf(failure));
    } finally {
      flight.current = false;
      setBusy(false);
      setAsking(false);
    }
  };
  const status = APP_PAGE_STATUS[page.status];
  const savedAt = page.draft ? wallTime(page.draft.updated_date) : '';
  const state = dirty ? 'You have unsaved changes.' : page.draft ? `Draft saved${savedAt ? ` ${savedAt}` : ''}.` : 'No draft yet. The page is as the app shows it now.';

  return (
    <>
      <div className={styles.builder}>
        <div className={styles.topBar}>
          <LinkButton to="/marketing/pages" variant="ghost" size="sm" icon={<ArrowLeft size={16} aria-hidden="true" />}>
            Pages
          </LinkButton>
          <div className={styles.topTitle}>
            <h1 className={styles.topName}>Editing: {page.name}</h1>
            <p className={styles.topState} role="status">
              {state}
            </p>
          </div>
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
          <div className={styles.topActions}>
            <Button size="sm" className={styles.layersToggle} icon={<Layers size={16} aria-hidden="true" />} aria-expanded={layersOpen} onClick={() => setLayersOpen((open) => !open)}>
              Layers
            </Button>
            <div className={styles.device} role="group" aria-label="Draw the page for">
              <button type="button" aria-pressed={device === 'computer'} onClick={() => setDevice('computer')}>
                <Monitor size={16} aria-hidden="true" /> Computer
              </button>
              <button type="button" aria-pressed={device === 'phone'} onClick={() => setDevice('phone')}>
                <Smartphone size={16} aria-hidden="true" /> Phone
              </button>
            </div>
            <Button variant="secondary" icon={<Eye size={16} aria-hidden="true" />} disabled={busy} title="Saves the draft, then shows the page with it" onClick={() => void preview()}>
              Preview
            </Button>
            <Button variant="secondary" icon={<Save size={16} aria-hidden="true" />} loading={busy} onClick={() => void saveDraft()}>
              Save draft
            </Button>
            <Button variant="primary" icon={<Send size={16} aria-hidden="true" />} disabled={busy} onClick={() => void askPublish()}>
              Publish
            </Button>
          </div>
        </div>
        {formError ? (
          <p className={styles.formError} role="alert">
            {formError}
            {formError.startsWith('Someone else changed this page') ? (
              <>
                {' '}
                <button type="button" className={shared.smallButton} onClick={() => void reload()}>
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
        <div className={`${styles.workspace} ${layersOpen ? styles.layersOpen : ''} ${sheetOpen ? styles.propsOpen : ''}`}>
          <LayersPanel page={page} values={values} problems={problems} selection={selection} busy={busy} onSelect={select} onToggle={toggleSection} />
          <div className={styles.stage}>
            <PageCanvas page={page} values={values} device={device} compare={compare} problems={problems} selection={selection} onSelect={select} pictureUrl={pictureUrl} />
          </div>
          <PropertiesPanel page={page} values={values} problems={problems} selection={selection} note={note} actions={actions} onNote={changeNote} onChange={change} onSelect={select} onClose={() => setSheetOpen(false)} />
        </div>
      </div>
      <ConfirmDialog
        open={asking}
        title={`Publish “${page.name}”?`}
        message={`${page.changes.length ? `${page.changes.length === 1 ? '1 change' : `${page.changes.length} changes`} will show in the app the next time the page is opened.` : 'This draft changes nothing the app shows now.'} You can bring an earlier version back from the page’s History.`}
        confirmLabel="Publish"
        busy={busy}
        onCancel={() => setAsking(false)}
        onConfirm={() => void publish()}
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes to this page will be lost. The draft keeps what was saved last."
        confirmLabel="Leave"
        tone="danger"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}
