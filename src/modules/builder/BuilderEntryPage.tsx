import { Fragment, useMemo, useState } from 'react';
import { Timestamp } from '@/components/common/Timestamp';
import { useLocation, useParams } from 'react-router';
import { Pencil, Send } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState, SectionSkeleton } from '@/components/common/States';
import { VisualCanvas } from './VisualCanvas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, LinkButton, PageHead } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath, type BuilderEntry } from './api';
import {RevisionHistory} from './RevisionHistory';
import { BuilderCanvas } from './BuilderCanvas';
import { publicationMessage } from './layers';
import type { AppPageList } from '../app-pages/api';
import AppPageDetailPage from '../app-pages/AppPageDetailPage';
import AppPageEditPage from '../app-pages/AppPageEditPage';
import styles from './Builder.module.css';

/**
 * Keeps view-only preview messages independent of draft editing.
 *
 * @returns Nothing.
 */
function ignorePreviewEdit() {}

/**
 * Opens a page and its current revision for viewing, editing, preview or publication.
 *
 * @returns The chosen page, its loading state or an actionable error.
 */
export default function BuilderEntryPage() {
  const { key = '' } = useParams();
  const editing = /\/edit\/?$/i.test(useLocation().pathname);
  const { can } = useAuth();
  const cache = useQueryClient();
  // A freshly loaded Pages list already identifies the editor. A native page can open
  // independently when the separate block catalogue is unavailable.
  const native = useMemo(() => {
    const lists = cache.getQueryCache().findAll({ queryKey: ['app-pages', 'list'] })
      .filter(query => !query.state.isInvalidated && Date.now() - query.state.dataUpdatedAt < 60_000)
      .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
    for (const list of lists) {
      const page = (list.state.data as AppPageList | undefined)?.rows.find(row => row.key === key);
      if (page) return page.editor === 'native' && !page.in_bin;
    }
    return false;
  }, [cache, key]);
  const [preview, setPreview] = useState<{ url: string; token: string; key: string } | null>(null);
  const [liveKey, setLiveKey] = useState<string | null>(null);
  const [approval, setApproval] = useState<{ key: string; token: string } | null>(null);
  const [previewDevice] = useState<'phone' | 'desktop'>(() => window.innerWidth <= 760 ? 'phone' : 'desktop');
  const record = useQuery({
    queryKey: ['builder-entry', key, editing ? 'edit' : 'view'],
    queryFn: ({ signal }) => builderApi.entry(key, signal),
    enabled: !native && can('builder.view'),
    refetchOnWindowFocus: !editing,
    refetchOnMount: 'always',
    refetchOnReconnect: !editing,
  });
  // An editor holds its initial document until it closes. Never seed it from a previous visit.
  const [opened, setOpened] = useState<{ key: string; entry: BuilderEntry }>();
  const current = editing && opened?.key === key ? opened.entry : undefined;
  if (opened && !current) setOpened(undefined);
  const entry = current ?? (record.isFetchedAfterMount ? record.data : undefined);
  const reviewing = approval?.key === key && !editing;
  const confirming = reviewing && approval.token === entry?.draft_token && Boolean(entry?.draft);
  const showLive = !editing && liveKey === key && Boolean(entry?.live_version);
  const version = (showLive ? entry?.live_version : entry?.draft?.version) ?? entry?.live_version ?? 0;
  const available = Boolean(!native && can('builder.view') && entry?.exists && !entry.in_bin && entry.content_type === 'blocks');
  const editorReady = available && editing && can('builder.edit') && Boolean(version);
  const document = useQuery({
    queryKey: ['builder-content', key, version, entry?.draft_token, entry?.draft?.hash],
    enabled: editorReady || Boolean(available && !editing && (entry?.editor_frame_url || confirming) && version),
    queryFn: async ({ signal }) => {
      const stored = await builderApi.version(key, version, signal);
      if (version === entry?.draft?.version && stored.hash !== entry.draft.hash) throw new Error('The draft changed while opening. Reload the page to edit the latest save.');
      return stored.content;
    }, refetchOnWindowFocus: false, retry: false,
  });
  const catalogue = useQuery({ queryKey: ['builder-catalogue'], queryFn: ({ signal }) => builderApi.catalogue(signal), enabled: editorReady, staleTime: 300000 });
  // Once the canvas opens, later query updates must not remount it with another version.
  if (!current && record.isSuccess && editorReady && entry && document.isSuccess && catalogue.isSuccess) setOpened({ key, entry });
  const publish = useMutation({
    mutationFn: (approved: { key: string; token: string }) => builderApi.publish(approved.key, approved.token),
    onSettled: () => setApproval(null),
    onSuccess: async (data, approved) => {
      setPreview(null);
      setApproval(null);
      await Promise.all([cache.invalidateQueries({ queryKey: ['builder-entry', approved.key] }), cache.invalidateQueries({ queryKey: ['builder-pages'] }),cache.invalidateQueries({queryKey:['app-pages']})]);
      toast.success(`Version ${data.version} published`);
    },
  });
  const makePreview = useMutation({
    mutationFn: async () => {
      const result = await builderApi.preview(key);
      if (!result.preview_url) throw new Error('The app address must be configured before a preview can open.');
      const url = new URL(result.preview_url);
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error('The preview address is invalid.');
      return { url: url.href, token: entry!.draft_token, key };
    },
    onSuccess: setPreview,
  });
  const canEdit = can('builder.edit');
  const canPublish = can('builder.publish');
  if (native || !can('builder.view') || (entry && (!entry.exists || entry.content_type !== 'blocks'))) {
    return editing ? <AppPageEditPage /> : <AppPageDetailPage />;
  }
  const inBin = entry?.in_bin;
  const editPath = builderPath + '/' + encodeURIComponent(key) + '/edit';
  const pageActions = entry?.exists && !editing && !inBin && <>
    {entry.draft && canPublish && (
      <Button loading={confirming && document.isFetching && !document.data} disabled={publish.isPending}
        icon={<Send size={16} aria-hidden="true" />} onClick={() => {
          setLiveKey(null);
          setApproval({ key, token: entry.draft_token });
          if (document.error && !showLive) void document.refetch();
        }}>
        Publish draft
      </Button>
    )}
    {canEdit && (
      <LinkButton to={editPath} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>Edit page</LinkButton>
    )}
  </>;
  const retry = () => {
    if (document.error) void document.refetch();
    if (catalogue.error) void catalogue.refetch();
  };

  let body;
  if (record.isPending || (!record.isFetchedAfterMount && record.isFetching)) {
    body = <div role="status" aria-label="Opening page"><SectionSkeleton /></div>;
  } else if ((!current && record.error) || !entry) {
    body = <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  } else if (inBin || (editing && !canEdit)) {
    body = <Card>
      <p>{inBin ? 'This page is in the bin. Restore it from Pages to open it again.' : 'Your account can view this page.'}</p>
      <LinkButton to={builderPath}>Back to pages</LinkButton>
    </Card>;
  } else if (editing && !version) {
    body = <BuilderDraftStarter pageKey={key} />;
  } else if (editing) {
    body = !current && (document.error || catalogue.error) ? (
      <ErrorState error={document.error || catalogue.error} onRetry={retry} />
    ) : document.data && catalogue.data ? (
      <BuilderCanvas key={key} initial={document.data} pageKey={key} marker={entry.draft_token} pageName={entry.name}
        canPublish={canPublish} canSaveTemplate={canEdit} publicUrl={entry.public_url} alreadyLive={entry.live_version > 0 && entry.serve_from_builder} pictureBase={entry.picture_base}
        catalogue={catalogue.data} frameUrl={entry.editor_frame_url} />
    ) : <div role="status" aria-label="Opening editor"><SectionSkeleton /></div>;
  } else {
    const isDraft = entry.draft?.version === version;
    body = <div className={styles.record}>
      {entry.editor_frame_url && version > 0 && (
        <Card title="Page preview" description={(isDraft ? 'Draft' : 'Published') + ' · Version ' + version}
          actions={entry.draft && entry.live_version > 0 && (
            <div className={styles.devices} role="group" aria-label="Preview version">
              <button type="button" aria-pressed={isDraft} onClick={() => setLiveKey(null)}>Draft</button>
              <button type="button" aria-pressed={!isDraft} onClick={() => { setApproval(null); setLiveKey(key); }}>Published</button>
            </div>
          )}
        >
          {document.error ? <ErrorState compact error={document.error} onRetry={retry} />
            : !document.data ? <div role="status" aria-label="Opening preview"><SectionSkeleton /></div>
            : <VisualCanvas src={entry.editor_frame_url} device={previewDevice} content={document.data} selected=""
                preview pageKey={key} pageName={entry.name} onText={ignorePreviewEdit} onSelect={ignorePreviewEdit}
                onInsert={ignorePreviewEdit} />}
        </Card>
      )}
      <Card title="Publication">
        <dl className={styles.summary}>
          <dt>Address</dt><dd>{entry.address}</dd>
          <dt>Published version</dt><dd>{entry.live_version || 'Unpublished'}</dd>
          <dt>Draft</dt><dd>{entry.draft ? 'Version ' + entry.draft.version : 'No open draft'}</dd>
          {entry.scheduled.map(s => <Fragment key={s.version}>
            <dt>Scheduled version {s.version}</dt><dd><Timestamp wall value={s.publish_at} /> (Sydney time)</dd>
          </Fragment>)}
        </dl>
        {!entry.serve_from_builder && <p>This address still uses the existing app screen.</p>}
        <div className={styles.bar}>
          {entry.live_version > 0 && entry.serve_from_builder && entry.public_url && (
            <a href={entry.public_url} target="_blank" rel="noopener noreferrer">View live page</a>
          )}
          {entry.draft && (
            <Button loading={makePreview.isPending} disabled={publish.isPending} onClick={() => makePreview.mutate()}>
              Prepare preview
            </Button>
          )}
          {preview?.key === key && preview.token === entry.draft_token && (
            <a href={preview.url} target="_blank" rel="noopener noreferrer">Open draft preview</a>
          )}
        </div>
        {makePreview.error && <p className={styles.error} role="alert">{makePreview.error.message}</p>}
        <RevisionHistory key={key} pageKey={key} name={entry.name} src={entry.editor_frame_url} />
      </Card>
      {reviewing && !confirming && <p role="alert">The draft changed. Review the latest version before publishing.</p>}
      {confirming && !entry.editor_frame_url && document.error && <ErrorState compact error={document.error} onRetry={retry} />}
      <ConfirmDialog open={confirming && isDraft && Boolean(document.data) && !document.error} title={'Publish ' + entry.name + '?'}
        message={publicationMessage(document.data, 'Visitors will see this draft when they open the page.')} confirmLabel="Publish"
        busy={publish.isPending} onCancel={() => setApproval(null)}
        onConfirm={() => { if (confirming && !publish.isPending) publish.mutate(approval); }} />
    </div>;
  }
  return <>
    <PageHead title={entry?.name || 'Page builder'} actions={pageActions}
      crumbs={[{ label: 'Marketing' }, { label: 'Pages', to: builderPath }, { label: editing ? 'Edit page' : 'View page' }]} />
    {publish.error && <p className={styles.error} role="alert">{publish.error.message}</p>}
    {body}
  </>;
}

/** Restarts an empty draft after the page's only draft was discarded. */
function BuilderDraftStarter({ pageKey }: { pageKey: string }) {
  const cache = useQueryClient();
  const start = useMutation({
    mutationFn: () => builderApi.save(pageKey, 'none', { sections: [] }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['builder-entry', pageKey] }),
  });
  return <Card title="No open draft"><Button loading={start.isPending} onClick={() => start.mutate()}>Start draft</Button>
    {start.error && <p role="alert">{start.error.message}</p>}</Card>;
}
