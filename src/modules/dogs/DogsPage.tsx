import { formatDay, upperFirst } from '@/lib/format';
import { DogPhoto } from './DogPhoto';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download, Eye, Pencil, Plus, UserRound } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { ServerTable } from '@/components/common/ServerTable';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf, saveFile } from '@/lib/http';
import { useIdentityAccess } from '@/modules/identity';
import { dogsApi, dogKeys } from './api';
import type { Dog, DogOptions } from './api';
import styles from './Dogs.module.css';

const TABLE = { sortable: ['id', 'name', 'breed', 'created', 'vaccination', 'status'] as const, defaultSort: 'id', defaultOrder: 'desc' as const,
  filterKeys: ['owner_id', 'gender', 'size', 'breed', 'status', 'suspended', 'vaccination', 'due', 'created'] as const };
const filtersFor = (options?: DogOptions): FilterDef[] => [
  { key: 'owner_id', label: 'Owner', type: 'picker', source: 'customers' },
  { key: 'gender', label: 'Gender', type: 'select', options: options?.gender ?? [] },
  { key: 'size', label: 'Size', type: 'select', options: options?.size.map((o) => ({ value: String(o.value), label: o.label })) ?? [] },
  { key: 'breed', label: 'Breed', type: 'text', placeholder: 'Any part of the breed' },
  { key: 'status', label: 'Profile status', type: 'select', options: options?.status ?? [] },
  { key: 'suspended', label: 'Vaccination suspension', type: 'select', options: options?.suspension ?? [] },
  { key: 'vaccination', label: 'Vaccination', type: 'select', options: options?.vaccination ?? [] },
  { key: 'due', label: 'Vaccination due', type: 'daterange' },
  { key: 'created', label: 'Created', type: 'daterange' },
];
export default function DogsPage() {
  useEffect(() => { document.title = 'Dogs · SniffSpace Admin'; }, []);
  const table = useServerTable(TABLE);
  const { can } = useAuth();
  const [exporting, setExporting] = useState(false);
  const options = useQuery({ queryKey: dogKeys.options, queryFn: ({ signal }) => dogsApi.options(signal) });
  const access = useIdentityAccess();
  const list = useQuery({ queryKey: dogKeys.list(table.key), queryFn: ({ signal }) => dogsApi.list(table.queryParams, signal), placeholderData: keepPreviousData });
  // A cached real-data answer must disappear immediately when the code window closes.
  const mayShowIdentity = access.revealed && list.data?.identity_revealed;
  const columns: ColumnDef<Dog>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '80px' },
    { key: 'name', label: 'Dog', sortable: true, render: (d) => <Link aria-label={upperFirst(d.name)} className={styles.dogTitle} to={`/dogs/${d.id}`}><DogPhoto className={styles.thumb} src={d.photo_url} name={upperFirst(d.name)} />{upperFirst(d.name)}</Link> },
    { key: 'breed', label: 'Breed', sortable: true, render: (d) => d.breed || '—' },
    /* The same two-line cell as the spaces list's Host column: name, then the email (or why it is not shown). */
    { key: 'owner', label: 'Owner', render: (d) => {
      const o = d.owner;
      if (o.missing) return <span className="text-muted">Owner #{o.id} no longer exists</span>;
      const shown = mayShowIdentity || o.identity === 'masked';
      const name = [o.firstname, shown ? o.lastname : ''].filter(Boolean).join(' ') || `Customer ${o.id}`;
      const sub = !shown ? 'Hidden' : o.email || (o.identity === 'missing' ? 'Not in the sign-in service' : o.identity === 'unavailable' ? 'Not available' : '—');
      return <Link to={`/customers/${o.id}`} className={styles.title}><span className={styles.titleName}>{name}</span><span className={styles.titleSub}>{sub} · #{o.id}</span></Link>;
    } },
    { key: 'vaccinationdate', sortKey: 'vaccination', label: 'Vaccination due', sortable: true, render: (d) => formatDay(d.vaccinationdate) },
    { key: 'status', label: 'Status', sortable: true, render: (d) => d.draft ? <Badge tone="neutral">Draft</Badge> : !d.active ? <Badge tone="warning">Inactive</Badge> : d.suspension_unknown ? <Badge tone="warning">Needs review</Badge> : d.suspended ? <Badge tone="danger">Suspended</Badge> : d.vaccination_expired ? <Badge tone="danger">Vaccination expired</Badge> : <Badge tone="success">Active</Badge> },
  ];
  const rowActions: RowActionDef<Dog>[] = [
    { key: 'view', label: 'Open', icon: <Eye size={16} aria-hidden="true" />, to: (d) => `/dogs/${d.id}` },
    { key: 'edit', label: 'Edit dog', icon: <Pencil size={16} />, permission: 'dogs.edit', to: (d) => `/dogs/${d.id}/edit` },
    { key: 'owner', label: 'Open the owner', icon: <UserRound size={16} aria-hidden="true" />, to: (d) => `/customers/${d.owner.id}`, show: (d) => Boolean(d.owner.id) },
  ];
  const exportCsv = async () => {
    setExporting(true);
    try { const file = await dogsApi.exportCsv(table.queryParams); saveFile(file.blob, file.filename); toast.success('Export ready', 'The CSV uses the current search and filters.'); }
    catch (error) { toast.error('Export failed', messageOf(error)); }
    finally { setExporting(false); }
  };
  return <>
    <PageHead title="Dogs" subtitle="Dog profiles and vaccination status across all owners." crumbs={[{ label: 'Listings' }, { label: 'Dogs' }]}
      actions={<>{can('dogs.export') ? <Button variant="secondary" icon={<Download size={16} aria-hidden="true" />} loading={exporting} onClick={() => void exportCsv()}>Export CSV</Button> : null}
        {can('dogs.edit') ? <LinkButton to="/dogs/new" variant="primary" icon={<Plus size={16} />}>Add dog</LinkButton> : null}</>} />
    <div className={styles.filters}><FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} placeholder="Any part of a dog, breed, owner or booking number" label="Search dogs, owners and bookings" />} filters={filtersFor(options.data)} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} /></div>
    {list.data?.notice ? <p className={styles.notice} role="status">{list.data.notice}</p> : null}
    <Card flush><ServerTable<Dog> columns={columns} result={list.data} isLoading={list.isPending} isFetching={list.isFetching} error={list.error}
      onRetry={() => void list.refetch()} sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage}
      onPerPage={table.setPerPage} rowActions={rowActions} zone="UTC" emptyTitle="No dogs found" hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
      onClearFilters={() => { table.clearFilters(); table.setSearch(''); }} /></Card>
  </>;
}
