import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useLocation, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  FileText,
  History,
  ListChecks,
  Monitor,
  Pencil,
  RotateCcw,
  Send,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import {RevisionHistory} from '../builder/RevisionHistory';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { formatNumber } from '@/lib/format';
import { messageOf } from '@/lib/http';
import { Timestamp } from '@/components/common/Timestamp';
import { APP_PAGE_STATUS, appPageKeys, appPagesApi } from './api';
import { cleanHtml } from './richHtml';
import { PageCanvas } from './PageCanvas';
import { AppFrame } from './AppFrame';
import { currentOf, fieldPictureUrl, pictureSrc, startOf } from './pageParts';
import type { Device } from './pageParts';
import type { AppPage, AppPageChange, AppPageField } from './api';
import styles from './AppPages.module.css';
import builder from './PageBuilder.module.css';

/* Pages - one page's own screen (owner, 8 Dec 2026). It opens on the app's own page in a frame (owner:
   the preview must be the page exactly as the app shows it), as it is now or with the saved draft,
   with the changes waiting and the history one tab away. Where the admin server does not know the
   app's address, the page is drawn by the admin instead, section by section. */

type Tab = 'content' | 'changes' | 'history';
/** Which words the page's content shows: what the app shows now, or what it will show after publishing. */
type Mode = 'now' | 'draft';

/** What happened to an entry of a list, said after its name. */
const CHANGE_WORD = { added: 'added', removed: 'removed', moved: 'moved' } as const;

const changesWord = (count: number) =>
  `${formatNumber(count)} ${count === 1 ? 'change' : 'changes'}`;

/**
 * One side of a change: words, a picture, or a section's switch.
 *
 * @param {{ change: AppPageChange, side: 'from' | 'to' }} props - The change and which side to show.
 * @returns {JSX.Element} The value as the app would show it.
 */
function ChangeValue({ change, side }: { change: AppPageChange; side: 'from' | 'to' }) {
  const value = change[side];
  const className = side === 'from' ? styles.from : styles.to;
  // An entry that was added has nothing before it; one that was removed has nothing after.
  if ((change.change === 'added' && side === 'from') || (change.change === 'removed' && side === 'to')) return <p className={`${className} text-muted`}>{side === 'from' ? '(not there)' : '(removed)'}</p>;
  if (change.kind === 'switch') return <p className={className}>{value ? 'Shown' : 'Hidden'}</p>;
  if (change.kind === 'picture') {
    const url = side === 'from' ? change.from_url : change.to_url;
    return url ? (
      <img
        className={styles.thumb}
        src={url}
        alt={`${change.label}, ${side === 'from' ? 'shown now' : 'after publishing'}`}
        loading="lazy"
      />
    ) : (
      <p className={className}>{String(value)}</p>
    );
  }
  if (value === '') return <p className={`${className} text-muted`}>(empty)</p>;
  if (change.format === 'html') {
    // The server stores only cleaned HTML; it is cleaned again before the browser draws it, so nothing in it can run.
    return (
      <div
        className={`${className} ${styles.rich}`}
        dangerouslySetInnerHTML={{ __html: cleanHtml(String(value)) }}
      />
    );
  }
  return <p className={className}>{String(value)}</p>;
}

/**
 * What publishing the draft changes in the app, old to new, in page order.
 *
 * @param {{ changes: AppPageChange[] }} props - The changes the API listed.
 * @returns {JSX.Element} The list.
 */
function ChangeList({ changes }: { changes: AppPageChange[] }) {
  return (
    <>
      <p className={styles.changeHead} aria-hidden="true">
        <span>Part of the page</span>
        <span>
          <span>In the app now</span>
          <span />
          <span>After publishing</span>
        </span>
      </p>
      <ol className={styles.changes}>
        {changes.map((change, at) => (
          <li key={`${change.path}:${at}`} className={styles.change}>
            <div className={styles.changeWhere}>
              <strong>
                {change.label}
                {change.change && change.change !== 'changed' ? ` (${CHANGE_WORD[change.change]})` : ''}
              </strong>
              <span>{[change.section, change.group].filter(Boolean).join(' › ')}</span>
            </div>
            <div className={styles.fromTo}>
              <ChangeValue change={change} side="from" />
              <ArrowRight className={styles.arrow} size={16} aria-label="becomes" />
              <ChangeValue change={change} side="to" />
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

/** One page: its words section by section (now, or with the draft), the changes to publish and the versions to restore. */
export default function AppPageDetailPage() {
  const params = useParams();
  const key = params.key ?? '';
  const valid = /^[a-z0-9_]{1,64}$/.test(key);
  const cache = useQueryClient();
  const { can } = useAuth();
  const canEdit = can('pages.edit');
  const record = useQuery({
    queryKey: appPageKeys.one(key),
    queryFn: ({ signal }) => appPagesApi.one(key, signal),
    enabled: valid,
  });
  const [confirm, setConfirm] = useState<null | 'publish' | 'discard' | { version: number }>(null);
  const location = useLocation();
  const [tab, setTab] = useState<Tab | null>(location.state?.showDraftPreview === true ? 'content' : null);
  const [mode, setMode] = useState<Mode>('draft');
  const [device, setDevice] = useState<Device>('computer');
  const tabsId = useId();
  const loaded = record.data;
  const live = useMemo(() => (loaded ? currentOf(loaded) : {}), [loaded]);
  const drafted = useMemo(() => (loaded ? startOf(loaded) : {}), [loaded]);
  const base = loaded?.picture_base ?? null;
  const pictureUrl = useCallback((name: unknown, field?: AppPageField) => (field ? fieldPictureUrl(field, name, base, {}) : pictureSrc(base, name)), [base]);

  useEffect(() => {
    document.title = `${record.data?.name || 'Page'} · Pages · SniffSpace Admin`;
  }, [record.data?.name]);

  const done = async () => {
    setConfirm(null);
    await cache.invalidateQueries({ queryKey: appPageKeys.all });
  };
  const publish = useMutation({
    mutationFn: (page: AppPage) => appPagesApi.publish(page.key, page.draft_token),
    onSuccess: async (result) => {
      await done();
      toast.success(
        `Version ${formatNumber(result.version)} published`,
        'The app shows them the next time the page is opened.',
      );
    },
    onError: async (error) => {
      setConfirm(null);
      toast.error('Not published', messageOf(error));
      await cache.invalidateQueries({ queryKey: appPageKeys.one(key) });
    },
  });
  const discard = useMutation({
    mutationFn: (page: AppPage) => appPagesApi.discard(page.key, page.draft_token),
    onSuccess: async () => {
      await done();
      toast.success('Draft discarded', 'The app keeps showing what it shows now.');
    },
    onError: (error) => toast.error('The draft was not discarded', messageOf(error)),
  });
  const restore = useMutation({
    mutationFn: ({ page, version }: { page: AppPage; version: number }) =>
      appPagesApi.restore(page.key, page.draft_token, version),
    onSuccess: async (result, { version }) => {
      await done();
      const leftOut = result.left_out
        ? ` ${changesWord(result.left_out)} no longer fit the page and ${result.left_out === 1 ? 'was' : 'were'} left out.`
        : '';
      toast.success(
        `A draft was made from ${version ? `version ${formatNumber(version)}` : 'the original words'}`,
        `Check it, then publish it.${leftOut}`,
      );
    },
    onError: (error) => toast.error('Nothing was restored', messageOf(error)),
  });

  const crumbs = [
    { label: 'Marketing' },
    { label: 'Pages', to: '/marketing/pages' },
    { label: record.data?.name || (valid ? key : 'Not found') },
  ];
  if (!valid)
    return (
      <>
        <PageHead title="Page" crumbs={crumbs} />
        <ErrorState error={new Error('That page is not one the Page manager looks after.')} />
      </>
    );
  if (record.error)
    return (
      <>
        <PageHead title="Page" crumbs={crumbs} />
        <ErrorState error={record.error} onRetry={() => void record.refetch()} />
      </>
    );
  if (!record.data)
    return (
      <>
        <PageHead title="Page" crumbs={crumbs} />
        <PawLoader layout="page" label="Opening the page…" />
      </>
    );

  const page = record.data;
  // Before the table exists the page opens to read only: nothing that would only fail is offered.
  const canChange = canEdit && page.table_ready !== false;
  const status = APP_PAGE_STATUS[page.status];
  const busy = publish.isPending || discard.isPending || restore.isPending;
  const editPath = `/marketing/pages/${page.key}/edit`;
  const restoreVersion = confirm && typeof confirm === 'object' ? confirm.version : null;
  // A draft waiting opens on its changes, the step before publishing; otherwise on the page's words.
  const tabs: { key: Tab; label: string; icon: LucideIcon; count?: number }[] = [
    { key: 'content', label: 'Page content', icon: FileText },
    ...(page.draft
      ? [
          {
            key: 'changes' as const,
            label: 'Changes to publish',
            icon: ListChecks,
            count: page.changes.length,
          },
        ]
      : []),
    { key: 'history', label: 'History', icon: History, count: page.history.length },
  ];
  const shownTab: Tab =
    tab && tabs.some((t) => t.key === tab) ? tab : page.draft ? 'changes' : 'content';
  const shownMode: Mode = page.draft ? mode : 'now';
  const links = page.preview;
  const withDraft = shownMode === 'draft' && Boolean(links?.draft_url);
  // The app's own page: with the saved draft, or as the app shows it now; null when its address is unknown.
  const appSrc = links?.app_url ? (withDraft && links.draft_url ? links.draft_url : links.app_url) : null;
  const frameTitle = `${page.name} ${withDraft ? 'with the draft' : 'as the app shows it now'}, on a ${device === 'computer' ? 'computer' : 'phone'}`;
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
    const target = tabs[next];
    if (!target) return;
    setTab(target.key);
    document.getElementById(`${tabsId}-${target.key}`)?.focus();
  };

  return (
    <>
      <PageHead
        title={page.name}
        subtitle={
          links?.app_url ? (
            <>
              {page.group} ·{' '}
              <a className={styles.pathLink} href={links.app_url} target="_blank" rel="noopener noreferrer" title="Open the page in the app (a new tab)">
                {page.path}
              </a>
            </>
          ) : (
            `${page.group} · ${page.path}`
          )
        }
        crumbs={crumbs}
        aside={
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
        }
        actions={
          canChange ? (
            page.draft ? (
              <>
                <Button
                  variant="dangerQuiet"
                  icon={<Trash2 size={16} aria-hidden="true" />}
                  disabled={busy}
                  onClick={() => setConfirm('discard')}
                >
                  Discard draft
                </Button>
                <LinkButton
                  to={editPath}
                  variant="secondary"
                  icon={<Pencil size={16} aria-hidden="true" />}
                >
                  Edit draft
                </LinkButton>
                <Button
                  variant="primary"
                  icon={<Send size={16} aria-hidden="true" />}
                  loading={publish.isPending}
                  onClick={() => setConfirm('publish')}
                >
                  Publish
                </Button>
              </>
            ) : (
              <LinkButton
                to={editPath}
                variant="primary"
                icon={<Pencil size={16} aria-hidden="true" />}
              >
                Edit page
              </LinkButton>
            )
          ) : undefined
        }
      />
      {page.table_ready === false ? (
        <p className={styles.notice} role="status">
          Changes can’t be saved yet: the Page manager’s table is not set up on this database. This
          page opens to read only. Ask a developer to run
          sniff-node/scripts/page-builder-tables-2026-12-09.sql.
        </p>
      ) : null}
      {page.live && page.live.stale_count > 0 ? (
        <p className={styles.notice} role="status">
          The page file changed after version {formatNumber(page.live.version)} was published, so{' '}
          {changesWord(page.live.stale_count)} no longer{' '}
          {page.live.stale_count === 1 ? 'fits' : 'fit'} and the app shows the file’s own words
          there. Open the editor to see them.
        </p>
      ) : null}
      {page.draft && page.draft.stale_count > 0 ? (
        <p className={styles.notice} role="status">
          The page file changed after this draft was saved, so {changesWord(page.draft.stale_count)}{' '}
          no longer {page.draft.stale_count === 1 ? 'fits' : 'fit'}. Edit the draft, check the
          marked fields and save it again before publishing.
        </p>
      ) : null}

      <dl className={styles.summary}>
        <div className={styles.tile}>
          <dt>In the app now</dt>
          <dd>
            <strong>
              {page.live ? `Version ${formatNumber(page.live.version)}` : 'The original words'}
            </strong>
            <span>
              {page.live
                ? <>Published <Timestamp wall value={page.live.published_date} /> by {page.live.published_by_name || 'an admin'}</>
                : 'As the app was released'}
            </span>
          </dd>
        </div>
        <div className={`${styles.tile} ${page.draft ? styles.tileDraft : ''}`}>
          <dt>Draft</dt>
          <dd>
            <strong>
              {page.draft ? `${changesWord(page.changes.length)} to publish` : 'No draft'}
            </strong>
            <span>
              {page.draft
                ? <>Saved <Timestamp wall value={page.draft.updated_date} /> by {page.draft.updated_by_name || 'an admin'}{page.draft.note ? ' · “' + page.draft.note + '”' : ''}</>
                : canChange
                  ? 'Choose Edit page to start one. Nothing changes in the app until you publish.'
                  : 'Nothing is waiting to be published.'}
            </span>
          </dd>
        </div>
        <div className={styles.tile}>
          <dt>Address</dt>
          <dd>
            <strong className={styles.tileAddress}>{page.path}</strong>
            <span>On the website and in the app</span>
          </dd>
        </div>
      </dl>

      <div className={styles.tabs} role="tablist" aria-label="About this page">
        {tabs.map((t, index) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`${tabsId}-${t.key}`}
            aria-controls={`${tabsId}-panel`}
            aria-selected={shownTab === t.key}
            tabIndex={shownTab === t.key ? 0 : -1}
            onClick={() => setTab(t.key)}
            onKeyDown={(event) => onTabKey(event, index)}
          >
            <t.icon size={16} aria-hidden="true" />
            {t.label}
            {t.count !== undefined ? <span>{formatNumber(t.count)}</span> : null}
          </button>
        ))}
      </div>

      <div id={`${tabsId}-panel`} role="tabpanel" aria-labelledby={`${tabsId}-${shownTab}`}>
        {shownTab === 'content' ? (
          <>
            <div className={`${styles.previewBar} ${styles.previewTools}`}>
              {page.draft ? (
                <div className={styles.previewGroup}>
                  <span className={styles.previewLabel} id={`${tabsId}-mode`}>
                    Show
                  </span>
                  <div className={styles.segment} role="group" aria-labelledby={`${tabsId}-mode`}>
                    <button type="button" aria-pressed={shownMode === 'draft'} onClick={() => setMode('draft')}>
                      With the draft
                    </button>
                    <button type="button" aria-pressed={shownMode === 'now'} onClick={() => setMode('now')}>
                      In the app now
                    </button>
                  </div>
                </div>
              ) : null}
              <div className={styles.previewGroup}>
                <span className={styles.previewLabel} id={`${tabsId}-device`}>
                  Show it on
                </span>
                <div className={builder.device} role="group" aria-labelledby={`${tabsId}-device`}>
                  <button type="button" aria-pressed={device === 'computer'} onClick={() => setDevice('computer')}>
                    <Monitor size={16} aria-hidden="true" /> Computer
                  </button>
                  <button type="button" aria-pressed={device === 'phone'} onClick={() => setDevice('phone')}>
                    <Smartphone size={16} aria-hidden="true" /> Phone
                  </button>
                </div>
              </div>
              <span className={styles.previewHint}>
                {page.wording_only ? 'Only the displayed text is editable here. Forms and live results keep their existing behaviour.' : appSrc
                  ? withDraft
                    ? 'The app’s own page with the saved draft. Only the Page manager can open it until you publish.'
                    : 'The app’s own page, exactly as it shows it today.'
                  : shownMode === 'draft'
                    ? 'A preview: the parts the draft changes are marked with a bar on their left. The app shows them only after you publish.'
                    : 'What the app shows today.'}
              </span>
            </div>
            {appSrc ? (
              <AppFrame src={appSrc} device={device} title={frameTitle} tag={withDraft ? 'Draft' : undefined} />
            ) : (
              <>
                {links ? (
                  <p className={styles.notice} role="status">
                    This is the admin’s drawing of the page. To see the app’s own page here, set FRONTEND_BASE_URL on the admin server to the app’s address.
                  </p>
                ) : null}
                <div className={builder.viewStage}>
                  <PageCanvas page={page} values={shownMode === 'draft' ? drafted : live} compare={shownMode === 'draft' ? live : undefined} device={device} pictureUrl={pictureUrl} />
                </div>
              </>
            )}
          </>
        ) : null}

        {shownTab === 'changes' && page.draft ? (
          <Card
            title="Changes to publish"
            description="What the app shows now, and what it will show once you publish. Publishing shows them in the app the next time the page is opened."
          >
            {page.changes.length ? (
              <ChangeList changes={page.changes} />
            ) : (
              <p className="text-muted">This draft changes nothing the app shows now.</p>
            )}
          </Card>
        ) : null}

        {shownTab === 'history' ? (
          <Card
            title="History"
            description="Every version that was published. Restoring one makes a draft from it; the app changes only when you publish."
          >
            {can('builder.view')&&<RevisionHistory pageKey={page.key} name={page.name} native={page} src={page.preview?.app_url}/>}
            <ul className={styles.history}>
              {page.history.map((row) => (
                <li key={row.version} className={styles.historyRow}>
                  <span className={styles.historyText}>
                    <strong>
                      Version {formatNumber(row.version)}{' '}
                      {row.state === 'published' ? <Badge tone="success">Live now</Badge> : null}
                    </strong>
                    <span>
                      <Timestamp wall value={row.published_date} /> · {row.published_by_name || 'An admin'}{' '}
                      · {changesWord(row.edit_count)}
                      {row.note ? ` · ${row.note}` : ''}
                    </span>
                  </span>
                  {canChange && row.state === 'archived' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<RotateCcw size={16} aria-hidden="true" />}
                      disabled={busy}
                      onClick={() => setConfirm({ version: row.version })}
                    >
                      Restore
                    </Button>
                  ) : null}
                </li>
              ))}
              <li className={styles.historyRow}>
                <span className={styles.historyText}>
                  <strong>The original words</strong>
                  <span>What the app was released with</span>
                </span>
                {canChange && page.status !== 'original' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<RotateCcw size={16} aria-hidden="true" />}
                    disabled={busy}
                    onClick={() => setConfirm({ version: 0 })}
                  >
                    Restore
                  </Button>
                ) : null}
              </li>
            </ul>
          </Card>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirm === 'publish'}
        title={`Publish “${page.name}”?`}
        message={`${page.changes.length ? `${changesWord(page.changes.length)} will show in the app the next time the page is opened.` : 'This draft changes nothing the app shows now.'} What the app shows now is kept in the history, so it can be restored.`}
        confirmLabel="Publish"
        busy={publish.isPending}
        onConfirm={() => publish.mutate(page)}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'discard'}
        title="Discard the draft?"
        message={`The draft’s ${changesWord(page.draft?.edit_count ?? 0)} are thrown away. The app keeps showing what it shows now.`}
        confirmLabel="Discard draft"
        tone="danger"
        busy={discard.isPending}
        onConfirm={() => discard.mutate(page)}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={restoreVersion !== null}
        title={
          restoreVersion
            ? `Restore version ${formatNumber(restoreVersion)}?`
            : 'Restore the original words?'
        }
        message={`${page.draft ? 'This replaces the draft that is waiting' : 'This makes a draft'} with ${restoreVersion ? `the words of version ${formatNumber(restoreVersion)}` : 'the words the app was released with'}. Nothing changes in the app until you publish it.`}
        confirmLabel="Make the draft"
        busy={restore.isPending}
        onConfirm={() => {
          if (restoreVersion !== null) restore.mutate({ page, version: restoreVersion });
        }}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}
