import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { Button, Card, LinkButton, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState, SectionSkeleton } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath, type BuilderEntry } from './api';
import { BuilderCanvas } from './BuilderCanvas';
import { LIBRARY, isLibraryKind, libraryApi, libraryKey, libraryPath, type LibraryKind } from './library';
import { PublicationActions } from './PublicationActions';
import { VisualCanvas } from './VisualCanvas';
import styles from './Builder.module.css';

const ignore = () => {};
const inUse = (kind: string, key: string) => kind === 'page' ? `${builderPath}/${encodeURIComponent(key)}` : libraryPath('template', key);

/** Lists the pages that show a Saved section, so nobody changes it without knowing where it appears. */
function Uses({ kind, entryKey }: { kind: LibraryKind; entryKey: string }) {
  const uses = useQuery({ queryKey: [...libraryKey, kind, entryKey, 'used'], queryFn: ({ signal }) => libraryApi.used(kind, entryKey, signal) });
  return <Card title="Where it is used">
    {uses.error ? <ErrorState compact error={uses.error} onRetry={() => void uses.refetch()} /> : !uses.data ? <SectionSkeleton />
      : uses.data.note ? <p>{uses.data.note}</p> : !uses.data.used.length ? <p>Not used on any page or template.</p>
      : <ul>{uses.data.used.map(use => <li key={use.kind + use.key}>{use.in_bin ? `${use.name ?? use.key} (in the bin)` : <Link to={inUse(use.kind, use.key)}>{use.name ?? use.key}</Link>}</li>)}</ul>}
  </Card>;
}

/** Shows or edits one Saved section or template. */
function LibraryEntry({ kind, entryKey, editing }: { kind: LibraryKind; entryKey: string; editing: boolean }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [binning, setBinning] = useState(false);
  // An open editor keeps the version it started from; a later read must not replace unsaved work.
  const [opened, setOpened] = useState<BuilderEntry>();
  const record = useQuery({ queryKey: ['builder-entry', kind, entryKey], queryFn: ({ signal }) => builderApi.entryOf(kind, entryKey, signal), refetchOnMount: 'always', refetchOnWindowFocus: !editing, refetchOnReconnect: !editing });
  const entry = opened ?? (record.isFetchedAfterMount ? record.data : undefined);
  const version = entry?.draft?.version ?? entry?.live_version ?? 0;
  const stored = useQuery({
    queryKey: ['builder-content', kind, entryKey, version, entry?.draft?.hash], enabled: version > 0, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const result = await builderApi.versionOf(kind, entryKey, version, signal);
      if (entry?.draft && result.hash !== entry.draft.hash) throw new Error('The draft changed while opening. Reload the page to edit the latest save.');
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
  const head = <PageHead title={entry?.name ?? LIBRARY[kind].one}
    crumbs={[{ label: 'Pages', to: builderPath }, { label: LIBRARY[kind].many, to: libraryPath(kind) }, { label: editing ? 'Edit' : 'View' }]}
    actions={!editing && entry?.exists && <>
      {can('builder.publish') && <Button icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setBinning(true)}>Move to bin</Button>}
      {can('builder.edit') && <LinkButton variant="primary" icon={<Pencil size={16} aria-hidden="true" />} to={libraryPath(kind, entryKey) + '/edit'}>Edit</LinkButton>}
    </>} />;
  if (!opened && error) return <>{head}<ErrorState error={error} onRetry={retry} /></>;
  if (!entry || !content || (editing && !catalogue.data)) return <>{head}<SectionSkeleton /></>;
  if (!entry.exists) return <>{head}<Card><p>This entry does not exist or is in the bin.</p><LinkButton to={libraryPath(kind)}>Back to the library</LinkButton></Card></>;
  if (editing && catalogue.data) return <>{head}<BuilderCanvas entryKind={kind} pageKey={entryKey} pageName={entry.name} initial={content} marker={entry.draft_token}
    catalogue={catalogue.data} frameUrl={entry.editor_frame_url} pictureBase={entry.picture_base} canPublish={can('builder.publish')} canSaveTemplate={can('builder.edit')} /></>;
  return <>{head}
    <div className={styles.record}>
      {entry.editor_frame_url && version > 0 && <Card title="Preview" description={(entry.draft ? 'Draft' : 'Published') + ' · Version ' + version}>
        <VisualCanvas src={entry.editor_frame_url} device={window.innerWidth <= 760 ? 'phone' : 'desktop'} content={content} selected="" preview pageKey={entryKey} pageName={entry.name} onText={ignore} onSelect={ignore} onInsert={ignore} />
      </Card>}
      <Card title="Publication">
        <dl className={styles.summary}>
          <dt>Published version</dt><dd>{entry.live_version || 'Not published yet, so it can’t be chosen on a page'}</dd>
          <dt>Draft</dt><dd>{entry.draft ? 'Version ' + entry.draft.version : 'No open draft'}</dd>
        </dl>
        <PublicationActions kind={kind} pageKey={entryKey} entry={entry} canEdit={can('builder.edit')} canPublish={can('builder.publish')} />
      </Card>
      <Uses kind={kind} entryKey={entryKey} />
    </div>
    <ConfirmDialog open={binning} tone="danger" title={`Move ${entry.name} to the bin?`} message="You can restore it from the bin. One that a page still shows is kept."
      confirmLabel="Move to bin" busy={bin.isPending} onCancel={() => setBinning(false)} onConfirm={() => { if (!bin.isPending) bin.mutate(); }} />
  </>;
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
