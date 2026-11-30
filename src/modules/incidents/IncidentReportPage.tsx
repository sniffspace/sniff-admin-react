import { EmailLink, PhoneLink } from '@/components/common/Contact';
import { useRef, useState } from 'react';
import { CalendarDays, ClipboardPlus, Clock3, Download, FileText, Hash, LockKeyhole, MapPin } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, PageHead, selectClassName } from '@/components/ui';
import { PawLoader } from '@/components/common/PawLoader';
import { ErrorState } from '@/components/common/States';
import { SpaceTime } from '@/components/common/SpaceTime';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { useAuth } from '@/context/useAuth';
import { messageOf, saveFile } from '@/lib/http';
import { formatDateTime, formatDay, formatWallClock, upperFirst } from '@/lib/format';
import { toast } from '@/hooks/useToast';
import { incidents, statusLabel, statuses, type IncidentDetail, type IncidentStatus } from './api';
import { IncidentStatusBadge } from './IncidentStatusBadge';
import styles from './IncidentReport.module.css';

const historyLabels: Record<string, string> = {
  VIEW: 'Report viewed', SUBMIT: 'Report submitted', STATUS: 'Review status changed',
  DOWNLOAD: 'Attachment downloaded',
};

function StatusEditor({ id, previous }: { id: number; previous: IncidentStatus }) {
  const [choice, setChoice] = useState(previous);
  const client = useQueryClient();
  const saving = useRef(false);
  const mutation = useMutation({
    mutationFn: () => incidents.status(id, choice, previous),
    onSuccess: () => toast.success('Report status saved'),
    onError: err => toast.error('Status could not be saved', messageOf(err)),
    onSettled: () => client.invalidateQueries({ queryKey: ['incidents'] }),
  });
  return <Card title="Review status">
    <form className={styles.statusForm} onSubmit={async e => {
      e.preventDefault();
      if (saving.current) return;
      saving.current = true;
      try { await mutation.mutateAsync(); } catch { /* The mutation displays the server's message. */ }
      finally { saving.current = false; }
    }}>
      <select className={selectClassName} aria-label="Review status" value={choice} disabled={mutation.isPending}
        onChange={e => setChoice(e.target.value as IncidentStatus)}>
        {statuses.map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
      </select>
      <Button type="submit" loading={mutation.isPending}>Save status</Button>
    </form>
  </Card>;
}

function Answers({ answers }: Pick<IncidentDetail, 'answers'>) {
  const groups = new Map<string, typeof answers>();
  for (const answer of answers) {
    const name = answer.section_title || 'Other answers';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(answer);
  }
  return <Card title="Submitted answers">
    {groups.size === 0 ? <p className={styles.empty}>No answers were recorded.</p> :
      Array.from(groups, ([name, items]) => <section key={name} className={styles.answerGroup}>
        <h3>{name}</h3>
        <dl>{items.map(item => <div key={item.id} className={styles.answer}>
          <dt>{item.field_label}{item.item_number != null && item.item_number > 0 ? ' (' + item.item_number + ')' : ''}</dt>
          <dd>{item.answer_text || '—'}</dd>
        </div>)}</dl>
      </section>)}
  </Card>;
}

function Documents({ id, files }: { id: number; files: IncidentDetail['files'] }) {
  const [busy, setBusy] = useState<number | null>(null);
  const downloading = useRef(false);
  async function download(fileId: number) {
    if (downloading.current) return;
    downloading.current = true;
    setBusy(fileId);
    try {
      const { blob, filename } = await incidents.file(id, fileId);
      saveFile(blob, filename);
    } catch (err) { toast.error('Attachment unavailable', messageOf(err)); }
    finally { downloading.current = false; setBusy(null); }
  }
  return <Card title="Supporting documents">
    {files.length ? <ul className={styles.files}>{files.map(file => {
      const name = file.original_name || 'Attachment #' + file.id;
      return <li key={file.id}>
        <FileText aria-hidden="true" size={21} />
        <div><strong>{name}</strong>{file.size_bytes > 0 && <small>{new Intl.NumberFormat('en-AU', { maximumFractionDigits: 1 }).format(file.size_bytes / 1024)} KB</small>}</div>
        <Button variant="secondary" aria-label={'Download ' + name} title={'Download ' + name}
          loading={busy === file.id} disabled={busy !== null} onClick={() => void download(file.id)}><Download size={17} aria-hidden="true" /></Button>
      </li>;
    })}</ul> : <p className={styles.empty}>No documents attached.</p>}
  </Card>;
}

/** Displays the original report, its supporting documents and the review history. */
export default function IncidentReportPage() {
  const id = Number(useParams().id);
  const { can } = useAuth();
  const access = useIdentityAccess();
  const query = useQuery({
    queryKey: ['incidents', 'detail', id, access.revealed],
    queryFn: ({ signal }) => incidents.detail(id, signal),
    enabled: !access.loading,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <PawLoader label="Loading incident report…" />;
  const { report, answers, files, events, revealed } = query.data;
  const details = revealed && access.revealed;
  const reference = report.reference || 'Incident report #' + id;
  const booking = report.booking_number || (report.booking_id ? '#' + report.booking_id : '—');
  return <>
    <PageHead title={reference} crumbs={[{ label: 'Reports' }, { label: 'Guest Injury Incident Reports', to: '/incident-reports' }, { label: 'Report' }]}
      aside={<span className={styles.titleStatus}><ClipboardPlus size={22} aria-hidden="true" /><IncidentStatusBadge status={report.status} /></span>} />
    <div className={styles.layout}>
      <div className={can('incidents.edit') ? styles.columns : undefined}>
        <Card title="Report details">
          <dl className={styles.overview}>
            <div><dt><CalendarDays />Incident date</dt><dd>{report.incident_date ? formatDay(report.incident_date) : '—'}</dd></div>
            <div><dt><MapPin />Space</dt><dd>{report.space_id && can('spaces.view') ? <Link to={'/spaces/' + report.space_id}>{upperFirst(report.space_name) || 'Space #' + report.space_id}</Link> : upperFirst(report.space_name) || '—'}</dd></div>
            <div><dt><Hash />Booking number</dt><dd>{report.booking_id && can('bookings.view') ? <Link to={'/bookings/' + report.booking_id}>{booking}</Link> : booking}</dd></div>
            <div><dt><Clock3 />Submitted</dt><dd>{report.created_date ? formatWallClock(report.created_date) : '—'}<SpaceTime text={report.created_space_time} /></dd></div>
          </dl>
        </Card>
        {can('incidents.edit') && <StatusEditor key={id + '-' + report.status} id={id} previous={report.status || 'new'} />}
      </div>
      <IdentityAccessBar />
      {details ? <div className={styles.columns}>
        <Answers answers={answers} />
        <div className={styles.side}>
          <Card title="Guest details"><dl className={styles.guest}>
            <div><dt>Name</dt><dd>{upperFirst(report.guest_full_name) || '—'}</dd></div>
            <div><dt>Email</dt><dd><EmailLink value={report.guest_email} /></dd></div>
            <div><dt>Mobile</dt><dd><PhoneLink value={report.guest_mobile} /></dd></div>
          </dl></Card>
          <Documents id={id} files={files} />
        </div>
      </div> : <div className={styles.locked}><LockKeyhole size={19} aria-hidden="true" />
        <p>Enter your access code to see guest details, submitted answers and supporting documents.</p></div>}
      <Card title="Report history">
        {events.length ? <ol className={styles.timeline} aria-label="Report history">{events.map(event => <li key={event.id}>
          <strong>{historyLabels[event.action?.toUpperCase()] || upperFirst(event.action?.toLowerCase().replace(/_/g, ' ')) || 'Report updated'}</strong>
          {event.createdAt && <span><time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time><SpaceTime text={event.created_space_time} /></span>}
        </li>)}</ol> : <p className={styles.empty}>No report history yet.</p>}
      </Card>
    </div>
  </>;
}
