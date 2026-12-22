import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, ImageOff, Pencil, Plus, Trash2 } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Card, LinkButton, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { formatDay } from '@/lib/format';
import { messageOf } from '@/lib/http';
import { webAddress } from '@/lib/webAddress';
import { MEDIA_STATUS, mediaApi, mediaKeys, mediaStatus } from './api';
import type { MediaItem } from './api';
import styles from './Media.module.css';

const TABLE = { sortable: ['id', 'name', 'publish_date', 'sort_order', 'enabled'] as const, defaultSort: 'id', defaultOrder: 'desc' as const, filterKeys: ['status'] as const };
const FILTERS: FilterDef[] = [{ key: 'status', label: 'Shown in the app', type: 'select', options: [{ value: 'enabled', label: 'Shown' }, { value: 'disabled', label: 'Hidden' }] }];

/** Media (the old admin's newsroom): the press items on the app's "News room" page. */
export default function MediaPage() {
  useEffect(() => {
    document.title = 'Media · SniffSpace Admin';
  }, []);
  const { can } = useAuth();
  const canEdit = can('media.edit');
  const cache = useQueryClient();
  const table = useServerTable(TABLE);
  const list = useQuery({ queryKey: mediaKeys.list(table.key), queryFn: ({ signal }) => mediaApi.list(table.queryParams, signal), placeholderData: keepPreviousData });
  const [toDelete, setToDelete] = useState<MediaItem | null>(null);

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
      setToDelete(null);
      await cache.invalidateQueries({ queryKey: mediaKeys.all });
      toast.success('Media item deleted');
    },
    onError: (error) => toast.error('The item was not deleted', messageOf(error)),
  });

  /* Every row opens the item's own page, as in the other modules; Edit is one step further. */
  const open = (item: MediaItem) => `/marketing/media/${item.id}`;
  const columns: ColumnDef<MediaItem>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '80px' },
    {
      key: 'name',
      label: 'Title',
      sortable: true,
      render: (item) => (
        <span className={styles.titleCell}>
          {item.image_url ? <img className={styles.thumb} src={item.image_url} alt="" loading="lazy" /> : <span className={styles.thumbEmpty}><ImageOff size={18} aria-hidden="true" /></span>}
          <Link to={open(item)}>{item.name}</Link>
        </span>
      ),
    },
    { key: 'media_type', label: 'Kind', width: '130px', render: (item) => <Badge tone="neutral">{item.media_type === 'pdf' ? 'PDF' : 'Article link'}</Badge> },
    {
      key: 'url',
      label: 'Opens',
      // Only an http or https address becomes a link; anything else stored is shown as plain text.
      render: (item) => (webAddress(item.url) ? <a href={webAddress(item.url)!} target="_blank" rel="noopener noreferrer">{item.media_type === 'pdf' ? item.pdf_name || 'PDF' : item.url}</a> : item.url ? <span>{item.media_type === 'pdf' ? item.pdf_name || 'PDF' : item.url}</span> : <span className="text-muted">—</span>),
    },
    { key: 'publish_date', label: 'Published', sortable: true, width: '130px', render: (item) => (item.publish_date ? formatDay(item.publish_date) : <span className="text-muted">—</span>) },
    { key: 'sort_order', label: 'Sort order', sortable: true, width: '120px', align: 'right' },
    { key: 'enabled', label: 'Status', sortable: true, width: '120px', render: (item) => <Badge tone={mediaStatus(item).tone} dot>{mediaStatus(item).label}</Badge> },
  ];
  const actions: RowActionDef<MediaItem>[] = canEdit
    ? [
        { key: 'view', label: 'View media item', icon: <Eye size={16} aria-hidden="true" />, to: open },
        { key: 'edit', label: 'Edit media item', icon: <Pencil size={16} aria-hidden="true" />, to: (item) => `${open(item)}/edit` },
        { key: 'hide', label: 'Hide from the app', icon: <EyeOff size={16} aria-hidden="true" />, show: (item) => item.enabled, onSelect: (item) => status.mutate(item) },
        { key: 'show', label: 'Show in the app', icon: <Eye size={16} aria-hidden="true" />, show: (item) => !item.enabled, onSelect: (item) => status.mutate(item) },
        { key: 'delete', label: 'Delete media item', icon: <Trash2 size={16} aria-hidden="true" />, tone: 'danger', onSelect: (item) => setToDelete(item) },
      ]
    : [{ key: 'view', label: 'View media item', icon: <Eye size={16} aria-hidden="true" />, to: open }];

  return (
    <>
      <PageHead
        title="Media"
        subtitle="The press items on the app’s News room page."
        crumbs={[{ label: 'Marketing' }, { label: 'Media' }]}
        actions={canEdit ? <LinkButton to="/marketing/media/new" variant="primary" icon={<Plus size={17} aria-hidden="true" />}>Add media item</LinkButton> : undefined}
      />
      <div className={styles.filters}>
        <FilterPanel
          search={<SearchInput value={table.search} onChange={table.setSearch} label="Search media" placeholder="Title or ID" />}
          filters={FILTERS}
          values={table.params.filters}
          onChange={table.setFilter}
          onClear={table.clearFilters}
          activeCount={table.activeFilterCount}
          aside={<RowLegend items={Object.values(MEDIA_STATUS)} />}
        />
      </div>
      <Card flush>
        <ServerTable<MediaItem>
          columns={columns}
          result={list.data}
          isLoading={list.isPending}
          isFetching={list.isFetching}
          error={list.error}
          onRetry={() => void list.refetch()}
          sortBy={table.params.sort}
          sortOrder={table.params.order}
          onSort={table.sort}
          onPage={table.setPage}
          onPerPage={table.setPerPage}
          rowActions={actions}
          rowTone={(item) => mediaStatus(item).tone}
          emptyTitle="No media items yet"
          emptyMessage="Add the first press item with “Add media item”."
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={() => {
            table.clearFilters();
            table.setSearch('');
          }}
        />
      </Card>
      <ConfirmDialog
        open={Boolean(toDelete)}
        title={toDelete ? `Delete “${toDelete.name}”?` : 'Delete?'}
        message="This removes the item from the app’s News room page for good. Its picture and PDF files stay on the server."
        confirmLabel="Delete item"
        tone="danger"
        typeToConfirm="DELETE"
        busy={remove.isPending}
        onConfirm={() => {
          if (toDelete) remove.mutate(toDelete);
        }}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
