import { IncidentStatusBadge } from './IncidentStatusBadge';
import { Timestamp } from '@/components/common/Timestamp';
import { useState } from 'react';
import { useQuery,keepPreviousData } from '@tanstack/react-query';
import { Link,useSearchParams } from 'react-router';
import { ClipboardPlus, Download } from 'lucide-react';
import { PageHead,Button,Card } from '@/components/ui';
import styles from './IncidentReport.module.css';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { IdentityAccessBar,useIdentityAccess } from '@/modules/identity';
import { formatDay } from '@/lib/format';
import { saveFile,messageOf } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import type { ColumnDef,FilterDef } from '@/types';
import { INCIDENT_STATUS, INCIDENT_TONE, incidents,statusLabel,statuses } from './api';
import type { Incident } from './api';

const options={sortable:['id','reference','status','booking_number','space_name','incident_date','created_date'],defaultSort:'id',filterKeys:['status','sent']};
const filters:FilterDef[]=[{key:'status',label:'Status',type:'select',options:statuses.map(value=>({value,label:statusLabel(value)}))},{key:'sent',label:'Sent date',type:'daterange'}];

/** Lists the submitted incident reports and applies all filters on the server. */
export default function IncidentReportsPage() {
  const {can}=useAuth(), access=useIdentityAccess();
  const table=useServerTable(options), [url]=useSearchParams();
  const [busy,setBusy]=useState(false);
  const code=url.get('booking_number'), space=url.get('space_id');
  const params={...table.queryParams,...(code && space ? {booking_number:code,space_id:space}:{})};
  const query=useQuery({queryKey:['incidents','list',table.key,code,space],queryFn:({signal})=>incidents.list(params,signal),placeholderData:keepPreviousData});
  const csv=async()=>{setBusy(true);try{const file=await incidents.export(params);saveFile(file.blob,file.filename);}catch(err){toast.error('Export unavailable',messageOf(err));}finally{setBusy(false);}};
  const columns:ColumnDef<Incident>[]=[
    {key:'reference',label:'Reference',sortable:true,render:r=>can('incidents.view')?<Link to={'/incident-reports/'+r.id}>{r.reference || '#'+r.id}</Link>:r.reference},
    {key:'status',label:'Status',sortable:true,render:r=><IncidentStatusBadge status={r.status} />},
    {key:'booking_number',label:'Booking number',sortable:true},{key:'space_name',label:'Space',sortable:true},
    {key:'incident_date',label:'Incident date',sortable:true,render:r=>r.incident_date?formatDay(r.incident_date):'—'},
    {key:'created_date',label:'Sent',sortable:true,render:r=>r.created_date?<Timestamp value={r.created_date} wall />:'—'},
  ];
  return <><PageHead aside={<ClipboardPlus size={24} aria-hidden="true" />} title="Guest Injury Incident Reports" crumbs={[{label:'Reports'},{label:'Guest Injury Incident Reports'}]} actions={can('incidents.export')?<Button icon={<Download size={16}/>} disabled={!access.revealed} loading={busy} onClick={csv}>Export CSV</Button>:undefined}/>
    {can('incidents.export') && <IdentityAccessBar />}
    {code && space && <p>Booking #{code} · <Link to="/incident-reports">View all reports</Link></p>}
    <div className={styles.filters}><FilterPanel search={<SearchInput label="Search incident reports" placeholder="Reference, booking, space or guest" value={table.search} onChange={table.setSearch}/>} filters={filters} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount} aside={<RowLegend items={INCIDENT_STATUS} />}/></div>
    <Card flush><ServerTable columns={columns} result={query.data} isLoading={query.isPending} isFetching={query.isFetching} error={query.error} onRetry={()=>void query.refetch()} sortBy={table.params.sort} sortOrder={table.params.order} onSort={table.sort} onPage={table.setPage} onPerPage={table.setPerPage} rowTone={(r) => INCIDENT_TONE[r.status]} emptyTitle="No incident reports" /></Card></>;
}
