import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Eye, EyeOff, FileText, ImageOff, Pencil, Trash2 } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { Lightbox } from '@/components/common/Lightbox';
import { PawLoader } from '@/components/common/PawLoader';
import { ReadMore } from '@/components/common/ReadMore';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { formatDay, formatNumber, formatWallClock } from '@/lib/format';
import { messageOf } from '@/lib/http';
import { webAddress } from '@/lib/webAddress';
import { toDisplayText } from '@/lib/stored-text';
import { mediaApi, mediaKeys, mediaStatus } from './api';
import type { MediaItem } from './api';
import styles from './Media.module.css';

/**
 * A stored "YYYY-MM-DD HH:mm:ss" Sydney clock reading, shown exactly as stored.
 *
 * @param {string | null} value - The stored time, or null when there is none.
 * @returns {string} "05/10/2026, 2:05 pm", or "—".
 */
const wallTime = (value: string | null): string => (value ? formatWallClock(`${value.replace(' ', 'T')}Z`) : '—');

/**
 * The record's facts as a definition list: a label above each value, two to a row.
 *
 * @param {{ facts: [string, ReactNode][] }} props - Each fact's label and value.
 * @returns {JSX.Element} The list.
 */
function Facts({ facts }: { facts: [string, ReactNode][] }) {
  return (
    <dl className={styles.facts}>
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Where the app's "Read" button goes, as a link the admin can open.
 *
 * @param {{ item: MediaItem }} props - The media item.
 * @returns {JSX.Element} The link, or a plain note when the item opens nothing.
 */
function Opens({ item }: { item: MediaItem }) {
  if (!item.url) return <span className="text-muted">{item.media_type === 'pdf' ? 'No PDF uploaded yet, so the app shows no Read button' : 'No link, so the app shows no Read button'}</span>;
  const label = item.media_type === 'pdf' ? item.pdf_name || 'The PDF' : item.url;
  const href = webAddress(item.url);
  // Only an http or https address becomes a link; anything else stored is shown as plain text.
  if (!href) return <span className={styles.opens}>{label}</span>;
  return (
    <a className={styles.opens} href={href} target="_blank" rel="noopener noreferrer">
      {item.media_type === 'pdf' ? <FileText size={16} aria-hidden="true" /> : <ExternalLink size={16} aria-hidden="true" />}
      <span>{label}</span>
    </a>
  );
}

/** A media item's own page: what the app's News room shows, and the item's actions. */
export default function MediaDetailPage() {
  const params = useParams();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { can } = useAuth();
  const canEdit = can('media.edit');
  const record = useQuery({ queryKey: mediaKeys.one(id), queryFn: ({ signal }) => mediaApi.one(id, signal), enabled: valid });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);

  useEffect(() => {
    document.title = `${record.data?.name || `Media item #${params.id ?? ''}`} · Media · SniffSpace Admin`;
  }, [record.data?.name, params.id]);

  const status = useMutation({
    mutationFn: (item: MediaItem) => mediaApi.setStatus(item.id, !item.enabled),
    onSuccess: async (_data, item) => {
      await cache.invalidateQueries({ queryKey: mediaKeys.all });
      toast.success(item.enabled ? 'Hidden from the app' : 'Shown in the app');
    },
    onError: (error) => toast.error('The item was not changed', messageOf(error)),
  });
  const remove = useMutation({
    mutationFn: (item: MediaItem) => mediaApi.remove(item.id),
    onSuccess: async () => {
      setConfirmDelete(false);
      await cache.invalidateQueries({ queryKey: mediaKeys.all });
      toast.success('Media item deleted');
      void navigate('/marketing/media', { replace: true });
    },
    onError: (error) => toast.error('The item was not deleted', messageOf(error)),
  });

  const crumbs = [{ label: 'Marketing' }, { label: 'Media', to: '/marketing/media' }, { label: valid ? `#${id}` : 'Not found' }];
  if (!valid) return (<><PageHead title="Media item" crumbs={crumbs} /><ErrorState error={new Error('That media item does not exist.')} /></>);
  if (record.error) return (<><PageHead title="Media item" crumbs={crumbs} /><ErrorState error={record.error} onRetry={() => void record.refetch()} /></>);
  if (!record.data) return (<><PageHead title="Media item" crumbs={crumbs} /><PawLoader layout="page" label="Opening the media item…" /></>);

  const item = record.data;
  const state = mediaStatus(item);
  const description = toDisplayText(item.description);
  return (
    <>
      <PageHead
        title={item.name || `Media item #${item.id}`}
        subtitle={`Media item #${item.id} · ${item.media_type === 'pdf' ? 'PDF' : 'Article link'}`}
        crumbs={crumbs}
        aside={<Badge tone={state.tone} dot>{state.label}</Badge>}
        actions={
          canEdit ? (
            <>
              <LinkButton to={`/marketing/media/${item.id}/edit`} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>
                Edit
              </LinkButton>
              <Button variant="secondary" icon={item.enabled ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />} loading={status.isPending} onClick={() => status.mutate(item)}>
                {item.enabled ? 'Hide from the app' : 'Show in the app'}
              </Button>
              <Button variant="dangerQuiet" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            </>
          ) : undefined
        }
      />
      {!item.enabled ? <p className={styles.notice} role="status">Hidden: the app’s News room page does not show this item until it is shown again.</p> : null}
      <div className={styles.layout}>
        <div className={styles.stack}>
          <Card title="Item details" description="The app’s News room card shows the picture, the title, the publish date and a Read button.">
            <Facts
              facts={[
                ['Title', item.name || '—'],
                ['Publish date', formatDay(item.publish_date)],
                ['Read opens', <Opens key="opens" item={item} />],
                ['Kind', item.media_type === 'pdf' ? 'PDF file' : 'Article link'],
                ['Sort order', `${formatNumber(item.sort_order)} (higher shows first)`],
                ['Shown in the app', <Badge key="status" tone={state.tone} dot>{state.label}</Badge>],
                ['Added', wallTime(item.created)],
                ['Last changed', wallTime(item.updated)],
              ]}
            />
          </Card>
          <Card title="Description" description="Kept with the item. The app’s News room card does not show it.">
            {description ? <ReadMore className={styles.description} text={description} /> : <p className="text-muted">No description.</p>}
            {item.description_has_markup ? <p className={styles.hint}>Stored with the old admin’s formatting; shown here as plain text.</p> : null}
          </Card>
        </div>
        <div className={styles.stack}>
          <Card title="Picture" description="Shown on the News room card.">
            {item.image_url ? (
              <button type="button" className={styles.pictureButton} aria-label={`Open the picture of ${item.name} larger`} onClick={() => setViewer(0)}>
                <img className={styles.picture} src={item.image_url} alt={item.image_alt || item.name} />
              </button>
            ) : (
              <div className={styles.pictureEmpty}>
                <ImageOff size={24} aria-hidden="true" />
                <span>No picture yet</span>
              </div>
            )}
            <Facts
              facts={[
                ['File', item.image_name || '—'],
                ['Picture title', item.image_title || <span key="t" className="text-muted">Not set: the title is used</span>],
                ['Picture description', item.image_alt || <span key="a" className="text-muted">Not set: the title is used</span>],
              ]}
            />
          </Card>
        </div>
      </div>
      <Lightbox images={item.image_url ? [item.image_url] : []} index={viewer} title={item.name} onIndex={setViewer} onClose={() => setViewer(null)} />
      <ConfirmDialog
        open={confirmDelete}
        title={`Delete “${item.name}”?`}
        message="This removes the item from the app’s News room page for good. Its picture and PDF files stay on the server."
        confirmLabel="Delete item"
        tone="danger"
        typeToConfirm="DELETE"
        busy={remove.isPending}
        onConfirm={() => remove.mutate(item)}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
