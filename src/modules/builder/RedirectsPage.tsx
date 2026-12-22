import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Button, Card, Field, PageHead, inputClassName, selectClassName } from '@/components/ui';
import { FilterPanel } from '@/components/common/FilterPanel';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { Timestamp } from '@/components/common/Timestamp';
import { useAuth } from '@/context/useAuth';
import { useServerTable } from '@/hooks/useServerTable';
import { toast } from '@/hooks/useToast';
import { ApiError } from '@/lib/http';
import { builderPath } from './api';
import { redirectsApi, redirectsKey, type Redirect } from './redirects';
import styles from './PublicationActions.module.css';

const TABLE = { sortable: ['from_path', 'to', 'status_code', 'created_date'] as const, defaultSort: 'created_date', defaultOrder: 'desc' as const, filterKeys: ['state', 'status_code'] as const };
const FILTERS: FilterDef[] = [
  { key: 'state', label: 'Location', type: 'select', options: [{ value: 'active', label: 'In use' }, { value: 'bin', label: 'Bin' }, { value: 'all', label: 'All' }] },
  { key: 'status_code', label: 'Type', type: 'select', options: [{ value: '301', label: 'Moved for good (301)' }, { value: '302', label: 'Moved for now (302)' }] },
];
type Problems = { from_path?: string; to?: string; form?: string };

/** Reads the field named by a refused save, so its reason sits under that field. */
function problemsOf(failure: Error): Problems {
  const body = failure instanceof ApiError ? failure.body as { data?: { field?: string } | null } | undefined : undefined;
  const field = body?.data?.field;
  if (field === 'from_path') return { from_path: failure.message };
  return field === 'to_page' || field === 'to_path' ? { to: failure.message } : { form: failure.message };
}

/** Adds or changes one redirect. The server checks for loops, chains and addresses in use. */
function RedirectDialog({ redirect, onClose }: { redirect?: Redirect; onClose: () => void }) {
  const cache = useQueryClient();
  const [from, setFrom] = useState(redirect?.from_path ?? '');
  const [kind, setKind] = useState<'page' | 'address'>(redirect?.to.type ?? 'page');
  const [pageKey, setPageKey] = useState(redirect?.to.key ?? '');
  const [address, setAddress] = useState(redirect?.to.type === 'address' ? redirect.to.address ?? '' : '');
  const [status, setStatus] = useState(redirect?.status_code ?? 301);
  const [problems, setProblems] = useState<Problems>({});
  const pages = useQuery({ queryKey: ['builder-redirect-pages'], queryFn: ({ signal }) => redirectsApi.pages(signal) });
  const choices = pages.data ?? [];
  const save = useMutation({
    mutationFn: () => redirectsApi.save(redirect?.id, { from_path: from.trim(), ...(kind === 'page' ? { to_page: pageKey } : { to_path: address.trim() }), status_code: status }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: redirectsKey });
      toast.success(redirect ? 'Redirect saved' : 'Redirect added', from.trim());
      onClose();
    },
    onError: failure => setProblems(problemsOf(failure)),
  });
  const submit = () => {
    if (save.isPending) return;
    const found: Problems = {};
    if (!/^\/(?!\/)[^\s?#]+$/.test(from.trim())) found.from_path = 'Enter the old address, starting with one /, for example /Old_Page.php.';
    if (kind === 'page' && !pageKey) found.to = 'Choose a page.';
    if (kind === 'address' && !/^(\/(?!\/)|https:\/\/[^/\s])\S*$/i.test(address.trim())) found.to = 'Enter an address starting with one /, or a full link starting with https://.';
    setProblems(found);
    if (!Object.keys(found).length) save.mutate();
  };
  return <Modal open title={redirect ? 'Edit redirect' : 'Add redirect'} description="Visitors who open the old address go straight to the new one. It works as soon as you save." busy={save.isPending} onClose={onClose}
    footer={<>
      <Button disabled={save.isPending} onClick={onClose}>Cancel</Button>
      <Button variant="primary" loading={save.isPending} onClick={submit}>Save redirect</Button>
    </>}>
    <div className={styles.fields}>
      <Field label="Old address" required error={problems.from_path}>{ids =>
        <input id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={inputClassName} value={from} maxLength={255} placeholder="/Old_Page.php" autoComplete="off" onChange={event => setFrom(event.target.value)} />}</Field>
      <Field label="Goes to">{ids =>
        <select id={ids.id} className={selectClassName} value={kind} onChange={event => { setKind(event.target.value as 'page' | 'address'); setProblems({}); }}>
          <option value="page">A page made in Pages</option><option value="address">Another address</option>
        </select>}</Field>
      {kind === 'page' ? <Field label="Page" required error={problems.to ?? pages.error?.message}>{ids =>
        <select id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={selectClassName} value={pageKey} onChange={event => setPageKey(event.target.value)}>
          <option value="">{pages.isPending ? 'Loading pages…' : 'Choose a page'}</option>
          {pageKey && !choices.some(page => page.key === pageKey) && <option value={pageKey}>{redirect?.to.name ?? pageKey}</option>}
          {choices.map(page => <option key={page.key} value={page.key}>{page.name} (/{page.slug})</option>)}
        </select>}</Field>
        : <Field label="New address" required error={problems.to}>{ids =>
          <input id={ids.id} aria-describedby={ids.describedBy} aria-invalid={ids.invalid} className={inputClassName} value={address} maxLength={500} placeholder="/walks or https://example.com" autoComplete="off" onChange={event => setAddress(event.target.value)} />}</Field>}
      <Field label="Type">{ids =>
        <select id={ids.id} className={selectClassName} value={status} onChange={event => setStatus(Number(event.target.value))}>
          <option value={301}>Moved for good (301)</option><option value={302}>Moved for now (302)</option>
        </select>}</Field>
    </div>
    {problems.form && <p role="alert" className={styles.problem}>{problems.form}</p>}
  </Modal>;
}

/** Lists the old addresses that forward somewhere and lets a publisher add, change, bin and restore them. */
export default function RedirectsPage() {
  useEffect(() => { document.title = 'Redirects · SniffSpace Admin'; }, []);
  const { can } = useAuth();
  const canView = can('builder.view');
  const canChange = can('builder.publish');
  const cache = useQueryClient();
  const table = useServerTable(TABLE);
  const [editing, setEditing] = useState<Redirect | 'new' | null>(null);
  const list = useQuery({ queryKey: [...redirectsKey, table.key], queryFn: ({ signal }) => redirectsApi.list(table.queryParams, signal), placeholderData: keepPreviousData, enabled: canView });
  /**
   * Moves a redirect to the bin or back, and says in a toast what happened either way.
   *
   * @param row - The redirect to move.
   * @param to - Into the bin, or back out of it.
   * @returns A promise that never rejects, so the question that asked for it always closes.
   */
  const move = async (row: Redirect, to: 'bin' | 'restore') => {
    try {
      await redirectsApi.move(row.id, to);
    } catch (failure) {
      // The request is sent quietly, so a refusal (its page is in the bin, a chain of redirects) is said here or nowhere.
      toast.error(to === 'bin' ? 'Redirect not moved to bin' : 'Redirect not restored', failure instanceof Error ? failure.message : undefined);
      void cache.invalidateQueries({ queryKey: redirectsKey });
      return;
    }
    await cache.invalidateQueries({ queryKey: redirectsKey });
    toast.success(to === 'bin' ? 'Redirect moved to bin' : 'Redirect restored', row.from_path);
  };
  const columns: ColumnDef<Redirect>[] = [
    { key: 'from_path', label: 'Old address', sortable: true, render: row => <span className={styles.address}>{row.from_path}</span> },
    { key: 'to', label: 'Goes to', sortable: true, render: row => row.to.missing ? <Badge tone="danger">This page no longer exists</Badge>
      : <span className={styles.address}>{row.to.address}{row.to.name && <small>{row.to.name}{row.to.in_bin ? ' (in the bin)' : ''}</small>}</span> },
    { key: 'status_code', label: 'Type', sortable: true, width: '170px', render: row => row.status_code === 302 ? 'For now (302)' : 'For good (301)' },
    { key: 'created_date', label: 'Added', sortable: true, width: '170px', render: row => <Timestamp wall stack value={row.created_date} /> },
    { key: 'in_bin', label: 'Status', width: '110px', render: row => <Badge tone={row.in_bin ? 'neutral' : 'success'} dot>{row.in_bin ? 'In bin' : 'In use'}</Badge> },
  ];
  const actions: RowActionDef<Redirect>[] = [
    { key: 'edit', label: 'Edit redirect', permission: 'builder.publish', show: row => !row.in_bin, icon: <Pencil size={16} aria-hidden="true" />, onSelect: row => setEditing(row) },
    { key: 'bin', label: 'Move to bin', tone: 'danger', permission: 'builder.publish', show: row => !row.in_bin, icon: <Trash2 size={16} aria-hidden="true" />,
      confirm: row => ({ title: 'Move this redirect to the bin?', message: `${row.from_path} will stop forwarding visitors. You can restore it from the bin.`, confirmLabel: 'Move to bin' }), onSelect: row => move(row, 'bin') },
    { key: 'restore', label: 'Restore redirect', permission: 'builder.publish', show: row => row.in_bin, icon: <RotateCcw size={16} aria-hidden="true" />, onSelect: row => move(row, 'restore') },
  ];
  if (!canView) return <p>You need access to the site builder.</p>;
  return <>
    <PageHead title="Redirects" subtitle="Send visitors from an old address to the right page." crumbs={[{ label: 'Marketing' }, { label: 'Pages', to: builderPath }, { label: 'Redirects' }]}
      actions={canChange && <Button variant="primary" icon={<Plus size={16} aria-hidden="true" />} onClick={() => setEditing('new')}>Add redirect</Button>} />
    <div className={styles.filters}><FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} label="Search redirects" placeholder="Old or new address" />}
      filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} /></div>
    <Card flush>
      <ServerTable<Redirect> columns={columns} result={list.data} isLoading={list.isPending} isFetching={list.isFetching} error={list.error} onRetry={() => void list.refetch()}
        sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage} onPerPage={table.setPerPage} rowActions={actions}
        emptyTitle="No redirects" emptyMessage="Add one when a page's address changes, or clear the filters." />
    </Card>
    {editing && <RedirectDialog redirect={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
  </>;
}
