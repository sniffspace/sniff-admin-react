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

/** Where the customer is signed in to the app, and signing them out (one device or all). */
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
  const { rows, active } = query.data;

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
          {active ? `Signed in on ${active} device${active === 1 ? '' : 's'}.` : 'Not signed in on any device right now.'} A session ends by itself when the app is not used for a
          while. Times are Sydney time.
        </p>
        {rows.length ? (
          <Button variant="dangerQuiet" size="sm" icon={<LogOut size={14} aria-hidden="true" />} onClick={() => setTarget('all')}>
            Sign out everywhere
          </Button>
        ) : null}
      </div>
      {!rows.length ? <EmptyState title="No sessions" message="They have not signed in to the new app, or every session has ended." /> : null}
      {rows.length ? (
        <ul className={styles.messages}>
          {rows.map((s) => (
            <li key={s.id} className={styles.message}>
              <div className={styles.messageHead}>
                <span className={styles.messageTitle}>
                  {s.device} {s.device_ref ? <span className="text-muted">{s.device_ref}</span> : null}
                </span>
                <span className={styles.rowActions}>
                  {s.active ? <Badge tone="success" dot>Active</Badge> : <Badge>Ended</Badge>}
                  <Button size="sm" variant="ghost" onClick={() => setTarget(s)} aria-label={`Sign out of ${s.device}`}>
                    Sign out
                  </Button>
                </span>
              </div>
              <div className={styles.messageMeta}>
                Last used {s.last_active_at ? formatWallClock(s.last_active_at) : 'not recorded'}
                {s.first_seen ? ` · first seen ${formatWallClock(s.first_seen)}` : ''}
                {s.active && s.expires_at ? ` · ends ${formatWallClock(s.expires_at)} if not used` : ''}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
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
