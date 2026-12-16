import { useContext, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ChevronRight, Columns3 } from 'lucide-react';
import { Button } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { useAuth } from '@/context/useAuth';
import { MODULES, moduleByKey } from '@/data/modules';
import { LIBRARY, libraryPath, type LibraryKind } from '@/modules/builder/library';
import type { Permission } from '@/types';
import { http } from '@/lib/http';
import type { RoleSummary } from '@/modules/access/api';
import { ColumnContext, type Snapshot } from './columnModel';
import styles from './Columns.module.css';

/**
 * Keeps the system switch available even when all table pickers are disabled.
 * @returns A confirmed settings action for authorised administrators.
 */
export function ColumnVisibilitySwitch() {
  const session = useContext(ColumnContext);
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const enabled = session?.state?.enabled;
  const save = useMutation({
    mutationFn: (next: boolean) => http.put<{ enabled: boolean }>('/column-visibility/settings', { enabled: next }),
    onSuccess: result => {
      if (session) client.setQueryData<Snapshot>(session.queryKey, current => current && { ...current, enabled: result.enabled });
      void client.invalidateQueries({ queryKey: ['column-visibility'] });
      setOpen(false);
    },
  });
  if (!session || !can('settings.edit', 'admins.view')) return null;
  if (session.failed) return <Button onClick={session.retry}>Retry column settings</Button>;
  if (enabled === undefined) return null;
  const verb = enabled ? 'Switch off' : 'Switch on';
  return <div className={styles.setting} data-cue-clear="">
    <Columns3 size={19} aria-hidden="true" />
    <div><strong>Column visibility</strong><p>Let admins customise the columns in their lists.</p></div>
    <button type="button" role="switch" aria-checked={enabled} aria-label="Column visibility" className={styles.switch}
      onClick={() => { save.reset(); setOpen(true); }}><span aria-hidden="true" />{enabled ? 'On' : 'Off'}</button>
    <Modal open={open} onClose={() => setOpen(false)} busy={save.isPending} title={verb + ' column visibility?'}
      footer={<><Button disabled={save.isPending} onClick={() => setOpen(false)}>Cancel</Button>
        <Button variant="primary" loading={save.isPending} onClick={() => save.mutate(!enabled)}>{verb}</Button></>}>
      <p>{enabled ? 'All admins will see their permitted columns. Saved choices will be kept for later.'
        : 'Each list will use personal preferences first, then the role default. Access permissions stay the same.'}</p>
      {save.isError && <p role="alert">Settings could not be saved. Please try again.</p>}
    </Modal>
  </div>;
}

/**
 * Takes a role manager to a live list so the form always uses its real permitted columns.
 * @param props - The saved role. Unsaved grants cannot open extra lists.
 * @returns Authorised lists for the selected role.
 */
export function RoleColumnDefaults({ role }: { role: RoleSummary }) {
  const { can } = useAuth();
  const session = useContext(ColumnContext);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  if (!session?.state?.enabled || !can('admins.view', 'roles.edit')) return null;
  const allowed = (permission: Permission) => can(permission) && (role.full_access || role.permissions.includes(permission));
  const lists = [
    ...MODULES.filter(item => !['roles', 'bookingCalendar', 'dashboard', 'chat', 'comms', 'settings', 'lookups'].includes(item.key)
      && allowed(item.permission)),
    ...(allowed('finance.view') ? [
      { key: 'guestLedger', label: 'Guest transactions', path: moduleByKey('transactions').path + '?view=guest' },
    ] : []),
    ...(allowed('pages.view') && allowed('builder.view') ? [
      ...Object.entries(LIBRARY).map(([key, item]) => ({ key, label: item.many, path: libraryPath(key as LibraryKind) })),
      { key: 'redirects', label: 'Redirects', path: moduleByKey('pages').path + '/site/redirects' },
    ] : []),
  ].filter(item => item.label.toLowerCase().includes(term.trim().toLowerCase()));
  return <div className={styles.setting + ' ' + styles.defaults} data-cue-clear="">
    <Columns3 size={19} aria-hidden="true" />
    <div><strong>Column visibility</strong><p>Choose the starting layout for {role.name}. Personal choices take priority.</p></div>
    <Button onClick={() => { setTerm(''); setOpen(true); }} aria-haspopup="dialog">Set default columns</Button>
    <Modal open={open} title="Default columns" description={'Choose a list to edit its columns for ' + role.name + '.'}
      onClose={() => setOpen(false)} footer={<Button onClick={() => setOpen(false)}>Close</Button>}>
      <input className={styles.search} type="search" maxLength={100} placeholder="Search lists" aria-label="Search lists"
        value={term} onChange={event => setTerm(event.target.value)} />
      <div className={styles.choices}>
        {lists.map(item => <Link key={item.key} to={item.path} state={{ columnRole: Number(role.id) }}>
          <span>{item.label}</span><ChevronRight size={16} aria-hidden="true" /></Link>)}
        {!lists.length && <p role="status">No available lists match this search.</p>}
      </div>
    </Modal>
  </div>;
}
