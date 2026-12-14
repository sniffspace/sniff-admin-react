import { Fragment, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, LinkButton, PageHead } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath } from './api';
import {RevisionHistory} from './RevisionHistory';
import { BuilderCanvas } from './BuilderCanvas';
import AppPageDetailPage from '../app-pages/AppPageDetailPage';
import AppPageEditPage from '../app-pages/AppPageEditPage';
import styles from './Builder.module.css';

/** Opens a specific page and its current revision for viewing, editing, preview or publication. */
export default function BuilderEntryPage() {
  const { key = '' } = useParams();
  const editing = useLocation().pathname.endsWith('/edit');
  const { can } = useAuth();
  const cache = useQueryClient();
  const [preview, setPreview] = useState<{ url: string; token: string; key: string } | null>(null);
  const record = useQuery({
    queryKey: ['builder-entry', key, editing ? 'edit' : 'view'],
    queryFn: ({ signal }) => builderApi.entry(key, signal),
    enabled: can('builder.view'),
    refetchOnWindowFocus: !editing,
  });
  const entry = record.data;
  const version = entry?.draft?.version ?? entry?.live_version ?? 0;
  const document = useQuery({
    queryKey: ['builder-content', key, version, entry?.draft_token, entry?.draft?.hash],
    enabled: entry?.content_type === 'blocks' && editing && can('builder.edit') && Boolean(version),
    queryFn: async ({ signal }) => {
      const stored = await builderApi.version(key, version, signal);
      if (entry?.draft && stored.hash !== entry.draft.hash) throw new Error('The draft changed while opening. Reload the page to edit the latest save.');
      return stored.content;
    }, refetchOnWindowFocus: false, retry: false,
  });
  const catalogue = useQuery({ queryKey: ['builder-catalogue'], queryFn: ({ signal }) => builderApi.catalogue(signal), enabled: entry?.content_type === 'blocks' && editing && can('builder.edit'), staleTime: 300000 });
  const publish = useMutation({
    mutationFn: () => builderApi.publish(key, entry!.draft_token),
    onSuccess: async (data) => {
      setPreview(null);
      await Promise.all([cache.invalidateQueries({ queryKey: ['builder-entry', key] }), cache.invalidateQueries({ queryKey: ['builder-pages'] }),cache.invalidateQueries({queryKey:['app-pages']})]);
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
  const error = record.error || document.error || catalogue.error || publish.error || makePreview.error;
  if (!can('builder.view') || (entry && (!entry.exists || entry.content_type !== 'blocks'))) return editing ? <AppPageEditPage /> : <AppPageDetailPage />;
  let body;
  if (record.isPending) body = <p role="status">Opening page…</p>;
  else if (!entry?.exists || entry.content_type !== 'blocks') body = <p>This builder page could not be opened.</p>;
  else if (editing && !can('builder.edit')) body = <p>Your account can view this page.</p>;
  else if (editing && !version) body = <BuilderDraftStarter pageKey={key} />;
  else if (editing) body = document.data && catalogue.data
    ? <BuilderCanvas key={key} initial={document.data} pageKey={key} marker={entry.draft_token} pageName={entry.name} canPublish={can('builder.publish')} canSaveTemplate={can('builder.edit')} publicUrl={entry.public_url} pictureBase={entry.picture_base} catalogue={catalogue.data} frameUrl={entry.editor_frame_url} />
    : <p role="status">{error ? 'The editor could not open this revision.' : 'Opening editor…'}</p>;
  else body = <Card title="Publication"><dl className={styles.summary}>
    <dt>Address</dt><dd>{entry.address}</dd><dt>Published version</dt><dd>{entry.live_version || 'Unpublished'}</dd>
    <dt>Draft</dt><dd>{entry.draft ? `Version ${entry.draft.version}` : 'No open draft'}</dd>
    {entry.scheduled.map((s) => <Fragment key={s.version}><dt>Scheduled version {s.version}</dt><dd>{s.publish_at} (Sydney time)</dd></Fragment>)}
    </dl>{!entry.serve_from_builder && <p>This address is still served by the existing app screen.</p>}
    <div className={styles.bar}>
      {can('builder.edit') && <LinkButton to={`${builderPath}/${key}/edit`}>Edit page</LinkButton>}
      {entry.live_version > 0 && entry.serve_from_builder && entry.public_url && <a href={entry.public_url} target="_blank" rel="noopener noreferrer">View live page</a>}
      {entry.draft && <Button variant="secondary" loading={makePreview.isPending} onClick={() => makePreview.mutate()}>Prepare preview</Button>}
      {entry.draft && can('builder.publish') && <Button loading={publish.isPending} onClick={() => publish.mutate()}>Publish draft</Button>}
      {preview?.key === key && preview.token === entry.draft_token && <a href={preview.url} target="_blank" rel="noopener noreferrer">Open draft preview</a>}
    </div>{can('builder.view')&&<RevisionHistory pageKey={key} name={entry.name} src={entry.editor_frame_url}/>}</Card>;
  return <>
    <PageHead title={entry?.name || 'Page builder'} crumbs={[{ label: 'Marketing' }, { label: 'Pages', to: builderPath }, { label: editing ? 'Edit page' : 'View page' }]} />
    {error && <p role="alert">{error.message} <Link to={builderPath}>Back to pages</Link></p>}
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
