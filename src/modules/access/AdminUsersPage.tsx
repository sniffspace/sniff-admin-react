import { useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, Pencil, Power, ShieldOff, UserPlus } from 'lucide-react';
import type { ColumnDef, FilterDef, Flag, Id, RowActionDef } from '@/types';
import { PageHead, Badge, Button, LinkButton, Card, Field, inputClassName, selectClassName } from '@/components/ui';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { Modal } from '@/components/common/Modal';
import { useServerTable } from '@/hooks/useServerTable';
import { toast } from '@/hooks/useToast';
import { useAuth } from '@/context/useAuth';
import { ApiError, messageOf } from '@/lib/http';
import { ADMIN_STATUS, accessApi, accessKeys, adminStatus } from './api';
import type { AdminUser } from './api';
import styles from './Access.module.css';
import accountStyles from './NewAdmin.module.css';

const TABLE = {
  sortable: ['id', 'firstname', 'last_login_time'] as const,
  defaultSort: 'id',
  defaultOrder: 'asc' as const,
  filterKeys: ['role_id', 'active', 'two_fa'] as const,
};

const fullName = (u: AdminUser) => [u.firstname, u.lastname].filter(Boolean).join(' ') || `Account ${u.id}`;

export default function AdminUsersPage() {
  const { can, user: me } = useAuth();
  const canEdit = can('admins.edit');
  const queryClient = useQueryClient();
  const table = useServerTable(TABLE);

  useEffect(() => {
    document.title = 'Admin users · SniffSpace Admin';
  }, []);

  const roles = useQuery({ queryKey: accessKeys.roles, queryFn: ({ signal }) => accessApi.roles(signal) });
  const list = useQuery({
    queryKey: accessKeys.admins(table.key),
    queryFn: ({ signal }) => accessApi.admins(table.queryParams, signal),
    placeholderData: keepPreviousData,
  });

  const roleOptions = useMemo(() => (roles.data?.rows ?? []).map((r) => ({ value: String(r.id), label: r.name })), [roles.data]);
  const manageable = (roles.data?.rows ?? []).filter(role => role.permissions.every(key => can(key)));
  const assignableRoles = manageable.map(role => ({ value: String(role.id), label: role.name }));
  const canManage = (u: AdminUser) => manageable.some(role => String(role.id) === String(u.role?.id));
  const filters: FilterDef[] = useMemo(
    () => [
      { key: 'role_id', label: 'Role', type: 'select', options: roleOptions },
      { key: 'active', label: 'Status', type: 'select', options: [{ value: '1', label: 'Active' }, { value: '0', label: 'Deactivated' }] },
      { key: 'two_fa', label: 'Email code', type: 'select', options: [{ value: '1', label: 'On' }, { value: '0', label: 'Off' }] },
    ],
    [roleOptions],
  );

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: accessKeys.adminsAll });
    void queryClient.invalidateQueries({ queryKey: accessKeys.roles });
  };

  /* One mutation shape for every row action: the API's own message in a toast. */
  const act = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: refresh,
  });
  const runAction = async (run: () => Promise<unknown>, success: string) => {
    try {
      await act.mutateAsync(run);
      toast.success(success);
    } catch (error) {
      toast.error('That did not work', messageOf(error));
    }
  };

  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [granting, setGranting] = useState(false);

  const columns: ColumnDef<AdminUser>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '80px' },
    {
      key: 'firstname',
      label: 'Name',
      sortable: true,
      render: (u) => (
        <span className={styles.nameCell}>
          {fullName(u)}
          {u.id === me?.id ? <Badge>You</Badge> : null}
        </span>
      ),
    },
    { key: 'email', label: 'Email', render: (u) => <span className="text-muted">{u.email || (u.identity === 'masked' ? 'Hidden' : '—')}</span> },
    { key: 'role', label: 'Role', render: (u) => (u.role ? <Badge>{u.role.name}</Badge> : '—') },
    {
      key: 'active',
      label: 'Status',
      render: (u) => <Badge tone={adminStatus(u).tone} dot>{adminStatus(u).label}</Badge>,
    },
    {
      key: 'is_2fa_enable',
      label: 'Email code',
      render: (u) => (u.is_2fa_enable === '1' ? <Badge tone="brand">On</Badge> : <Badge>Off</Badge>),
    },
    { key: 'last_login_time', label: 'Last sign-in', type: 'datetime', sortable: true },
  ];

  const isSelf = (u: AdminUser) => u.id === me?.id;
  const rowActions: RowActionDef<AdminUser>[] = canEdit
    ? [
        { key: 'edit', label: 'Edit admin user', show: canManage, icon: <Pencil size={16} aria-hidden="true" />, onSelect: (u) => setEditing(u) },
        {
          key: 'deactivate',
          label: 'Deactivate',
          icon: <Power size={16} aria-hidden="true" />,
          tone: 'danger',
          show: (u) => canManage(u) && u.active === '1' && !isSelf(u),
          confirm: (u) => ({
            title: 'Deactivate this admin?',
            message: `${fullName(u)} will be signed out of the admin panel at once and will not be able to sign in again until reactivated.`,
            confirmLabel: 'Deactivate',
          }),
          onSelect: (u) => runAction(() => accessApi.updateAdmin(u.id, { active: '0' }), `${fullName(u)} has been deactivated.`),
        },
        {
          key: 'activate',
          label: 'Activate',
          icon: <Power size={16} aria-hidden="true" />,
          show: (u) => canManage(u) && u.active === '0',
          onSelect: (u) => runAction(() => accessApi.updateAdmin(u.id, { active: '1' }), `${fullName(u)} has been activated.`),
        },
        {
          key: 'signout',
          show: canManage,
          label: 'Sign out everywhere',
          icon: <LogOut size={16} aria-hidden="true" />,
          confirm: (u) => ({
            title: 'Sign out everywhere?',
            message: `Every open admin-panel session of ${fullName(u)} ends now. They can sign in again straight away.`,
            confirmLabel: 'Sign out',
          }),
          onSelect: async (u) => {
            try {
              const r = await act.mutateAsync(() => accessApi.signOutAdmin(u.id));
              const ended = (r as { ended: number }).ended;
              toast.success(ended ? `${ended} session${ended === 1 ? '' : 's'} ended.` : 'There were no open sessions.');
            } catch (error) {
              toast.error('That did not work', messageOf(error));
            }
          },
        },
        {
          key: 'remove',
          label: 'Remove admin access',
          icon: <ShieldOff size={16} aria-hidden="true" />,
          tone: 'danger',
          show: (u) => canManage(u) && !isSelf(u),
          confirm: (u) => ({
            title: 'Remove admin access?',
            message: `${fullName(u)} becomes a customer account again and is signed out of the admin panel. Their account, bookings and listings are not touched.`,
            confirmLabel: 'Remove access',
          }),
          onSelect: (u) => runAction(() => accessApi.revokeAdmin(u.id), `Admin access removed from ${fullName(u)}.`),
        },
      ]
    : [];

  return (
    <>
      <PageHead
        title="Admin users"
        subtitle="People who can sign in to this admin panel, their role and their sign-in settings."
        crumbs={[{ label: 'System' }, { label: 'Admin users' }]}
        actions={
          <>
          <LinkButton to="/roles">Roles and permissions</LinkButton>
          {canEdit && assignableRoles.length > 0 && (
            <>
              <Button onClick={() => setGranting(true)}>Give admin access</Button>
              <LinkButton to="/admins/new" variant="primary" icon={<UserPlus size={16} aria-hidden="true" />}>New admin user</LinkButton>
            </>
          )}
          </>
        }
      />
      <IdentityAccessBar />
      {roles.error && <p className={styles.formError} role="alert">Roles could not be loaded. <Button onClick={() => void roles.refetch()}>Try again</Button></p>}
      {canEdit && roles.data && !manageable.length && <p className={styles.note}>No roles are available to assign with your level of access.</p>}
      <div className={styles.filters}>
        <FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} placeholder="Search by name, role or ID" label="Search admin users" />}
          filters={filters}
          values={table.params.filters}
          onChange={table.setFilter}
          onClear={table.clearFilters}
          activeCount={table.activeFilterCount}
          aside={<RowLegend items={Object.values(ADMIN_STATUS)} />}
        />
      </div>
      <Card flush>
        <ServerTable<AdminUser>
          columns={columns}
          result={list.data}
          isLoading={list.isPending}
          isFetching={list.isFetching}
          error={list.error}
          onRetry={() => void list.refetch()}
          sortBy={table.params.sort}
          sortOrder={table.params.order}
          onSort={table.sort}
          onPage={table.setPage}
          onPerPage={table.setPerPage}
          rowActions={rowActions}
          rowTone={(u) => adminStatus(u).tone}
          emptyTitle="No admin users yet"
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
          onClearFilters={() => {
            table.clearFilters();
            table.setSearch('');
          }}
        />
      </Card>

      {editing ? (
        <EditAdminModal
          admin={editing}
          isSelf={isSelf(editing)}
          roleOptions={assignableRoles}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            refresh();
            toast.success(`${fullName(saved)} has been saved.`);
          }}
        />
      ) : null}
      {granting ? (
        <GrantAdminModal
          roleOptions={assignableRoles}
          onClose={() => setGranting(false)}
          onGranted={(message) => {
            setGranting(false);
            refresh();
            toast.success('Admin access given', message);
          }}
        />
      ) : null}
    </>
  );
}

function EditAdminModal({
  admin,
  isSelf,
  roleOptions,
  onClose,
  onSaved,
}: {
  admin: AdminUser;
  isSelf: boolean;
  roleOptions: { value: string; label: string }[];
  onClose: () => void;
  onSaved: (saved: AdminUser) => void;
}) {
  const [roleId, setRoleId] = useState(String(admin.role?.id ?? ''));
  const [active, setActive] = useState<Flag>(admin.active);
  const [twoFa, setTwoFa] = useState<Flag>(admin.is_2fa_enable);
  const [error, setError] = useState('');
  const save = useMutation({ mutationFn: (body: { roll_id?: Id; active?: Flag; is_2fa_enable?: Flag }) => accessApi.updateAdmin(admin.id, body) });

  const submitting = useRef(false);
  const submit = async () => {
    if (submitting.current) return;
    const body: { roll_id?: Id; active?: Flag; is_2fa_enable?: Flag } = {};
    if (roleId && Number(roleId) !== admin.role?.id) body.roll_id = Number(roleId);
    if (active !== admin.active) body.active = active;
    if (twoFa !== admin.is_2fa_enable) body.is_2fa_enable = twoFa;
    if (!Object.keys(body).length) {
      setError('Nothing has changed.');
      return;
    }
    setError('');
    submitting.current = true;
    try {
      onSaved(await save.mutateAsync(body));
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <Modal
      open
      title={`Edit ${fullName(admin)}`}
      description={`Account ${admin.id}`}
      onClose={onClose}
      busy={save.isPending}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : null}
      <Field label="Role" hint={isSelf ? 'You cannot change your own role.' : undefined}>
        {({ id, describedBy }) => (
          <select id={id} className={selectClassName} value={roleId} onChange={(e) => setRoleId(e.target.value)} disabled={isSelf} aria-describedby={describedBy}>
            {roleOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Status" hint={isSelf ? 'You cannot deactivate your own account.' : 'A deactivated admin is signed out at once.'}>
        {({ id, describedBy }) => (
          <select id={id} className={selectClassName} value={active} onChange={(e) => setActive(e.target.value as Flag)} disabled={isSelf} aria-describedby={describedBy}>
            <option value="1">Active</option>
            <option value="0">Deactivated</option>
          </select>
        )}
      </Field>
      <Field label="Email code at sign-in" hint="When on, a 6-digit code is emailed after the password is accepted.">
        {({ id, describedBy }) => (
          <select id={id} className={selectClassName} value={twoFa} onChange={(e) => setTwoFa(e.target.value as Flag)} aria-describedby={describedBy}>
            <option value="1">On</option>
            <option value="0">Off</option>
          </select>
        )}
      </Field>
    </Modal>
  );
}

/**
 * Finds a verified account under the current identity access window.
 * @param {object} props - Selection callback and currently entered account number.
 * @returns {React.ReactElement} Search and selectable results.
 */
function ExistingAccountPicker({ onSelect, selected }: { onSelect: (id: string) => void; selected: string }) {
  const { revealed } = useIdentityAccess();
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const query = term.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const ready = query.length >= 2 && query === search && !/[<>]/.test(query);
  const results = useQuery({
    queryKey: ['admins', 'candidates', search, page, revealed],
    queryFn: ({ signal }) => accessApi.candidates(search, page, signal),
    enabled: ready,
    gcTime: 0,
  });
  const data = ready && (!results.data?.identity_revealed || revealed) ? results.data : undefined;
  return (
    <div className={accountStyles.picker}>
      <Field label="Search existing accounts" hint="Enter at least two characters of a name, email or account number."
        error={/[<>]/.test(query) ? 'Remove angle brackets from your search.' : undefined}>
        {({ id, describedBy, invalid }) => (
          <input id={id} type="search" maxLength={100} autoComplete="off" className={inputClassName}
            value={term} aria-describedby={describedBy} aria-invalid={invalid || undefined}
            onChange={event => { setTerm(event.target.value); setPage(1); onSelect(''); }} />
        )}
      </Field>
      {ready && results.isPending && <p role="status">Searching accounts…</p>}
      {ready && results.error && <p role="alert">Search unavailable. <Button onClick={() => void results.refetch()}>Try again</Button></p>}
      {data?.notice && <p role="status">{data.notice}</p>}
      {data && !data.rows.length && <p role="status">No active accounts with a verified email on this page.</p>}
      {data && data.rows.length > 0 && (
        <ul aria-label="Matching accounts" className={accountStyles.matches}>
          {data.rows.map(row => (
            <li key={row.id}>
              <button type="button" aria-pressed={selected === String(row.id)} onClick={() => onSelect(String(row.id))}>
                <span><strong>{row.label}</strong> {row.detail}</span>
                <span>#{row.id}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data && (page > 1 || data.has_more) && (
        <div className={accountStyles.actions}>
          <Button disabled={page === 1} onClick={() => { setPage(page - 1); onSelect(''); }}>Previous</Button>
          <Button disabled={!data.has_more} onClick={() => { setPage(page + 1); onSelect(''); }}>Next</Button>
        </div>
      )}
    </div>
  );
}

function GrantAdminModal({
  roleOptions,
  onClose,
  onGranted,
}: {
  roleOptions: { value: string; label: string }[];
  onClose: () => void;
  onGranted: (message: string) => void;
}) {
  const [userId, setUserId] = useState('');
  const [roleId, setRoleId] = useState('');
  const [errors, setErrors] = useState<{ user_id?: string; roll_id?: string; form?: string }>({});
  const grant = useMutation({ mutationFn: (body: { user_id: Id; roll_id: Id }) => accessApi.grantAdmin(body) });

  const submitting = useRef(false);
  const submit = async () => {
    if (submitting.current) return;
    const next: typeof errors = {};
    const id = Number(userId);
    if (!userId.trim()) next.user_id = 'Enter the account ID.';
    else if (!Number.isInteger(id) || id < 1) next.user_id = 'The account ID is a whole number.';
    else if (id > 2_147_483_647) next.user_id = 'The account ID cannot exceed 2,147,483,647.';
    if (!roleOptions.some(option => option.value === roleId)) next.roll_id = 'Choose a role.';
    setErrors(next);
    if (Object.keys(next).length) return;
    submitting.current = true;
    try {
      await grant.mutateAsync({ user_id: id, roll_id: Number(roleId) });
      const roleName = roleOptions.find((o) => o.value === roleId)?.label ?? 'an admin';
      onGranted(`Account ${id} is now ${roleName}. They sign in with their own SniffSpace email and password.`);
    } catch (cause) {
      const field = cause instanceof ApiError ? (cause.body as { data?: { field?: string } } | undefined)?.data?.field : undefined;
      setErrors(field === 'user_id' || field === 'roll_id' ? { [field]: messageOf(cause) } : { form: messageOf(cause) });
    } finally {
      submitting.current = false;
    }
  };

  return (
    <Modal
      open
      size="md"
      title="Give admin access"
      description="Choose an existing SniffSpace account or enter its ID. They keep their current sign-in details."
      onClose={onClose}
      busy={grant.isPending}
      footer={
        <>
          <Button onClick={onClose} disabled={grant.isPending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={grant.isPending}>
            Give access
          </Button>
        </>
      }
    >
      {errors.form ? (
        <p className={styles.formError} role="alert">
          {errors.form}
        </p>
      ) : null}
      <ExistingAccountPicker selected={userId} onSelect={id => { setUserId(id); setErrors({}); }} />
      <Field label="Account ID" required error={errors.user_id} hint="Shown on the customer's record.">
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            className={inputClassName}
            inputMode="numeric"
            maxLength={10}
            value={userId}
            onChange={(e) => setUserId(e.target.value.replace(/\D/g, '').slice(0, 10))}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
          />
        )}
      </Field>
      <Field label="Role" required error={errors.roll_id}>
        {({ id, describedBy, invalid }) => (
          <select id={id} className={selectClassName} value={roleId} onChange={(e) => setRoleId(e.target.value)} aria-describedby={describedBy} aria-invalid={invalid || undefined}>
            <option value="">Choose a role</option>
            {roleOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </Field>
    </Modal>
  );
}
