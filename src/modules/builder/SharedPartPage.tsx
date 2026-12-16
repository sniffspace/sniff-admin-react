import { useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, FilePenLine, Globe2, Monitor, Smartphone } from 'lucide-react';
import { Button, Card, LinkButton, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState, SectionSkeleton } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath, type BuilderEntry } from './api';
import { PublicationActions } from './PublicationActions';
import { BuilderCanvas } from './BuilderCanvas';
import type { BuilderContent } from './layers';
import { SiteContentSummary } from './SiteContentSummary';
import styles from './SharedPart.module.css';

type Part = 'header' | 'footer';

/**
 * Renders an audience-specific summary without starting the visitor iframe.
 * @param props - The part being inspected and the selected revision.
 * @returns The header or footer links shown for a particular device and sign-in state.
 */
function MenuPreview({ part, document }: { part: Part; document: BuilderContent }) {
  const [member, setMember] = useState(false);
  const [phone, setPhone] = useState(false);
  return <section className={styles.preview} aria-label="Menu preview">
    <div className={styles.previewBar}>
      <h2><Eye size={18} aria-hidden="true" />Menu preview</h2>
      <div className={styles.choicesBar} role="group" aria-label="Preview device">
        <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}><Monitor size={16} aria-hidden="true" />Desktop</button>
        <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}><Smartphone size={16} aria-hidden="true" />Phone</button>
      </div>
      <label>Preview menu as<select value={member ? 'member' : 'guest'} onChange={event => setMember(event.target.value === 'member')}>
        <option value="guest">Signed-out visitor</option><option value="member">Signed-in member</option>
      </select></label>
    </div>
    <SiteContentSummary part={part} document={document} member={member} phone={phone} />
  </section>;
}

/**
 * Loads one shared part, keeping visitor and draft revisions separate during review and publication.
 * @param props - The validated site part and route mode.
 * @returns The editor or the read-only publication and preview controls.
 */
function SitePart({ part, editing }: { part: Part; editing: boolean }) {
  const key = part === 'footer' ? 'site_footer' : 'site_header';
  const path = builderPath + '/site/' + part;
  const name = part === 'header' ? 'Header' : 'Footer';
  const { can } = useAuth();
  const cache = useQueryClient();
  const [showLive, setShowLive] = useState(false);
  const [confirmation, setConfirmation] = useState<{ token: string; version: number } | null>(null);
  const publishing = useRef(false);
  const [opened, setOpened] = useState<BuilderEntry>();
  const entry = useQuery({
    queryKey: ['builder-entry', 'shared_part', key],
    queryFn: ({ signal }) => builderApi.shared(key, signal),
    refetchOnWindowFocus: !editing,
    refetchOnMount: editing ? 'always' : true,
    refetchOnReconnect: !editing,
  });
  const record = opened ?? (!editing || entry.isFetchedAfterMount ? entry.data : undefined);
  const draft = record?.draft;
  const selectedDraft = draft && (editing || !showLive) ? draft : null;
  const version = selectedDraft?.version || record?.live_version || 0;
  const stored = useQuery({
    queryKey: ['site-part-document', key, version, selectedDraft?.hash],
    queryFn: async ({ signal }) => {
      const result = await builderApi.sharedVersion(key, version, signal);
      if (selectedDraft && result.hash !== selectedDraft.hash)
        throw new Error('The draft changed. Reload the page to open the latest version.');
      return result.content;
    },
    enabled: version > 0,
    refetchOnWindowFocus: !editing,
  });
  const needsSource = Boolean(record) && (!version || (stored.isSuccess &&
    (!stored.data.navigation || (part === 'header' && !stored.data.notice) || (editing && part === 'footer' && !stored.data.footer_settings))));
  const source = useQuery({
    queryKey: ['site-menu-source'],
    queryFn: ({ signal }) => builderApi.menus(signal),
    enabled: needsSource,
    staleTime: 60000,
    refetchOnWindowFocus: !editing,
  });
  const specs = useQuery({
    queryKey: ['builder-catalogue'],
    queryFn: ({ signal }) => builderApi.catalogue(signal),
    enabled: editing,
    refetchOnWindowFocus: false,
  });
  const publish = useMutation({
    mutationFn: (token: string) => builderApi.publishShared(key, token),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['builder-entry', 'shared_part', key] }),
        cache.invalidateQueries({ queryKey: ['builder-canvas-parts'] }),
      ]);
      setShowLive(false);
      toast.success(name + ' published');
    },
    onSettled: () => {
      publishing.current = false;
      setConfirmation(null);
    },
  });

  const error = stored.error || (needsSource && source.error) || (editing && specs.error);
  const navigation = stored.data?.navigation ?? source.data?.[key];
  const doc: BuilderContent | undefined = (stored.data || !version) && navigation && (!needsSource || source.data)
    ? { ...(stored.data ?? { sections: [] }), navigation,
      ...(part === 'header' && !stored.data?.notice && source.data?.notice ? { notice: source.data.notice } : {}),
      ...(part === 'footer' && !stored.data?.footer_settings && source.data?.footer_settings ? { footer_settings: source.data.footer_settings } : {}),
    } : undefined;

  /**
   * Reloads changed version metadata alongside the failed resource.
   * @returns Nothing.
   */
  function retry() {
    void entry.refetch();
    if (stored.error) void stored.refetch();
    if (needsSource && source.error) void source.refetch();
    if (editing && specs.error) void specs.refetch();
  }

  const head = <PageHead title={editing ? 'Edit ' + part : name}
    crumbs={[{ label: 'Pages', to: builderPath }, { label: name, to: editing ? path : undefined }]}
    subtitle={editing ? 'Select an item on the canvas or in the design panel. Save a private draft before publishing across the site.' : undefined}
    actions={!editing && can('builder.edit') && record && <LinkButton className={styles.editButton} to={path + '/edit'} variant="primary" icon={<FilePenLine size={16} />}>Edit {part}</LinkButton>}
  />;
  if (!opened && editing && record && entry.isSuccess && doc && specs.data && !error) setOpened(record);
  if (!opened && entry.error) return <>{head}<ErrorState error={entry.error} onRetry={retry} /></>;
  if (!record) return <>{head}<SectionSkeleton /></>;
  if (editing) return <div className={styles.editor}>
    {head}
    {!opened && error ? <ErrorState error={error} onRetry={retry} /> : doc && specs.data ? (
      <BuilderCanvas
        pictureBase={record.picture_base} canPublish={can('builder.publish')} canSaveTemplate={can('builder.edit')}
        key={key} defaultNotice={source.data?.notice}
        initial={doc} marker={record.draft_token} pageKey={key} pageName={'site ' + part}
        sharedPart={part} catalogue={specs.data} frameUrl={record.editor_frame_url}
      />
    ) : <SectionSkeleton />}
  </div>;

  return <>
    {head}
    <div className={styles.overview}>
      <Card title="Publication">
        <div className={styles.publication}>
          <div className={styles.choicesBar} role="group" aria-label="Version to preview">
            <button type="button" aria-pressed={!selectedDraft} onClick={() => setShowLive(true)}>
              <Globe2 size={16} aria-hidden="true" />{record.live_version ? 'Published version ' + record.live_version : 'Original site design'}
            </button>
            {draft && <button type="button" aria-pressed={!!selectedDraft} onClick={() => setShowLive(false)}>
              <FilePenLine size={16} aria-hidden="true" />Draft version {draft.version}
            </button>}
          </div>
          <p>{selectedDraft
            ? 'This draft is private. Publishing updates the ' + part + ' across the site.'
            : 'Visitors see this ' + part + ' across the site.'}</p>
          {selectedDraft && can('builder.publish') && doc && !error && <Button loading={publish.isPending} onClick={() => {
            publish.reset();
            setConfirmation({ token: record.draft_token, version: selectedDraft.version });
          }}>Publish {part}</Button>}
        </div>
        <PublicationActions kind="shared_part" pageKey={key} entry={record} canEdit={can('builder.edit')} canPublish={can('builder.publish')} />
        {publish.error && <p role="alert">{publish.error.message}</p>}
      </Card>
      {error ? <ErrorState error={error} onRetry={retry} /> : doc ? <MenuPreview part={part} document={{
        ...doc, notice: doc.notice ?? source.data?.notice,
      }} /> : <SectionSkeleton />}
    </div>
    <ConfirmDialog open={!!confirmation} title={'Publish ' + part + '?'}
      message={'Version ' + confirmation?.version + ' will replace the current ' + part + ' across the site.'}
      confirmLabel={'Publish ' + part} busy={publish.isPending} onCancel={() => setConfirmation(null)}
      onConfirm={() => {
        if (publishing.current || !confirmation) return;
        publishing.current = true;
        publish.mutate(confirmation.token);
      }} />
  </>;
}

/**
 * Protects the two site-wide editors and resets the preview on a route change.
 * @returns A permission-aware site part screen.
 */
export default function SharedPartPage() {
  const { part } = useParams();
  const { can } = useAuth();
  const editing = useLocation().pathname.endsWith('/edit') && can('builder.edit');
  if ((part !== 'header' && part !== 'footer') || !can('builder.view')) return <p>You need access to the site builder.</p>;
  return <SitePart key={part + String(editing)} part={part} editing={editing} />;
}
