import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Send, Trash2 } from 'lucide-react';
import { Button, LinkButton } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState, SectionSkeleton } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath, type BuilderEntry } from './api';
import { BuilderCanvas } from './BuilderCanvas';
import { LIBRARY, isLibraryKind, libraryApi, libraryKey, libraryPath, type LibraryKind } from './library';
import { PublicationActions } from './PublicationActions';
import { StudioFacts, StudioMessage, StudioOpening, StudioView } from './StudioView';
import { VersionHistory } from './VersionHistory';
import { VisualCanvas, type CanvasDevice } from './VisualCanvas';
import { startingDevice } from './viewport';
import studio from './Studio.module.css';

const ignore = () => {};
const inUse = (kind: string, key: string) => kind === 'page' ? `${builderPath}/${encodeURIComponent(key)}` : libraryPath('template', key);

/** Lists the pages that show a Saved section, so nobody changes it without knowing where it appears. */
function Uses({ kind, entryKey }: { kind: LibraryKind; entryKey: string }) {
  const uses = useQuery({ queryKey: [...libraryKey, kind, entryKey, 'used'], queryFn: ({ signal }) => libraryApi.used(kind, entryKey, signal) });
  return <section>
    <h2>Where it is used</h2>
    {uses.error ? <ErrorState compact error={uses.error} onRetry={() => void uses.refetch()} /> : !uses.data ? <SectionSkeleton />
      : uses.data.note ? <p>{uses.data.note}</p> : !uses.data.used.length ? <p>Not used on any page or template.</p>
      : <ul>{uses.data.used.map(use => <li key={use.kind + use.key}>{use.in_bin ? `${use.name ?? use.key} (in the bin)` : <Link to={inUse(use.kind, use.key)}>{use.name ?? use.key}</Link>}</li>)}</ul>}
  </section>;
}

/** Shows or edits one Saved section or template. */
function LibraryEntry({ kind, entryKey, editing }: { kind: LibraryKind; entryKey: string; editing: boolean }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [binning, setBinning] = useState(false);
  const [showLive, setShowLive] = useState(false);
  const [device, setDevice] = useState<CanvasDevice>(startingDevice);
  const [publishing, setPublishing] = useState(false);
  // An open editor keeps the version it started from; a later read must not replace unsaved work.
  const [opened, setOpened] = useState<BuilderEntry>();
  const record = useQuery({ queryKey: ['builder-entry', kind, entryKey], queryFn: ({ signal }) => builderApi.entryOf(kind, entryKey, signal), refetchOnMount: 'always', refetchOnWindowFocus: !editing, refetchOnReconnect: !editing });
  const entry = opened ?? (record.isFetchedAfterMount ? record.data : undefined);
  const draft = showLive && !editing ? null : entry?.draft;
  const version = draft?.version ?? entry?.live_version ?? 0;
  const stored = useQuery({
    queryKey: ['builder-content', kind, entryKey, version, draft?.hash], enabled: version > 0, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const result = await builderApi.versionOf(kind, entryKey, version, signal);
      if (draft && result.hash !== draft.hash) throw new Error('The draft changed while opening. Reload the page to edit the latest save.');
      return result.content;
    },
  });
  const catalogue = useQuery({ queryKey: ['builder-catalogue'], queryFn: ({ signal }) => builderApi.catalogue(signal), enabled: editing, staleTime: 300000 });
  const content = version ? stored.data : { sections: [] };
  if (editing && !opened && entry && content && catalogue.data) setOpened(entry);
  const bin = useMutation({
    mutationFn: () => libraryApi.move(kind, entryKey, 'bin'),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: libraryKey });
      toast.success(LIBRARY[kind].one + ' moved to bin', entry?.name);
      void navigate(libraryPath(kind));
    },
    onError: failure => toast.error('It was not moved', failure.message),
    onSettled: () => setBinning(false),
  });
  const error = record.error ?? stored.error ?? (editing ? catalogue.error : null);
  const retry = () => { void record.refetch(); if (stored.error) void stored.refetch(); if (catalogue.error) void catalogue.refetch(); };
  const publish = useMutation({
    mutationFn: (token: string) => builderApi.publishEntry(kind, entryKey, token),
    onSuccess: async result => {
      await Promise.all([cache.invalidateQueries({ queryKey: ['builder-entry', kind, entryKey] }), cache.invalidateQueries({ queryKey: ['builder-history', kind, entryKey] }), cache.invalidateQueries({ queryKey: libraryKey })]);
      setShowLive(false);
      toast.success(`Version ${result.version} published`);
    },
    onError: failure => { toast.error('Not published', failure.message); void record.refetch(); },
    onSettled: () => setPublishing(false),
  });
  const place = { back: libraryPath(kind), backLabel: 'Back to ' + LIBRARY[kind].many.toLowerCase(), title: entry?.name ?? LIBRARY[kind].one, editing };
  if (!opened && error) return <StudioMessage {...place}><ErrorState error={error} onRetry={retry} /></StudioMessage>;
  if (entry && !entry.exists) return <StudioMessage {...place}><p>This entry does not exist or is in the bin.</p></StudioMessage>;
  if (!entry || !content || (editing && !catalogue.data)) return <StudioOpening {...place} />;
  if (editing && catalogue.data) return <BuilderCanvas entryKind={kind} pageKey={entryKey} pageName={entry.name} initial={content} marker={entry.draft_token}
    catalogue={catalogue.data} frameUrl={entry.editor_frame_url} pictureBase={entry.picture_base} canPublish={can('builder.publish')} canSaveTemplate={can('builder.edit')} />;
  const live = entry.live_version > 0;
  const one = LIBRARY[kind].one.toLowerCase();
  return <StudioView back={place.back} backLabel={place.backLabel} title={entry.name}
    status={entry.draft ? live ? 'Draft waiting' : 'Not published yet' : 'Published'} tone={entry.draft ? 'unsaved' : 'live'}
    versions={entry.draft && live ? { draft: Boolean(draft), live: 'Published', choose: next => setShowLive(!next) } : undefined}
    device={device} choose={setDevice}
    actions={<>
      {entry.draft && can('builder.publish') && <Button icon={<Send size={16} aria-hidden="true" />} loading={publish.isPending} onClick={() => setPublishing(true)}>Publish draft</Button>}
      {can('builder.edit') && <LinkButton variant="primary" icon={<Pencil size={16} aria-hidden="true" />} to={libraryPath(kind, entryKey) + '/edit'}>Edit {one}</LinkButton>}
    </>}
    tabs={[
      { key: 'about', label: 'Overview', body: <div className={studio.details}>
        <StudioFacts facts={[
          { name: 'What pages can use', value: live ? 'Version ' + entry.live_version : 'Nothing yet', detail: live ? LIBRARY[kind].about : 'Publish it once so it can be chosen on a page.' },
          { name: 'Draft', value: entry.draft ? 'Version ' + entry.draft.version : 'No draft', detail: entry.draft ? 'Only admins can see it until it is published.' : `Choose Edit ${one} to start one.` },
        ]} />
        <PublicationActions kind={kind} pageKey={entryKey} entry={entry} canEdit={can('builder.edit')} canPublish={can('builder.publish')} />
        <Uses kind={kind} entryKey={entryKey} />
        {can('builder.publish') && <Button variant="dangerQuiet" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setBinning(true)}>Move to bin</Button>}
      </div> },
      { key: 'history', label: 'History', body: <VersionHistory kind={kind} pageKey={entryKey} entry={entry} canEdit={can('builder.edit')} /> },
    ]}>
    <VisualCanvas src={entry.editor_frame_url ?? ''} device={device} content={content} selected="" preview pageKey={entryKey} pageName={entry.name} onText={ignore} onSelect={ignore} onInsert={ignore} />
    <ConfirmDialog open={publishing && Boolean(entry.draft)} title={`Publish ${entry.name}?`} confirmLabel="Publish" busy={publish.isPending}
      message={kind === 'saved_section' ? 'This changes every page that shows it.' : 'New pages can start from this version. Pages made from it earlier stay as they are.'}
      onCancel={() => setPublishing(false)} onConfirm={() => { if (!publish.isPending) publish.mutate(entry.draft_token); }} />
    <ConfirmDialog open={binning} tone="danger" title={`Move ${entry.name} to the bin?`} message="You can restore it from the bin. One that a page still shows is kept."
      confirmLabel="Move to bin" busy={bin.isPending} onCancel={() => setBinning(false)} onConfirm={() => { if (!bin.isPending) bin.mutate(); }} />
  </StudioView>;
}

/** Protects one library entry and starts again when the address changes. */
export default function LibraryEntryPage() {
  const { kind, key = '' } = useParams();
  const { can } = useAuth();
  const editing = /\/edit\/?$/.test(useLocation().pathname) && can('builder.edit');
  if (!can('builder.view')) return <p>You need access to the site builder.</p>;
  if (!isLibraryKind(kind)) return <p>That part of the library does not exist.</p>;
  return <LibraryEntry key={kind + key + String(editing)} kind={kind} entryKey={key} editing={editing} />;
}
