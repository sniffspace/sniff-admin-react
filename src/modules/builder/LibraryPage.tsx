import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Button, Card, Field, PageHead, inputClassName } from '@/components/ui';
import { FilterPanel } from '@/components/common/FilterPanel';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { Timestamp } from '@/components/common/Timestamp';
import { useAuth } from '@/context/useAuth';
import { useServerTable } from '@/hooks/useServerTable';
import { toast } from '@/hooks/useToast';
import { builderPath } from './api';
import { LIBRARY, LIBRARY_NAME, isLibraryKind, libraryApi, libraryKey, libraryPath, type LibraryKind, type LibraryRow } from './library';
import styles from './PublicationActions.module.css';

const TABLE = { sortable: ['name', 'live_version', 'updated_date'] as const, defaultSort: 'name', defaultOrder: 'asc' as const, filterKeys: ['state'] as const };
const FILTERS: FilterDef[] = [{ key: 'state', label: 'Location', type: 'select', options: [{ value: 'active', label: 'Library' }, { value: 'bin', label: 'Bin' }, { value: 'all', label: 'All' }] }];

/** Names a new library entry, then opens it in the editor. */
function AddDialog({ kind, onClose }: { kind: LibraryKind; onClose: () => void }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const create = useMutation({
    mutationFn: () => libraryApi.create(kind, name.trim()),
    onSuccess: async made => {
      await cache.invalidateQueries({ queryKey: libraryKey });
      void navigate(libraryPath(kind, made.key) + '/edit');
    },
    onError: failure => setProblem(failure.message),
  });
  const submit = () => {
    if (create.isPending) return;
    if (!LIBRARY_NAME.test(name.trim())) setProblem('Use a name of 2 to 50 characters, starting with a letter. Numbers, spaces, apostrophes and hyphens are allowed.');
    else { setProblem(''); create.mutate(); }
  };
  return <Modal open size="sm" title={'Add ' + LIBRARY[kind].one} description={LIBRARY[kind].about} busy={create.isPending} onClose={onClose}
    footer={<>
      <Button disabled={create.isPending} onClick={onClose}>Cancel</Button>
      <Button variant="primary" loading={create.isPending} onClick={submit}>Add and edit</Button>
    </>}>
    <Field label="Name" required error={problem}>{ids =>
      <input id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={inputClassName} value={name} maxLength={50} placeholder="Park hours" autoComplete="off"
        onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') submit(); }} />}</Field>
  </Modal>;
}

/** Lists Saved sections or templates, with the bin and the way into each one. */
function LibraryList({ kind }: { kind: LibraryKind }) {
  const { can } = useAuth();
  const cache = useQueryClient();
  const table = useServerTable(TABLE);
  const [adding, setAdding] = useState(false);
  const words = LIBRARY[kind];
  useEffect(() => { document.title = words.many + ' · SniffSpace Admin'; }, [words]);
  const list = useQuery({ queryKey: [...libraryKey, kind, table.key], queryFn: ({ signal }) => libraryApi.list(kind, table.queryParams, signal), placeholderData: keepPreviousData });
  /**
   * Moves a library entry to the bin or back, and says in a toast what happened either way.
   *
   * @param row - The entry to move.
   * @param to - Into the bin, or back out of it.
   * @returns A promise that never rejects, so the question that asked for it always closes.
   */
  const move = async (row: LibraryRow, to: 'bin' | 'restore') => {
    try {
      await libraryApi.move(kind, row.key, to);
    } catch (failure) {
      // The request is sent quietly, so a refusal (a Saved section still shown on a page) is said here or nowhere.
      toast.error(words.one + (to === 'bin' ? ' not moved to bin' : ' not restored'), failure instanceof Error ? failure.message : undefined);
      void cache.invalidateQueries({ queryKey: libraryKey });
      return;
    }
    await cache.invalidateQueries({ queryKey: libraryKey });
    toast.success(to === 'bin' ? words.one + ' moved to bin' : words.one + ' restored', row.name);
  };
  const columns: ColumnDef<LibraryRow>[] = [
    { key: 'name', label: 'Name', sortable: true, render: row => <span className={styles.address}>{row.in_bin ? row.name : <Link to={libraryPath(kind, row.key)}>{row.name}</Link>}</span> },
    { key: 'live_version', label: 'Published', sortable: true, width: '150px', render: row => row.live_version ? 'Version ' + row.live_version : 'Not yet' },
    { key: 'draft_version', label: 'Draft', width: '130px', render: row => row.draft_version ? 'Version ' + row.draft_version : '—' },
    { key: 'updated_date', label: 'Changed', sortable: true, width: '170px', render: row => <Timestamp wall stack value={row.updated_date} /> },
    { key: 'in_bin', label: 'Status', width: '150px', render: row => <Badge dot tone={row.in_bin ? 'neutral' : row.live_version ? 'success' : 'warning'}>{row.in_bin ? 'In bin' : row.live_version ? 'Ready to use' : 'Not published'}</Badge> },
  ];
  const actions: RowActionDef<LibraryRow>[] = [
    { key: 'view', label: 'View ' + words.one.toLowerCase(), show: row => !row.in_bin, icon: <Eye size={16} aria-hidden="true" />, to: row => libraryPath(kind, row.key) },
    { key: 'edit', label: 'Edit ' + words.one.toLowerCase(), permission: 'builder.edit', show: row => !row.in_bin, icon: <Pencil size={16} aria-hidden="true" />, to: row => libraryPath(kind, row.key) + '/edit' },
    { key: 'bin', label: 'Move to bin', tone: 'danger', permission: 'builder.publish', show: row => !row.in_bin, icon: <Trash2 size={16} aria-hidden="true" />,
      confirm: row => ({ title: `Move ${row.name} to the bin?`, message: 'You can restore it from the bin.', confirmLabel: 'Move to bin' }), onSelect: row => move(row, 'bin') },
    { key: 'restore', label: 'Restore ' + words.one.toLowerCase(), permission: 'builder.publish', show: row => row.in_bin, icon: <RotateCcw size={16} aria-hidden="true" />, onSelect: row => move(row, 'restore') },
  ];
  return <>
    <PageHead title={words.many} subtitle={words.about} crumbs={[{ label: 'Marketing' }, { label: 'Pages', to: builderPath }, { label: words.many }]}
      actions={can('builder.edit') && <Button variant="primary" icon={<Plus size={16} aria-hidden="true" />} onClick={() => setAdding(true)}>Add {words.one}</Button>} />
    <nav aria-label="Library" className={styles.kinds}>{(['saved_section', 'template'] as const).map(item =>
      <Link key={item} to={libraryPath(item)} aria-current={item === kind ? 'page' : undefined}>{LIBRARY[item].many}</Link>)}</nav>
    <div className={styles.filters}><FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} label={'Search ' + words.many.toLowerCase()} placeholder="Name" />}
      filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} /></div>
    <Card flush>
      <ServerTable<LibraryRow> columns={columns} result={list.data} isLoading={list.isPending} isFetching={list.isFetching} error={list.error} onRetry={() => void list.refetch()}
        sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage} onPerPage={table.setPerPage} rowActions={actions}
        emptyTitle={'No ' + words.many.toLowerCase()} emptyMessage="Add one, or clear the filters." />
    </Card>
    {adding && <AddDialog kind={kind} onClose={() => setAdding(false)} />}
  </>;
}

/** Opens the chosen part of the builder library for an admin who may see it. */
export default function LibraryPage() {
  const { kind } = useParams();
  const { can } = useAuth();
  if (!can('builder.view')) return <p>You need access to the site builder.</p>;
  if (!isLibraryKind(kind)) return <p>That part of the library does not exist.</p>;
  return <LibraryList key={kind} kind={kind} />;
}
