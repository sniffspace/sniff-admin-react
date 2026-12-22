import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import type { Id } from '@/types';
import { Badge, Button } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState, ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatWallClock } from '@/lib/format';
import { customerKeys, customersApi } from './api';
import type { SessionRow } from './api';
import styles from './Customers.module.css';

const KINDS: Record<string, string> = { web: 'Website', app: 'App' };

/**
 * The times of one session in a sentence: an active one says when it ends by itself, an ended one when it ended.
 *
 * @param s - The session.
 * @returns The line under the session's name.
 */
function timesOf(s: SessionRow): string {
  const lastUsed = s.last_active_at ? formatWallClock(s.last_active_at) : null;
  const firstSeen = s.first_seen ? ` · first seen ${formatWallClock(s.first_seen)}` : '';
  if (s.active) return `${lastUsed ? `Last used ${lastUsed}` : 'Last used: not recorded'}${firstSeen}${s.expires_at ? ` · ends ${formatWallClock(s.expires_at)} if the app is not used` : ''}`;
  const ended = s.expires_at ? `Ended ${formatWallClock(s.expires_at)}` : 'Ended, time not recorded';
  /* The last use is the device's: when it comes after this session ended, it belongs to a later sign-in. Both
     values are Sydney wall-clock readings in the same form, so they compare as text. */
  if (lastUsed && s.expires_at && s.last_active_at! > s.expires_at) return `${ended} · the device was used again on ${lastUsed}, after this session ended${firstSeen}`;
  return `${ended} · ${lastUsed ? `last used ${lastUsed}` : 'last used: not recorded'}${firstSeen}`;
}

/**
 * Where the customer is signed in to the app, and signing them out (one device or all). The sessions are read in
 * two groups, the active ones first, so it is plain which are in use (owner, 22 Dec 2026).
 *
 * @param props - The customer's id and name.
 * @returns The Sessions tab.
 */
export function CustomerSessions({ customerId, name }: { customerId: Id; name: string }) {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<SessionRow | 'all' | null>(null);
  const query = useQuery({ queryKey: customerKeys.sessions(customerId), queryFn: ({ signal }) => customersApi.sessions(customerId, signal) });
  const signOut = useMutation({
    mutationFn: (sessionId?: number) => customersApi.signOut(customerId, sessionId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: customerKeys.sessions(customerId) }),
  });

  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <PawLoader layout="section" label="Loading sessions…" />;
  const { rows } = query.data;
  const activeRows = rows.filter((s) => s.active);
  const endedRows = rows.filter((s) => !s.active);
  const active = activeRows.length;
  /**
   * One group of sessions under its own heading.
   *
   * @param key - The group, used for the heading's id.
   * @param title - The heading, with the count.
   * @param list - The sessions of the group.
   * @param hint - A line under the heading, when the group needs one.
   * @returns The group, or nothing when it is empty.
   */
  const group = (key: string, title: string, list: SessionRow[], hint?: string) =>
    list.length ? (
      <section aria-labelledby={`sessions-${key}`} className={styles.sessionGroup}>
        <h3 id={`sessions-${key}`}>{title}</h3>
        {hint ? <p className={styles.channelHint}>{hint}</p> : null}
        <ul className={styles.messages}>
          {list.map((s) => (
            <li key={s.id} className={styles.message}>
              <div className={styles.messageHead}>
                <span className={styles.sessionName}>
                  <strong>{s.device}</strong>
                  <span>{[s.kind ? KINDS[s.kind] : '', s.device_ref ? `device ${s.device_ref}` : ''].filter(Boolean).join(' · ')}</span>
                </span>
                <span className={styles.rowActions}>
                  {s.active ? <Badge tone="success" dot>Active now</Badge> : <Badge>Ended</Badge>}
                  {/* An ended session is already closed, so there is nothing to sign out of. */}
                  {s.active ? (
                    <Button size="sm" variant="secondary" onClick={() => setTarget(s)} aria-label={`Sign out of ${s.device}`}>
                      Sign out
                    </Button>
                  ) : null}
                </span>
              </div>
              <div className={styles.messageMeta}>{timesOf(s)}</div>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const confirm = async () => {
    if (!target) return;
    try {
      const result = await signOut.mutateAsync(target === 'all' ? undefined : target.id);
      toast.success(target === 'all' ? `${name} is signed out` : 'Signed out of that device', `${result.ended} session${result.ended === 1 ? '' : 's'} ended.`);
    } catch (error) {
      toast.error('Not signed out', messageOf(error));
    }
    setTarget(null);
  };

  return (
    <div>
      <div className={styles.tabHead}>
        <p className={styles.channelHint}>
          {active ? `Signed in on ${active} device${active === 1 ? '' : 's'} right now.` : 'Not signed in on any device right now.'} A session ends by itself when the app is not
          used for a while. Times are Sydney time.
        </p>
        {active ? (
          <Button variant="dangerQuiet" size="sm" icon={<LogOut size={14} aria-hidden="true" />} onClick={() => setTarget('all')}>
            Sign out everywhere
          </Button>
        ) : null}
      </div>
      {!rows.length ? <EmptyState title="No sessions" message="They have not signed in to the new app, or every session has ended." /> : null}
      {group('active', `Active now (${active})`, activeRows)}
      {group('ended', `Ended (${endedRows.length})`, endedRows, 'An ended session cannot be used again: the person signs in again on that device. Ended sessions leave this list by themselves.')}
      <ConfirmDialog
        open={Boolean(target)}
        tone="danger"
        title={target === 'all' ? `Sign ${name} out everywhere?` : 'Sign out of this device?'}
        message={`${target === 'all' ? `Every app session of ${name} ends` : 'This app session ends'}; an open app notices within about a minute and asks them to sign in again. Their account is not changed and nothing is sent to them.`}
        confirmLabel="Sign out"
        busy={signOut.isPending}
        onCancel={() => setTarget(null)}
        onConfirm={confirm}
      />
    </div>
  );
}
