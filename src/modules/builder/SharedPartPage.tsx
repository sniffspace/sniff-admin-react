import { useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Send } from 'lucide-react';
import { Button, LinkButton } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath, type BuilderEntry } from './api';
import { PublicationActions } from './PublicationActions';
import { BuilderCanvas } from './BuilderCanvas';
import { StudioFacts, StudioMessage, StudioOpening, StudioView } from './StudioView';
import { VersionHistory } from './VersionHistory';
import { VisualCanvas, type CanvasDevice } from './VisualCanvas';
import type { BuilderContent } from './layers';
import { startingDevice } from './viewport';
import studio from './Studio.module.css';
import styles from './DesignTools.module.css';

type Part = 'header' | 'footer';
const ignore = () => {};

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
  const [device, setDevice] = useState<CanvasDevice>(startingDevice);
  const [member, setMember] = useState(false);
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

  if (!opened && editing && record && entry.isSuccess && doc && specs.data && !error) setOpened(record);
  if (!opened && entry.error) return <StudioMessage back={builderPath} title={name} editing={editing}><ErrorState error={entry.error} onRetry={retry} /></StudioMessage>;
  if (!opened && error) return <StudioMessage back={builderPath} title={name} editing={editing}><ErrorState error={error} onRetry={retry} /></StudioMessage>;
  if (!record || !doc || (editing && !specs.data)) return <StudioOpening back={builderPath} title={name} editing={editing} />;
  if (editing) return <BuilderCanvas
    pictureBase={record.picture_base} canPublish={can('builder.publish')} canSaveTemplate={can('builder.edit')}
    key={key} defaultNotice={source.data?.notice} alreadyLive={record.live_version > 0}
    initial={doc} marker={record.draft_token} pageKey={key} pageName={name}
    sharedPart={part} catalogue={specs.data!} frameUrl={record.editor_frame_url}
  />;

  const live = record.live_version > 0;
  return <StudioView back={builderPath} title={name}
    status={draft ? 'Draft waiting' : live ? 'Published' : 'Original design'} tone={draft ? 'unsaved' : live ? 'live' : 'quiet'}
    versions={draft ? { draft: Boolean(selectedDraft), live: live ? 'Published' : 'Original', choose: next => setShowLive(!next) } : undefined}
    device={device} choose={setDevice}
    actions={<>
      {draft && can('builder.publish') && <Button icon={<Send size={16} aria-hidden="true" />} loading={publish.isPending} onClick={() => {
        publish.reset();
        setShowLive(false);
        setConfirmation({ token: record.draft_token, version: draft.version });
      }}>Publish {part}</Button>}
      {can('builder.edit') && <LinkButton to={path + '/edit'} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>Edit {part}</LinkButton>}
    </>}
    tabs={[
      { key: 'about', label: 'Overview', body: <div className={studio.details}>
        <label className={styles.field}>Preview as
          <select value={member ? 'member' : 'guest'} onChange={event => setMember(event.target.value === 'member')}>
            <option value="guest">Signed-out visitor</option><option value="member">Signed-in member</option>
          </select>
        </label>
        <StudioFacts facts={[
          { name: 'What visitors see', value: live ? 'Version ' + record.live_version : 'Original design', detail: `This ${part} is on every page of the site.` },
          { name: 'Draft', value: draft ? 'Version ' + draft.version : 'No draft', detail: draft ? 'Only admins can see it until it is published.' : `Choose Edit ${part} to start one.` },
        ]} />
        <PublicationActions kind="shared_part" pageKey={key} entry={record} canEdit={can('builder.edit')} canPublish={can('builder.publish')} />
      </div> },
      { key: 'history', label: 'History', body: <VersionHistory kind="shared_part" pageKey={key} entry={{ ...record, name }} canEdit={can('builder.edit')} sharedPart={part} /> },
    ]}
    notices={publish.error && <p className={studio.problem} role="alert">{publish.error.message}</p>}>
    <VisualCanvas src={record.editor_frame_url ?? ''} device={device} content={{ ...doc, notice: doc.notice ?? source.data?.notice }} selected="" preview
      pageKey={key} pageName={name} sharedPart={part} previewSignedIn={member} onText={ignore} onSelect={ignore} onInsert={ignore} />
    <ConfirmDialog open={!!confirmation} title={'Publish ' + part + '?'}
      message={'Version ' + confirmation?.version + ' will replace the current ' + part + ' across the site.'}
      confirmLabel={'Publish ' + part} busy={publish.isPending} onCancel={() => setConfirmation(null)}
      onConfirm={() => {
        if (publishing.current || !confirmation) return;
        publishing.current = true;
        publish.mutate(confirmation.token);
      }} />
  </StudioView>;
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
