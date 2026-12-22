import { formatDay, upperFirst } from '@/lib/format';
import { DogPhoto } from './DogPhoto';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download, Eye, Pencil, Plus, UserRound } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { FilterPanel } from '@/components/common/FilterPanel';
import { ListTool } from '@/components/common/ListTool';
import { SearchInput } from '@/components/common/SearchInput';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf, saveFile } from '@/lib/http';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { DOG_STATUS, dogStatus, dogsApi, dogKeys } from './api';
import type { Dog, DogOptions } from './api';
import styles from './Dogs.module.css';

/* Every column the server can sort (dogs.queries SORTS) is sortable here, and only those: the order always
   comes from the API, empty values last, the id breaking ties. */
const TABLE = { sortable: ['id', 'name', 'breed', 'gender', 'size', 'owner', 'vaccination', 'created', 'status'] as const, defaultSort: 'id', defaultOrder: 'desc' as const,
  filterKeys: ['state', 'owner_id', 'gender', 'size', 'breed', 'status', 'suspended', 'vaccination', 'due', 'created'] as const };
const filtersFor = (options?: DogOptions): FilterDef[] => [
  /* The status the badge and the row colour show, worked out by the same SQL as this filter. */
  { key: 'state', label: 'Status', type: 'select', options: options?.state ?? [] },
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
    { key: 'gender', label: 'Gender', sortable: true, render: (d) => (d.gender ? upperFirst(d.gender) : '—') },
    { key: 'size', label: 'Size', sortable: true, render: (d) => d.size_label || '—' },
    /* The same two-line cell as the spaces list's Host column: name, then the email (or why it is not shown). */
    { key: 'owner', label: 'Owner', sortable: true, render: (d) => {
      const o = d.owner;
      if (o.missing) return <span className="text-muted">Owner #{o.id} no longer exists</span>;
      const shown = mayShowIdentity || o.identity === 'masked';
      const name = [o.firstname, shown ? o.lastname : ''].filter(Boolean).join(' ') || `Customer ${o.id}`;
      const sub = !shown ? 'Hidden' : o.email || (o.identity === 'missing' ? 'Not in the sign-in service' : o.identity === 'unavailable' ? 'Not available' : '—');
      return <Link to={`/customers/${o.id}`} className={styles.title}><span className={styles.titleName}>{name}</span><span className={styles.titleSub}>{sub} · #{o.id}</span></Link>;
    } },
    { key: 'vaccinationdate', sortKey: 'vaccination', label: 'Vaccination due', sortable: true, render: (d) => formatDay(d.vaccinationdate) },
    /* createddate is the site's wall clock; the table's UTC zone shows it as stored, like the dog's own page. */
    { key: 'created', label: 'Added', sortable: true, type: 'datetime' },
    { key: 'state', sortKey: 'status', label: 'Status', sortable: true, render: (d) => <Badge tone={dogStatus(d).tone} dot>{dogStatus(d).label}</Badge> },
  ];
  const rowActions: RowActionDef<Dog>[] = [
    { key: 'view', label: 'View dog', icon: <Eye size={16} aria-hidden="true" />, to: (d) => `/dogs/${d.id}` },
    { key: 'edit', label: 'Edit dog', icon: <Pencil size={16} />, permission: 'dogs.edit', to: (d) => `/dogs/${d.id}/edit` },
    { key: 'owner', label: 'View owner', icon: <UserRound size={16} aria-hidden="true" />, to: (d) => `/customers/${d.owner.id}`, show: (d) => Boolean(d.owner.id) },
  ];
  const exportCsv = async () => {
    setExporting(true);
    try { const file = await dogsApi.exportCsv(table.queryParams); saveFile(file.blob, file.filename); toast.success('Export ready', 'The CSV uses the current search and filters.'); }
    catch (error) { toast.error('Export failed', messageOf(error)); }
    finally { setExporting(false); }
  };
  return <>
    <PageHead title="Dogs" subtitle="Dog profiles and vaccination status across all owners." crumbs={[{ label: 'Operations' }, { label: 'Dogs' }]}
      actions={<>{can('dogs.export') ? <ListTool><Button variant="secondary" icon={<Download size={16} aria-hidden="true" />} loading={exporting} onClick={() => void exportCsv()}>Export CSV</Button></ListTool> : null}
        {can('dogs.edit') ? <LinkButton to="/dogs/new" variant="primary" icon={<Plus size={16} />}>Add dog</LinkButton> : null}</>} />
    <IdentityAccessBar />
    <div className={styles.filters}><FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} placeholder="Any part of a dog, breed, owner or booking number" label="Search dogs, owners and bookings" />} filters={filtersFor(options.data)} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={Object.values(DOG_STATUS)} />} /></div>
    {list.data?.notice ? <p className={styles.notice} role="status">{list.data.notice}</p> : null}
    <Card flush><ServerTable<Dog> columns={columns} result={list.data} isLoading={list.isPending} isFetching={list.isFetching} error={list.error}
      onRetry={() => void list.refetch()} sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage}
      onPerPage={table.setPerPage} rowActions={rowActions} rowTone={(d) => dogStatus(d).tone} zone="UTC" emptyTitle="No dogs found" hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
      onClearFilters={() => { table.clearFilters(); table.setSearch(''); }} /></Card>
  </>;
}
