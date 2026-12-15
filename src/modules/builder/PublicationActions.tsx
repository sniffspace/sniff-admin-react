import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, RotateCcw, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DatePicker } from '@/components/common/DatePicker';
import { Modal } from '@/components/common/Modal';
import { Timestamp } from '@/components/common/Timestamp';
import { Button } from '@/components/ui';
import { toast } from '@/hooks/useToast';
import { siteToday } from '@/lib/day';
import { formatWallClock } from '@/lib/format';
import { builderApi, type BuilderEntry, type BuilderKind } from './api';
import styles from './PublicationActions.module.css';

const TIMES = Array.from({ length: 48 }, (_, half) => `${String(Math.floor(half / 2)).padStart(2, '0')}:${half % 2 ? '30' : '00'}`);

/** Writes a half hour the way the site writes a time, so 9:00 am is never read as evening. */
const timeLabel = (value: string) => `${Number(value.slice(0, 2)) % 12 || 12}${value.slice(2)} ${value < '12' ? 'am' : 'pm'}`;

interface Target { kind: BuilderKind; pageKey: string; entry: BuilderEntry }
interface Props extends Target {
  canEdit: boolean; canPublish: boolean;
  /** One more action of the same page, shown after these buttons. */
  children?: ReactNode;
}

/** Refreshes everything that shows a page's versions. */
function useRefresh() {
  const cache = useQueryClient();
  return () => Promise.all([['builder-entry'], ['builder-history'], ['builder-pages'], ['app-pages'], ['builder-canvas-parts']]
    .map(queryKey => cache.invalidateQueries({ queryKey })));
}

/** Asks for the Sydney day and time when the open draft goes live. */
function ScheduleDialog({ kind, pageKey, entry, onClose }: Target & { onClose: () => void }) {
  const refresh = useRefresh();
  const [day, setDay] = useState('');
  const [time, setTime] = useState('09:00');
  const [missing, setMissing] = useState(false);
  const schedule = useMutation({
    mutationFn: () => builderApi.schedule(kind, pageKey, entry.draft_token, `${day} ${time}:00`),
    onSuccess: async () => {
      await refresh();
      toast.success('Draft scheduled', formatWallClock(`${day} ${time}:00`) + ' (Sydney time)');
      onClose();
    },
  });
  const problem = missing && !day ? 'Choose a day.' : schedule.error?.message;
  return <Modal open size="sm" title="Schedule draft" busy={schedule.isPending} onClose={onClose}
    description={`Version ${entry.draft?.version} replaces whatever is published at that time.`}
    footer={<>
      <Button disabled={schedule.isPending} onClick={onClose}>Cancel</Button>
      <Button variant="primary" loading={schedule.isPending} onClick={() => { setMissing(!day); if (day) schedule.mutate(); }}>Schedule</Button>
    </>}>
    <div className={styles.fields}>
      <div>
        <label htmlFor="schedule-day">Day</label>
        <DatePicker id="schedule-day" label="Day" value={day} min={siteToday()} invalid={Boolean(problem)} describedBy="schedule-problem"
          onChange={value => { setDay(value); schedule.reset(); }} />
      </div>
      <div>
        <label htmlFor="schedule-time">Time (Sydney)</label>
        <select id="schedule-time" value={time} aria-describedby="schedule-problem" onChange={event => { setTime(event.target.value); schedule.reset(); }}>
          {TIMES.map(value => <option key={value} value={value}>{timeLabel(value)}</option>)}
        </select>
      </div>
    </div>
    <p id="schedule-problem" role={problem ? 'alert' : undefined} className={styles.problem}>{problem}</p>
  </Modal>;
}

/** Makes a draft from an earlier published version, so it can be checked first. The server restores no other kind. */
function RestoreDialog({ kind, pageKey, entry, onClose }: Target & { onClose: () => void }) {
  const refresh = useRefresh();
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<number | null>(null);
  const history = useQuery({ queryKey: ['builder-history', kind, pageKey, 'restore', page], queryFn: ({ signal }) => builderApi.history(kind, pageKey, page, signal) });
  const rows = (history.data?.rows ?? []).filter(row => row.state === 'published');
  const version = chosen ?? rows[0]?.version;
  const restore = useMutation({
    mutationFn: (value: number) => builderApi.restore(kind, pageKey, entry.draft_token, value),
    onSuccess: async (_saved, value) => {
      await refresh();
      toast.success(`Version ${value} restored as a draft`, 'Check it, then publish it.');
      onClose();
    },
  });
  const problem = restore.error ?? history.error;
  const more = (history.data?.total ?? 0) > page * 25;
  return <Modal open size="sm" title="Restore a version" busy={restore.isPending} onClose={onClose}
    description={entry.draft ? `This replaces your open draft, version ${entry.draft.version}. The published version does not change.`
      : 'This makes a new draft. The published version does not change.'}
    footer={<>
      <Button disabled={restore.isPending} onClick={onClose}>Cancel</Button>
      <Button variant="primary" loading={restore.isPending} disabled={version === undefined} onClick={() => { if (version !== undefined) restore.mutate(version); }}>Restore as draft</Button>
    </>}>
    {history.isPending ? <p role="status">Loading versions…</p> : <div className={styles.fields}>
      {rows.length > 0 ? <div>
        <label htmlFor="restore-version">Version</label>
        <select id="restore-version" value={version} onChange={event => setChosen(Number(event.target.value))}>
          {rows.map(row => <option key={row.version} value={row.version}>
            {`Version ${row.version} · ${row.is_live ? 'Published now' : 'Published'} · ${formatWallClock(row.published_date ?? row.updated_date)}`}
          </option>)}
        </select>
      </div> : !history.error && <p>No published versions here.</p>}
      {(more || page > 1) && <div className={styles.row}>
        <Button size="sm" disabled={page === 1} onClick={() => { setPage(page - 1); setChosen(null); }}>Newer versions</Button>
        <Button size="sm" disabled={!more} onClick={() => { setPage(page + 1); setChosen(null); }}>Older versions</Button>
      </div>}
    </div>}
    {problem && <p role="alert" className={styles.problem}>{problem.message}</p>}
  </Modal>;
}

/**
 * Schedules, discards and restores versions of a page or a shared part, and lists what is waiting to go live.
 *
 * @param props - The page, its current versions and what this admin may do.
 * @returns The actions that apply now, or nothing.
 */
export function PublicationActions({ canEdit, canPublish, children, ...target }: Props) {
  const { kind, pageKey, entry } = target;
  const refresh = useRefresh();
  const [dialog, setDialog] = useState<'schedule' | 'restore' | 'discard' | { cancel: number } | null>(null);
  const close = () => setDialog(null);
  const failed = (title: string) => (error: Error) => { toast.error(title, error.message); void refresh(); };
  const discard = useMutation({
    mutationFn: () => builderApi.discard(kind, pageKey, entry.draft_token),
    onSuccess: async () => { await refresh(); toast.success('Draft discarded', 'The published version did not change.'); },
    onError: failed('The draft was not discarded'),
    onSettled: close,
  });
  const cancel = useMutation({
    mutationFn: (version: number) => builderApi.cancelSchedule(kind, pageKey, version),
    onSuccess: async (_data, version) => { await refresh(); toast.success('Schedule cancelled', `Version ${version} is a draft again.`); },
    onError: failed('The schedule was not cancelled'),
    onSettled: close,
  });
  const cancelling = typeof dialog === 'object' && dialog ? dialog.cancel : 0;
  return <>
    {entry.scheduled.length > 0 && <ul className={styles.scheduled}>{entry.scheduled.map(item => <li key={item.version}>
      <span>Version {item.version} goes live <Timestamp wall value={item.publish_at} /> (Sydney time) and replaces whatever is published then.</span>
      {canPublish && <Button size="sm" aria-label={`Cancel schedule for version ${item.version}`} onClick={() => setDialog({ cancel: item.version })}>Cancel schedule</Button>}
    </li>)}</ul>}
    <div className={styles.row}>
      {canPublish && entry.draft && <Button icon={<CalendarClock size={16} aria-hidden="true" />} onClick={() => setDialog('schedule')}>Schedule draft</Button>}
      {canEdit && entry.live_version > 0 && <Button icon={<RotateCcw size={16} aria-hidden="true" />} onClick={() => setDialog('restore')}>Restore a version</Button>}
      {canEdit && entry.draft && <Button variant="dangerQuiet" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setDialog('discard')}>Discard draft</Button>}
      {children}
    </div>
    {dialog === 'schedule' && <ScheduleDialog {...target} onClose={close} />}
    {dialog === 'restore' && <RestoreDialog {...target} onClose={close} />}
    <ConfirmDialog open={dialog === 'discard'} tone="danger" title="Discard this draft?" confirmLabel="Discard draft" cancelLabel="Keep draft"
      message={`Version ${entry.draft?.version ?? ''} will be closed. ${entry.live_version ? 'Visitors keep seeing the published version.' : 'This page has not been published yet.'}`}
      busy={discard.isPending} onCancel={close} onConfirm={() => { if (!discard.isPending) discard.mutate(); }} />
    <ConfirmDialog open={cancelling > 0} title="Cancel this schedule?" confirmLabel="Cancel schedule" cancelLabel="Keep schedule"
      message={`Version ${cancelling} will not go live by itself. It becomes the open draft again.`}
      busy={cancel.isPending} onCancel={close} onConfirm={() => { if (!cancel.isPending) cancel.mutate(cancelling); }} />
  </>;
}
