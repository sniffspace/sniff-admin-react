import { useCallback, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Pencil, Send, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { Timestamp } from '@/components/common/Timestamp';
import { Button, LinkButton } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { formatNumber } from '@/lib/format';
import { messageOf } from '@/lib/http';
import { builderPath } from '../builder/api';
import { EditorNotice } from '../builder/EditorNotices';
import { RevisionHistory } from '../builder/RevisionHistory';
import { startingDevice } from '../builder/viewport';
import { StudioFacts, StudioMessage, StudioOpening, StudioVersions, StudioView, type StudioTab } from '../builder/StudioView';
import { appPageKeys, appPagesApi, type AppPage, type AppPageField } from './api';
import { AppFrame } from './AppFrame';
import { ChangeList } from './ChangeList';
import { PageCanvas } from './PageCanvas';
import { currentOf, fieldPictureUrl, pictureSrc, startOf, type Device } from './pageParts';
import studio from '../builder/Studio.module.css';

/* Pages - one original page to look at (owner, 8 Dec 2026: the preview must be the page exactly as the app
   shows it). The page fills the screen, as it is now or with the saved draft, with the changes waiting and
   the versions beside it. Where the admin server does not know the app's address, the admin draws the page. */

const changesWord = (count: number) => `${formatNumber(count)} ${count === 1 ? 'change' : 'changes'}`;

/** One original page: the page itself, its state, the changes to publish and the versions to restore. */
export default function AppPageDetailPage() {
  const key = useParams().key ?? '';
  const valid = /^[a-z0-9_]{1,64}$/.test(key);
  const cache = useQueryClient();
  const { can } = useAuth();
  const record = useQuery({ queryKey: appPageKeys.one(key), queryFn: ({ signal }) => appPagesApi.one(key, signal), enabled: valid });
  const [confirm, setConfirm] = useState<null | 'publish' | 'discard' | { version: number }>(null);
  const [previewVersion, setPreviewVersion] = useState<number | null>(null);
  const [showLive, setShowLive] = useState(false);
  const [device, setDevice] = useState<Device>(startingDevice);
  const page = record.data;
  const live = useMemo(() => (page ? currentOf(page) : {}), [page]);
  const drafted = useMemo(() => (page ? startOf(page) : {}), [page]);
  const base = page?.picture_base ?? null;
  const pictureUrl = useCallback((name: unknown, field?: AppPageField) => (field ? fieldPictureUrl(field, name, base, {}) : pictureSrc(base, name)), [base]);

  const done = async () => {
    setConfirm(null);
    await cache.invalidateQueries({ queryKey: appPageKeys.all });
  };
  const publish = useMutation({
    mutationFn: (draft: AppPage) => appPagesApi.publish(draft.key, draft.draft_token),
    onSuccess: async result => {
      await done();
      setShowLive(false);
      toast.success(`Version ${formatNumber(result.version)} published`, 'The app shows it the next time the page is opened.');
    },
    onError: async error => {
      setConfirm(null);
      toast.error('Not published', messageOf(error));
      await cache.invalidateQueries({ queryKey: appPageKeys.one(key) });
    },
  });
  const discard = useMutation({
    mutationFn: (draft: AppPage) => appPagesApi.discard(draft.key, draft.draft_token),
    onSuccess: async () => {
      await done();
      toast.success('Draft discarded', 'The app keeps showing what it shows now.');
    },
    onError: error => toast.error('The draft was not discarded', messageOf(error)),
  });
  const restore = useMutation({
    mutationFn: ({ from, version }: { from: AppPage; version: number }) => appPagesApi.restore(from.key, from.draft_token, version),
    onSuccess: async (result, { version }) => {
      await done();
      const leftOut = result.left_out ? ` ${changesWord(result.left_out)} no longer fit the page and ${result.left_out === 1 ? 'was' : 'were'} left out.` : '';
      toast.success(`${version ? `Version ${formatNumber(version)}` : 'The original page'} restored as a draft`, `Check it, then publish it.${leftOut}`);
    },
    onError: error => toast.error('Nothing was restored', messageOf(error)),
  });

  if (!valid) return <StudioMessage back={builderPath}><ErrorState error={new Error('That page is not one the Page manager looks after.')} /></StudioMessage>;
  if (!page) return record.error ? <StudioMessage back={builderPath}><ErrorState error={record.error} onRetry={() => void record.refetch()} /></StudioMessage>
    : <StudioOpening back={builderPath} />;

  // Before the table exists the page opens to read only: nothing that would only fail is offered.
  const canChange = can('pages.edit') && page.table_ready !== false;
  const busy = publish.isPending || discard.isPending || restore.isPending;
  const chosen = confirm && typeof confirm === 'object' ? confirm.version : null;
  const withDraft = Boolean(page.draft) && !showLive;
  const links = page.preview;
  // The app's own page: with the saved draft, or as the app shows it now; null when its address is unknown.
  const address = links?.app_url ? (withDraft && links.draft_url ? links.draft_url : links.app_url) : null;

  const tabs: StudioTab[] = [
    { key: 'about', label: 'Overview', body: <div className={studio.details}>
      <StudioFacts facts={[
        { name: 'What visitors see', value: page.live ? `Version ${formatNumber(page.live.version)}` : 'The original page',
          detail: page.live ? <>Published <Timestamp wall value={page.live.published_date} /> by {page.live.published_by_name || 'an admin'}</> : 'As the app was released.' },
        { name: 'Draft', value: page.draft ? `${changesWord(page.changes.length)} to publish` : 'No draft',
          detail: page.draft ? <>Saved <Timestamp wall value={page.draft.updated_date} /> by {page.draft.updated_by_name || 'an admin'}{page.draft.note && ` · “${page.draft.note}”`}</>
            : canChange ? 'Choose Edit page to start one. Nothing changes in the app until you publish.' : 'Nothing is waiting to be published.' },
        { name: 'Address', value: links?.app_url ? <a href={links.app_url} target="_blank" rel="noopener noreferrer">{page.path}</a> : page.path, detail: 'On the website and in the app.' },
      ]} />
      {page.wording_only && <p>Only the displayed text can be changed here. Forms and live results keep working as they do now.</p>}
      {page.draft && canChange && <Button variant="dangerQuiet" icon={<Trash2 size={16} aria-hidden="true" />} disabled={busy} onClick={() => setConfirm('discard')}>Discard draft</Button>}
    </div> },
    ...(page.draft ? [{ key: 'changes', label: 'Changes', count: page.changes.length, body: page.changes.length ? <ChangeList changes={page.changes} />
      : <div className={studio.details}><p>This draft changes nothing the app shows now.</p></div> }] : []),
    { key: 'history', label: 'History', body: <div className={studio.details}>
      <RevisionHistory key={key + ':' + previewVersion} focusVersion={previewVersion} onDismiss={() => setPreviewVersion(null)}
        pageKey={page.key} name={page.name} native={page} src={links?.app_url} />
      <StudioVersions busy={busy} lines={[
        ...page.history.map(row => ({
          preview: () => setPreviewVersion(row.version), version: row.version, name: `Version ${formatNumber(row.version)}`, live: row.state === 'published',
          detail: <><Timestamp wall value={row.published_date} /> · {row.published_by_name || 'An admin'} · {changesWord(row.edit_count)}{row.note && ` · ${row.note}`}</>,
          restore: canChange && row.state === 'archived' ? () => setConfirm({ version: row.version }) : undefined,
        })),
        { preview: () => setPreviewVersion(0), version: 0, name: 'The original page', live: !page.live, detail: 'What the app was released with',
          restore: canChange && page.status !== 'original' ? () => setConfirm({ version: 0 }) : undefined },
      ]} />
    </div> },
  ];

  return <StudioView back={builderPath} title={page.name}
    status={page.draft ? 'Draft waiting' : page.live ? 'Published' : 'Original page'} tone={page.draft ? 'unsaved' : page.live ? 'live' : 'quiet'}
    versions={page.draft ? { draft: withDraft, live: page.live ? 'Published' : 'Original', choose: next => setShowLive(!next) } : undefined}
    device={device} choose={setDevice} tabs={tabs} first={page.draft && page.changes.length ? 'changes' : 'about'}
    quick={links?.app_url && <a className={studio.iconButton} href={links.app_url} target="_blank" rel="noopener noreferrer"
      aria-label="View live page" title="View live page (opens a new tab)"><ExternalLink size={18} aria-hidden="true" /></a>}
    actions={<>
      {page.draft && canChange && <Button icon={<Send size={16} aria-hidden="true" />} loading={publish.isPending} onClick={() => setConfirm('publish')}>Publish draft</Button>}
      {canChange && <LinkButton to={`${builderPath}/${page.key}/edit`} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>Edit page</LinkButton>}
    </>}
    notices={<>
      {page.table_ready === false && <EditorNotice tone="warning">Changes can’t be saved yet: the Page manager’s table is not set up on this database.
        This page opens to read only. Ask a developer to run sniff-node/scripts/page-builder-tables-2026-12-09.sql.</EditorNotice>}
      {page.live && page.live.stale_count > 0 && <EditorNotice tone="warning">The page file changed after version {formatNumber(page.live.version)} was published,
        so {changesWord(page.live.stale_count)} no longer {page.live.stale_count === 1 ? 'fits' : 'fit'} and the app shows the file’s own words there. Open the editor to see them.</EditorNotice>}
      {page.draft && page.draft.stale_count > 0 && <EditorNotice tone="warning">The page file changed after this draft was saved, so {changesWord(page.draft.stale_count)} no
        longer {page.draft.stale_count === 1 ? 'fits' : 'fit'}. Edit the draft, check the marked fields and save it again before publishing.</EditorNotice>}
    </>}>
    {address ? <AppFrame src={address} device={device} fill
      title={`${page.name} ${withDraft ? 'with the draft' : 'as the app shows it now'}, on a ${device === 'desktop' ? 'computer' : device}`} />
      : <>
        {links && <p className={studio.hint}>This is the admin’s drawing of the page. To see the app’s own page here, set FRONTEND_BASE_URL on the admin server to the app’s address.</p>}
        <div className={studio.drawn}>
          <PageCanvas page={page} values={withDraft ? drafted : live} compare={withDraft ? live : undefined} device={device} pictureUrl={pictureUrl} />
        </div>
      </>}
    <ConfirmDialog open={confirm === 'publish'} title={`Publish “${page.name}”?`} confirmLabel="Publish" busy={publish.isPending}
      message={`${page.changes.length ? `${changesWord(page.changes.length)} will show in the app the next time the page is opened.` : 'This draft changes nothing the app shows now.'} What the app shows now is kept in the history, so it can be restored.`}
      onConfirm={() => { if (!publish.isPending) publish.mutate(page); }} onCancel={() => setConfirm(null)} />
    <ConfirmDialog open={confirm === 'discard'} tone="danger" title="Discard the draft?" confirmLabel="Discard draft" busy={discard.isPending}
      message={`The draft’s ${changesWord(page.draft?.edit_count ?? 0)} are thrown away. The app keeps showing what it shows now.`}
      onConfirm={() => { if (!discard.isPending) discard.mutate(page); }} onCancel={() => setConfirm(null)} />
    <ConfirmDialog open={chosen !== null} title={chosen ? `Restore version ${formatNumber(chosen)}?` : 'Restore the original page?'} confirmLabel="Restore as draft" busy={restore.isPending}
      message={`${page.draft ? 'This replaces your open draft' : 'This makes a new draft'} with ${chosen ? `version ${formatNumber(chosen)}` : 'the page the app was released with'}. What visitors see does not change until you publish it.`}
      onConfirm={() => { if (chosen !== null && !restore.isPending) restore.mutate({ from: page, version: chosen }); }} onCancel={() => setConfirm(null)} />
  </StudioView>;
}
