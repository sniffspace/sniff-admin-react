import { SpaceTime } from '@/components/common/SpaceTime';
import { EmailLink, PhoneLink } from '@/components/common/Contact';
import { Timestamp } from '@/components/common/Timestamp';
import { useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, Clock3, Download, FileText, Hash, LockKeyhole, MapPin, Pencil } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, PageHead, selectClassName } from '@/components/ui';
import { PawLoader } from '@/components/common/PawLoader';
import { EmptyState, ErrorState } from '@/components/common/States';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { useAuth } from '@/context/useAuth';
import { ApiError, messageOf, saveFile } from '@/lib/http';
import { formatDay, upperFirst } from '@/lib/format';
import { toast } from '@/hooks/useToast';
import { incidents, statusLabel, statuses, type IncidentDetail, type IncidentStatus } from './api';
import { IncidentStatusBadge } from './IncidentStatusBadge';
import styles from './IncidentReport.module.css';

const historyLabels: Record<string, string> = {
  VIEW: 'Report viewed', SUBMIT: 'Report submitted', STATUS: 'Review status changed',
  DOWNLOAD: 'Attachment downloaded',
};

const documentLabels: Record<string, string> = {
  supporting_photos_of_location: 'Photos of where it happened',
  supporting_photos_of_cause: 'Photos of the cause',
  supporting_photos_of_injury: 'Photos of the injury',
  supporting_medical_certificate: 'Medical certificate or report',
  supporting_medical_receipts: 'Receipts for medical costs',
  supporting_other: 'Other supporting document',
};

const nextSteps: Record<IncidentStatus, string> = {
  new: 'Check the guest’s account and any supporting documents.',
  reviewed: 'Check whether any follow-up is still needed before closing the report.',
  closed: 'The review is closed. You can still check the original report and its history.',
};

/**
 * Keeps the proposed status separate from the latest saved status and the guest’s submission.
 * @param props - Report identifier, saved review status and permission to update it.
 * @returns The review guidance and, for editors, a status form.
 */
function StatusEditor({ id, previous, editable }: { id: number; previous: IncidentStatus; editable: boolean }) {
  const [draft, setDraft] = useState<{ from: IncidentStatus; to: IncidentStatus } | null>(null);
  const choice = draft?.from === previous ? draft.to : previous;
  const client = useQueryClient();
  const saving = useRef(false);
  const mutation = useMutation({
    mutationFn: () => incidents.status(id, choice, previous),
    onSuccess: () => {
      setDraft(null);
      toast.success('Report status saved');
    },
    onError: err => {
      if (err instanceof ApiError && err.status === 409) setDraft(null);
      toast.error('Status could not be saved', messageOf(err));
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['incidents'] }),
  });
  const conflict = mutation.error instanceof ApiError && mutation.error.status === 409;
  return <Card title="Staff follow-up" aria-label="Staff follow-up" data-cue-clear="">
    <p className={styles.help}>{nextSteps[previous]}</p>
    {editable && <form noValidate className={styles.statusForm} onSubmit={async e => {
      e.preventDefault();
      if (saving.current) return;
      saving.current = true;
      try { await mutation.mutateAsync(); } catch { /* The form retains the service error for retry. */ }
      finally { saving.current = false; }
    }}>
      <label htmlFor="incident-review-status">Review status</label>
      <select className={selectClassName} id="incident-review-status" value={choice} disabled={mutation.isPending}
        aria-describedby={mutation.isError ? 'review-change review-error' : 'review-change'}
        onChange={event => {
          mutation.reset();
          setDraft({ from: previous, to: event.target.value as IncidentStatus });
        }}>
        {statuses.map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
      </select>
      <p role="status" id="review-change" className={styles.help}>
        {choice !== previous ? 'Unsaved change from ' + statusLabel(previous) + ' to ' + statusLabel(choice) + '.'
          : 'Saving changes only the status. The original report stays as submitted.'}
      </p>
      {mutation.isError && <p id="review-error" role="alert" className={styles.error}>
        {conflict ? 'Another reviewer changed the status. Check the latest status before saving again.' : messageOf(mutation.error)}
      </p>}
      <div className={styles.actions}>
        <Button type="submit" variant="primary" loading={mutation.isPending}>Save status</Button>
        {choice !== previous && <Button type="button" disabled={mutation.isPending}
          onClick={() => { setDraft(null); mutation.reset(); }}>Discard changes</Button>}
      </div>
    </form>}
  </Card>;
}

/**
 * Preserves every supplied question, answer and repeated item in the original section order.
 * @param props - Answers authorised for this access window.
 * @returns The complete read-only report, grouped by submitted section.
 */
function Answers({ answers }: Pick<IncidentDetail, 'answers'>) {
  const groups = new Map<string, typeof answers>();
  for (const answer of answers) {
    const name = answer.section_title || 'Other answers';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(answer);
  }
  return <Card title="Submitted answers" aria-label="Submitted answers" id="submitted-answers"
    description="The guest’s original answers are read-only.">
    {groups.size === 0 ? <p className={styles.empty}>No answers were recorded.</p> :
      Array.from(groups, ([name, items]) => <section key={name} className={styles.answerGroup}>
        <h3>{name}</h3>
        <dl>{items.map(item => <div key={item.id} className={styles.answer} data-cue-clear="">
          <dt>{item.field_label}{item.item_number != null && item.item_number > 0 ? ' (' + item.item_number + ')' : ''}</dt>
          <dd>{item.answer_text || '—'}</dd>
        </div>)}</dl>
      </section>)}
  </Card>;
}

/**
 * Lists the supporting evidence returned for an unlocked report.
 * @param props - The report identifier and its available files.
 * @returns The file list and protected download actions.
 */
function Documents({ id, files }: { id: number; files: IncidentDetail['files'] }) {
  const [busy, setBusy] = useState<number | null>(null);
  const downloading = useRef(false);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  /**
   * Discards a late response if the access window closed or the user left this report.
   * @param fileId - The selected attachment identifier.
   * @returns A promise that settles after the download attempt.
   */
  async function download(fileId: number) {
    if (downloading.current) return;
    downloading.current = true;
    setBusy(fileId);
    try {
      const { blob, filename } = await incidents.file(id, fileId);
      if (active.current) saveFile(blob, filename);
    } catch (err) { if (active.current) toast.error('Attachment unavailable', messageOf(err)); }
    finally { downloading.current = false; if (active.current) setBusy(null); }
  }
  return <Card title="Supporting documents" aria-label="Supporting documents">
    {files.length ? <ul className={styles.files}>{files.map(file => {
      const name = file.original_name || 'Attachment #' + file.id;
      return <li key={file.id} data-cue-clear="">
        <FileText aria-hidden="true" size={21} />
        <div>
          {Object.hasOwn(documentLabels, file.field_key) && <small>{documentLabels[file.field_key]}</small>}
          <strong>{name}</strong>
          {file.size_bytes > 0 && <small>{new Intl.NumberFormat('en-AU', { maximumFractionDigits: 1 }).format(file.size_bytes / 1024)} KB</small>}
        </div>
        <Button variant="secondary" aria-label={'Download ' + name} title={'Download ' + name}
          loading={busy === file.id} disabled={busy !== null} onClick={() => void download(file.id)}><Download size={17} aria-hidden="true" /></Button>
      </li>;
    })}</ul> : <p className={styles.empty}>No documents attached.</p>}
  </Card>;
}

/**
 * Reads the recognised public form labels without assuming that older reports use the same order.
 * @param answers - Original answers available in the current access window.
 * @returns The guest’s words for the summary and the named parties, where supplied.
 */
function summaryOf(answers: IncidentDetail['answers']) {
  const answer = (label: string, section?: string) => answers.find(item =>
    item.field_label === label && (!section || item.section_title === section))?.answer_text?.trim();
  const self = answer('Are you the injured person?')?.toLowerCase() === 'yes';
  return {
    approximateTime: answer('Approximate time'),
    description: answer('Describe what happened, step by step'),
    injured: self ? 'Guest who made the booking' : answer('Full name', 'Injured person (if not you)'),
    host: answer('Host name (if known)'),
  };
}

/**
 * Displays the incident, its original evidence, staff follow-up and activity history on one page.
 * @returns The report view or an applicable loading or error state.
 */
export default function IncidentReportPage() {
  const raw = useParams().id ?? '';
  const id = Number(raw);
  const valid = /^\d+$/.test(raw) && Number.isSafeInteger(id) && id > 0;
  const { can } = useAuth();
  const access = useIdentityAccess();
  const query = useQuery({
    queryKey: ['incidents', 'detail', id, access.revealed],
    queryFn: ({ signal }) => incidents.detail(id, signal),
    enabled: valid && !access.loading,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (!valid) return <EmptyState title="Invalid report reference" action={<Link to="/incident-reports">View all reports</Link>} />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <PawLoader label="Loading incident report…" />;
  const { report, answers, files, events, revealed } = query.data;
  const details = revealed && access.revealed && !access.loading && !access.hiding;
  const editable = can('incidents.view') && can('incidents.edit');
  const summary = details ? summaryOf(answers) : null;
  const reference = report.reference || 'Incident report #' + id;
  const booking = report.booking_number || (report.booking_id ? '#' + report.booking_id : '—');
  return <>
    <PageHead title={reference} crumbs={[{ label: 'Guest injury reports', to: '/incident-reports' }, { label: 'Review' }]}
      aside={<IncidentStatusBadge status={report.status} />}
      actions={editable && <Button icon={<Pencil size={16} aria-hidden="true" />} aria-controls="incident-review-status"
        onClick={() => document.getElementById('incident-review-status')?.focus()}>Edit follow-up</Button>} />
    <div className={styles.layout}>
      <div className={styles.columns}>
        <Card title="Report details" aria-label="Report details" data-cue-clear="">
          <dl className={styles.overview}>
            <div><dt><CalendarDays aria-hidden="true" />Incident date</dt>
              <dd>{report.incident_date ? formatDay(report.incident_date) : '—'}</dd>
              {summary?.approximateTime && <dd className={styles.approximate}>Approximate time <span>{summary.approximateTime}</span></dd>}
            </div>
            <div><dt><Clock3 aria-hidden="true" />Submitted</dt><dd>{report.created_date ? <Timestamp value={report.created_date} wall /> : '—'}<SpaceTime text={report.created_space_time} /></dd></div>
            <div><dt><MapPin aria-hidden="true" />Space</dt><dd>{report.space_id && can('spaces.view') ? <Link to={'/spaces/' + report.space_id}>{upperFirst(report.space_name) || 'Space #' + report.space_id}</Link> : upperFirst(report.space_name) || '—'}</dd></div>
            <div><dt><Hash aria-hidden="true" />Booking number</dt><dd>{report.booking_id && can('bookings.view') ? <Link to={'/bookings/' + report.booking_id}>{booking}</Link> : booking}</dd></div>
          </dl>
          {summary && <div className={styles.summary}>
            {summary.description && <><h3>Guest’s account</h3><p>{summary.description}</p></>}
            <a href="#submitted-answers">Read all submitted answers</a>
          </div>}
        </Card>
        <StatusEditor key={id} id={id} previous={report.status || 'new'} editable={editable} />
      </div>
      <IdentityAccessBar />
      {details ? <>
        <div className={styles.evidence}>
          <Card title="Guest details" aria-label="Guest details" data-cue-clear=""><dl className={styles.guest}>
            <div><dt>Guest who made the booking</dt><dd>{upperFirst(report.guest_full_name) || '—'}</dd></div>
            {summary?.injured && <div><dt>Injured person</dt><dd>{summary.injured}</dd></div>}
            <div><dt>Email</dt><dd><EmailLink value={report.guest_email} /></dd></div>
            <div><dt>Mobile</dt><dd><PhoneLink value={report.guest_mobile} /></dd></div>
            {summary?.host && <div><dt>Host named by guest</dt><dd>{summary.host}</dd></div>}
          </dl></Card>
          <Documents key={id} id={id} files={files} />
        </div>
        <Answers answers={answers} />
      </> : <div className={styles.locked} data-cue-clear=""><LockKeyhole size={19} aria-hidden="true" />
        <p>Enter your access code to see guest details, submitted answers and supporting documents.</p></div>}
      <Card title="Report history" description="Latest activity first.">
        {events.length ? <ol className={styles.timeline} aria-label="Report history">{events.map(event => <li key={event.id} data-cue-clear="">
          <strong>{historyLabels[event.action?.toUpperCase()] || upperFirst(event.action?.toLowerCase().replace(/_/g, ' ')) || 'Report updated'}</strong>
          {event.createdAt && <span><time dateTime={event.createdAt}>{<Timestamp value={event.createdAt} />}</time></span>}
        </li>)}</ol> : <p className={styles.empty}>No report history yet.</p>}
      </Card>
    </div>
  </>;
}
