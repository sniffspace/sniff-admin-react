import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState, SectionSkeleton } from '@/components/common/States';
import { Timestamp } from '@/components/common/Timestamp';
import { Button } from '@/components/ui';
import { toast } from '@/hooks/useToast';
import { builderApi, type BuilderEntry, type BuilderKind } from './api';
import { RevisionHistory } from './RevisionHistory';
import { StudioVersions } from './StudioView';
import { useRefreshVersions } from './useRefreshVersions';
import styles from './Studio.module.css';

interface Props {
  kind: BuilderKind;
  pageKey: string;
  entry: BuilderEntry;
  canEdit: boolean;
  sharedPart?: 'header' | 'footer';
}

/**
 * Lists the versions visitors have seen and makes a draft from an earlier one, so it can be checked
 * before it goes live again. The server restores no other kind of version.
 *
 * @param props - The page, its current versions and whether this admin may change it.
 * @returns The history for the side panel.
 */
export function VersionHistory({ kind, pageKey, entry, canEdit, sharedPart }: Props) {
  const refresh = useRefreshVersions();
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<number | null>(null);
  const [chosen, setChosen] = useState(0);
  const history = useQuery({ queryKey: ['builder-history', kind, pageKey, page], queryFn: ({ signal }) => builderApi.history(kind, pageKey, page, signal) });
  const restore = useMutation({
    mutationFn: (version: number) => builderApi.restore(kind, pageKey, entry.draft_token, version),
    onSuccess: async (_saved, version) => {
      await refresh();
      toast.success(`Version ${version} restored as a draft`, 'Check it, then publish it.');
    },
    onError: failure => { toast.error('Nothing was restored', failure.message); void refresh(); },
    onSettled: () => setChosen(0),
  });
  if (history.error) return <ErrorState compact error={history.error} onRetry={() => void history.refetch()} />;
  if (!history.data) return <div role="status" aria-label="Loading versions"><SectionSkeleton /></div>;
  const published = history.data.rows.filter(row => row.state === 'published');
  const more = history.data.total > page * 25;
  return <div className={styles.details}>
    {history.data.total > 0 && <RevisionHistory key={pageKey + ':' + page + ':' + preview} focusVersion={preview}
      initialPage={page} onDismiss={() => setPreview(null)} kind={kind} pageKey={pageKey} name={entry.name} src={entry.editor_frame_url} sharedPart={sharedPart} />}
    {published.length ? <StudioVersions busy={restore.isPending} lines={published.map(row => ({
      preview: () => setPreview(row.version), version: row.version, name: 'Version ' + row.version, live: row.is_live,
      detail: <>Published <Timestamp wall value={row.published_date ?? row.updated_date} /></>,
      restore: canEdit && !row.is_live ? () => setChosen(row.version) : undefined,
    }))} /> : <p>{page > 1 || more ? 'No published versions here.' : 'Nothing has been published yet. Each version appears here once visitors can see it.'}</p>}
    {(more || page > 1) && <div className={styles.pager}>
      <Button size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</Button>
      <Button size="sm" disabled={!more} onClick={() => setPage(page + 1)}>Older</Button>
    </div>}
    <ConfirmDialog open={chosen > 0} title={`Restore version ${chosen}?`} confirmLabel="Restore as draft" busy={restore.isPending}
      message={entry.draft ? `This replaces your open draft, version ${entry.draft.version}. What visitors see does not change until you publish it.`
        : 'This makes a new draft. What visitors see does not change until you publish it.'}
      onCancel={() => setChosen(0)} onConfirm={() => { if (!restore.isPending) restore.mutate(chosen); }} />
  </div>;
}
