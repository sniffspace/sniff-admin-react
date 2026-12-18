import { useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { ExternalLink, Link2, Pencil, Send } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState, SectionSkeleton } from '@/components/common/States';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, LinkButton } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath, type BuilderEntry } from './api';
import { PublicationActions } from './PublicationActions';
import { BuilderCanvas } from './BuilderCanvas';
import { StudioFacts, StudioMessage, StudioOpening, StudioView } from './StudioView';
import { VersionHistory } from './VersionHistory';
import { VisualCanvas, type CanvasDevice } from './VisualCanvas';
import { startingDevice } from './viewport';
import { publicationMessage } from './layers';
import type { AppPageList } from '../app-pages/api';
import AppPageDetailPage from '../app-pages/AppPageDetailPage';
import AppPageEditPage from '../app-pages/AppPageEditPage';
import studio from './Studio.module.css';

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
  const [device, setDevice] = useState<CanvasDevice>(startingDevice);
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
  const upcoming = entry?.scheduled?.[0];
  const version = (showLive ? entry?.live_version : entry?.draft?.version) ?? (entry?.live_version || upcoming?.version || 0);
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
    return editing ? <AppPageEditPage key={key} /> : <AppPageDetailPage key={key} />;
  }
  const place = { back: builderPath, title: entry?.name, editing };
  if (!current && record.error) return <StudioMessage {...place}><ErrorState error={record.error} onRetry={() => void record.refetch()} /></StudioMessage>;
  if (!entry) return <StudioOpening {...place} />;
  if (entry.in_bin) return <StudioMessage {...place} editing={false}><p>This page is in Trash. Restore it from Pages to open it again.</p></StudioMessage>;
  const editPath = builderPath + '/' + encodeURIComponent(key) + '/edit';
  const failed = document.error ?? (editing ? catalogue.error : null);
  const retry = () => {
    if (document.error) void document.refetch();
    if (catalogue.error) void catalogue.refetch();
  };
  if (editing) {
    if (!canEdit) return <StudioMessage {...place} editing={false}><p>Your account can view this page, not edit it.</p><LinkButton to={builderPath + '/' + encodeURIComponent(key)}>View page</LinkButton></StudioMessage>;
    if (!version) return <StudioMessage {...place}><BuilderDraftStarter pageKey={key} /></StudioMessage>;
    if (!current && failed) return <StudioMessage {...place}><ErrorState error={failed} onRetry={retry} /></StudioMessage>;
    if (!document.data || !catalogue.data) return <StudioOpening {...place} />;
    return <BuilderCanvas key={key} initial={document.data} pageKey={key} marker={entry.draft_token} pageName={entry.name}
      canPublish={canPublish} canSaveTemplate={canEdit} publicUrl={entry.public_url} alreadyLive={entry.live_version > 0 && entry.serve_from_builder} pictureBase={entry.picture_base}
      catalogue={catalogue.data} frameUrl={entry.editor_frame_url} />;
  }

  const live = entry.live_version > 0;
  const isDraft = Boolean(entry.draft) && entry.draft?.version === version;
  return <StudioView back={builderPath} title={entry.name}
    status={entry.draft ? live ? 'Draft waiting' : 'Not published yet' : upcoming ? 'Scheduled' : live ? 'Published' : 'Empty page'} tone={entry.draft ? 'unsaved' : live ? 'live' : 'quiet'}
    versions={entry.draft && live ? { draft: isDraft, live: 'Published', choose: next => { if (!next) setApproval(null); setLiveKey(next ? null : key); } } : undefined}
    device={device} choose={setDevice}
    quick={live && entry.serve_from_builder && entry.public_url && <a className={studio.iconButton} href={entry.public_url} target="_blank" rel="noopener noreferrer"
      aria-label="View live page" title="View live page (opens a new tab)"><ExternalLink size={18} aria-hidden="true" /></a>}
    actions={<>
      {entry.draft && canPublish && <Button loading={confirming && document.isFetching && !document.data} disabled={publish.isPending}
        icon={<Send size={16} aria-hidden="true" />} onClick={() => {
          setLiveKey(null);
          setApproval({ key, token: entry.draft_token });
          if (document.error && !showLive) void document.refetch();
        }}>Publish draft</Button>}
      {canEdit && <LinkButton to={editPath} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>Edit page</LinkButton>}
    </>}
    tabs={[
      { key: 'about', label: 'Overview', body: <div className={studio.details}>
        <StudioFacts facts={[
          { name: 'What visitors see', value: live ? 'Version ' + entry.live_version : 'Nothing yet',
            detail: live ? entry.serve_from_builder ? undefined : 'This address still opens the app’s own screen.' : 'Publish the page to put it on the site.' },
          { name: 'Draft', value: entry.draft ? 'Version ' + entry.draft.version : 'No draft', detail: entry.draft ? 'Only admins can see it until it is published.' : 'Choose Edit page to start one.' },
          { name: 'Address', value: live && entry.serve_from_builder && entry.public_url
            ? <a href={entry.public_url} target="_blank" rel="noopener noreferrer">{entry.address}</a> : entry.address },
        ]} />
        <PublicationActions kind="page" pageKey={key} entry={entry} canEdit={canEdit} canPublish={canPublish} />
        {entry.draft && <div className={studio.stack}>
          {preview?.key === key && preview.token === entry.draft_token
            ? <a className={studio.linkRow} href={preview.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />Open the draft in a new tab</a>
            : <Button icon={<Link2 size={16} aria-hidden="true" />} loading={makePreview.isPending} disabled={publish.isPending} onClick={() => makePreview.mutate()}>Get a preview link</Button>}
          <p>Anyone with the link can see this draft for an hour.</p>
          {makePreview.error && <p className={studio.problem} role="alert">{makePreview.error.message}</p>}
        </div>}
      </div> },
      { key: 'history', label: 'History', body: <VersionHistory key={key} kind="page" pageKey={key} entry={entry} canEdit={canEdit} /> },
    ]}
    notices={<>
      {publish.error && <p className={studio.problem} role="alert">{publish.error.message}</p>}
      {reviewing && !confirming && <p className={studio.problem} role="alert">The draft changed. Review the latest version before publishing.</p>}
    </>}>
    {document.error ? <ErrorState compact error={document.error} onRetry={retry} />
      : !version ? <p className={studio.hint}>This page has nothing on it yet.</p>
      : !entry.editor_frame_url && !document.data ? <p className={studio.hint}>Connect the visitor app to see the page here.</p>
      : !document.data ? <div className={studio.opening} role="status" aria-label="Opening preview"><SectionSkeleton /><SectionSkeleton /></div>
      : <VisualCanvas src={entry.editor_frame_url ?? ''} device={device} content={document.data} selected=""
          preview pageKey={key} pageName={entry.name} onText={ignorePreviewEdit} onSelect={ignorePreviewEdit} onInsert={ignorePreviewEdit} />}
    <ConfirmDialog open={confirming && isDraft && Boolean(document.data) && !document.error} title={'Publish ' + entry.name + '?'}
      message={publicationMessage(document.data, 'Visitors will see this draft when they open the page.')} confirmLabel="Publish"
      busy={publish.isPending} onCancel={() => setApproval(null)}
      onConfirm={() => { if (confirming && !publish.isPending) publish.mutate(approval); }} />
  </StudioView>;
}

/** Restarts an empty draft after the page's only draft was discarded. */
function BuilderDraftStarter({ pageKey }: { pageKey: string }) {
  const cache = useQueryClient();
  const start = useMutation({
    mutationFn: () => builderApi.save(pageKey, 'none', { sections: [] }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['builder-entry', pageKey] }),
  });
  return <>
    <p>This page has no open draft.</p>
    <Button variant="primary" loading={start.isPending} onClick={() => start.mutate()}>Start draft</Button>
    {start.error && <p className={studio.problem} role="alert">{start.error.message}</p>}
  </>;
}
