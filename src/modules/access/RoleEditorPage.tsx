import { useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Save, Trash2 } from 'lucide-react';
import type { Permission } from '@/types';
import { Badge, Button, Card, Field, PageHead, inputClassName, selectClassName } from '@/components/ui';
import { RoleColumnDefaults } from '@/components/columns/RoleColumns';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { PERMISSIONS, PERMISSION_GROUPS } from '@/data/permissions';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { accessApi, accessKeys } from './api';
import type { CatalogueEntry } from './api';
import styles from './Access.module.css';

const NAME_PATTERN = /^[A-Za-z0-9 &'’().,/-]+$/;

interface PermissionSelectionProps {
  keys: Permission[];
  checked: (key: Permission) => boolean;
  onSelect: (keys: Permission[], selected: boolean) => void;
  disabled: boolean;
  group?: string;
  filtered: boolean;
}

/**
 * Reflects the current selection for the editable permissions visible in one module or across all modules.
 * @param props - Eligible keys, checked state, selection handler and the scope of the control.
 * @returns A native checkbox with a mixed state, or the module name when all its permissions are locked.
 */
function PermissionSelection({ keys, checked, onSelect, disabled, group, filtered }: PermissionSelectionProps) {
  if (!keys.length) return group ?? null;
  const count = keys.filter(checked).length;
  const action = filtered ? 'Select all shown' : 'Select all';
  const name = group ? `${action} in ${group}` : filtered ? 'Select all shown permissions' : 'Select all editable permissions';
  return (
    <label className={styles.selectAll}>
      <input
        type="checkbox"
        aria-label={name}
        checked={count === keys.length}
        ref={input => { if (input) input.indeterminate = count > 0 && count < keys.length; }}
        disabled={disabled}
        onChange={event => onSelect(keys, event.target.checked)}
      />
      {group ?? name}
    </label>
  );
}

export default function RoleEditorPage() {
  const params = useParams();
  const isNew = params.id === 'new';
  const roleId = isNew ? 0 : Number(params.id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can, user: me, refresh: refreshSession } = useAuth();
  const canEdit = can('roles.edit');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [scope, setScope] = useState('all');

  const existing = useQuery({
    queryKey: accessKeys.role(roleId),
    queryFn: ({ signal }) => accessApi.role(roleId, signal),
    enabled: !isNew && Number.isInteger(roleId) && roleId > 0,
  });
  /* A new role still needs the catalogue (which permissions are assignable). */
  const catalogueQuery = useQuery({ queryKey: accessKeys.roles, queryFn: ({ signal }) => accessApi.roles(signal), enabled: isNew });

  const role = existing.data?.role;
  const catalogue: CatalogueEntry[] = useMemo(
    () => existing.data?.catalogue ?? catalogueQuery.data?.catalogue ?? [],
    [existing.data, catalogueQuery.data],
  );
  const assignable = useMemo(() => new Set(catalogue.filter((c) => c.assignable).map((c) => c.key)), [catalogue]);
  const linked = useMemo(() => new Map(catalogue.map(item => [item.key, item.linked_permissions ?? []])), [catalogue]);
  const fullOnly = useMemo(() => new Set(catalogue.filter(item => item.full_access_only !== false).map(item => item.key)), [catalogue]);
  const allowFull = PERMISSIONS.every(item => can(item.key));

  const [name, setName] = useState('');
  const [fullAccess, setFullAccess] = useState(false);
  const [chosen, setChosen] = useState<Set<Permission>>(new Set());
  const [errors, setErrors] = useState<{ name?: string; form?: string }>({});
  const [dirty, setDirty] = useState(false);
  const [closing, setClosing] = useState(false);
  const submitting = useRef(false);
  const leaving = useRef(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  /* Seed the form once per loaded role. */
  useEffect(() => {
    if (!role || dirty) return;
    setName(role.name);
    setFullAccess(role.full_access);
    setChosen(new Set(role.permissions));
    setDirty(false);
  }, [role, dirty]);

  useEffect(() => {
    document.title = `${isNew ? 'New role' : (role?.name ?? 'Role')} · SniffSpace Admin`;
  }, [isNew, role?.name]);

  /* Leaving with unsaved changes asks first. */
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);

  const isOwnRole = Boolean(role && me && String(role.id) === String(me.role.id));
  const broader = role && (role.full_access ? !allowFull : role.permissions.some(key => !can(key)));
  const readOnly = !canEdit || role?.access_type === 'exclude' || Boolean(broader);

  const ownAccess = (key: Permission) => isOwnRole && (key === 'admins.view' || key === 'roles.edit');
  /**
   * Checks each permission in a linked group against the current administrator's access.
   * @param key - The permission being considered.
   * @returns Whether the administrator may change this individual permission.
   */
  const canChange = (key: Permission) => assignable.has(key) && can(key) && !ownAccess(key);
  const editable = (key: Permission) => !readOnly && !fullAccess && canChange(key) && (linked.get(key) ?? []).every(canChange);
  const checked = (key: Permission) => fullAccess || chosen.has(key);
  const term = search.trim().toLowerCase();
  const shown = PERMISSIONS.filter(item =>
    (!moduleFilter || moduleFilter === item.group) &&
    (!term || [item.group, item.label, item.key].some(label => label.toLowerCase().includes(term))) &&
    (scope === 'all' || (scope === 'granted' && checked(item.key)) || (scope === 'available' && editable(item.key))
      || (scope === 'sensitive' && item.sensitive)),
  );
  const select = (keys: Permission[], on: boolean) => {
    if (readOnly || fullAccess || save.isPending || remove.isPending) return;
    setChosen(previous => {
      const next = new Set(previous);
      for (const key of keys.filter(editable).flatMap(k => [k, ...(linked.get(k) ?? [])])) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
    setDirty(true);
  };

  const save = useMutation({
    mutationFn: async () => {
      const permissions = PERMISSIONS.map((p) => p.key).filter((k) => chosen.has(k) && assignable.has(k) && can(k));
      if (isNew) return accessApi.createRole({ name: name.trim(), permissions });
      return accessApi.updateRole(roleId, { name: name.trim(), full_access: fullAccess, ...(fullAccess ? {} : { permissions }) });
    },
  });
  const remove = useMutation({ mutationFn: () => accessApi.deleteRole(roleId) });

  /**
   * Saves the selected permissions and optionally returns to the roles list.
   * @param close - Whether to leave the editor after a successful save.
   * @returns A promise that settles after the save or validation feedback.
   */
  const submit = async (close = false) => {
    if (submitting.current || readOnly || save.isPending || remove.isPending) return;
    const trimmed = name.trim();
    if (!trimmed) return setErrors({ name: 'Please enter a role name.' });
    if (trimmed.length < 2) return setErrors({ name: 'The role name needs at least 2 characters.' });
    if (!NAME_PATTERN.test(trimmed)) return setErrors({ name: "The role name can use letters, numbers, spaces and & ' ( ) . , / - only." });
    setErrors({});
    setClosing(close);
    submitting.current = true;
    try {
      const saved = await save.mutateAsync();
      queryClient.setQueryData(accessKeys.role(saved.role.id), { role: saved.role, catalogue });
      setDirty(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: accessKeys.roles, exact: true }),
        queryClient.invalidateQueries({ queryKey: accessKeys.adminsAll }),
      ]);
      if (isOwnRole) await refreshSession();
      toast.success(isNew ? `Role “${trimmed}” has been created.` : `Role “${trimmed}” has been saved.`);
      if (isNew || close) {
        leaving.current = true;
        void navigate(close ? '/roles' : `/roles/${saved.role.id}`, { replace: true });
      }
    } catch (cause) {
      const type = cause instanceof ApiError ? cause.type : '';
      if (type === 'duplicate') setErrors({ name: messageOf(cause) });
      else setErrors({ form: messageOf(cause) });
    } finally {
      submitting.current = false;
    }
  };

  const doDelete = async () => {
    if (submitting.current || readOnly || !role || isOwnRole || role.full_access || role.users) return;
    submitting.current = true;
    try {
      await remove.mutateAsync();
      setDirty(false);
      leaving.current = true;
      await queryClient.invalidateQueries({ queryKey: accessKeys.roles, exact: true });
      toast.success(`Role “${role?.name}” has been deleted.`);
      navigate('/roles', { replace: true });
    } catch (cause) {
      setConfirmDelete(false);
      toast.error('The role was not deleted', messageOf(cause));
    } finally {
      submitting.current = false;
    }
  };

  if (!isNew && (!Number.isInteger(roleId) || roleId <= 0)) return <ErrorState error={new Error('That role does not exist.')} />;
  if (isNew && catalogueQuery.error) return <ErrorState error={catalogueQuery.error} onRetry={() => void catalogueQuery.refetch()} />;
  if (existing.error) return <ErrorState error={existing.error} onRetry={() => void existing.refetch()} />;
  if ((!isNew && existing.isPending) || (isNew && catalogueQuery.isPending)) return <PawLoader label="Loading role…" />;

  const total = PERMISSIONS.length;
  const count = PERMISSIONS.filter(item => checked(item.key)).length;
  const locked = save.isPending || remove.isPending;
  const filtered = Boolean(term || moduleFilter || scope !== 'all');
  const availableKeys = shown.map(item => item.key).filter(editable);

  return (
    <>
      <PageHead
        title={isNew ? 'New role' : (role?.name ?? 'Role')}
        subtitle={isNew ? 'Name the role and choose what people can do.' : `${role?.users ?? 0} assigned · ${count} of ${total} permissions`}
        crumbs={[{ label: 'System' }, { label: 'Roles', to: '/roles' }, { label: isNew ? 'New role' : (role?.name ?? '') }]}
        aside={readOnly ? <Badge>View only</Badge> : fullAccess ? <Badge tone="brand">Full access</Badge> : undefined}
        actions={
          !readOnly && !isNew && !isOwnRole && role && !role.full_access && !role.users ? (
            <Button variant="ghost" disabled={locked} icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setConfirmDelete(true)}>
              Delete role
            </Button>
          ) : undefined
        }
      />

      {errors.form ? (
        <p className={styles.formError} role="alert">
          {errors.form}
        </p>
      ) : null}
      {role?.access_type === 'exclude' ? (
        <p className={styles.note}>This role has custom access rules. You can review its permissions here.</p>
      ) : null}
      {broader && <p className={styles.note}>This role has more access than yours. Ask a full-access administrator to change it.</p>}
      {isOwnRole && !readOnly && <p className={styles.note}>This is your role. Access to admin users and role editing stays on so you can return here.</p>}

      <Card title="Role details">
        <div className={styles.detailsGrid}>
          <Field label="Role name" required error={errors.name}>
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                className={inputClassName}
                placeholder="Enter a role name"
                value={name}
                maxLength={100}
                disabled={readOnly || locked}
                onChange={(e) => {
                  setName(e.target.value);
                  setDirty(true);
                }}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
              />
            )}
          </Field>
          {!isNew && (allowFull || fullAccess) ? (
            <label className={styles.switchRow} htmlFor="role-full-access">
              <input
                id="role-full-access"
                type="checkbox"
                aria-label="Full access"
                checked={fullAccess}
                disabled={readOnly || locked}
                onChange={(e) => {
                  if (scope === 'available') setScope('all');
                  if (!e.target.checked) setChosen(new Set([...chosen].filter(key => assignable.has(key) && can(key))));
                  setFullAccess(e.target.checked);
                  setDirty(true);
                }}
              />
              <span>
                <strong>Full access</strong>
                <span className="text-muted"> includes every current and future permission.</span>
              </span>
            </label>
          ) : null}
        </div>
      </Card>
      {!isNew && role && !readOnly && <RoleColumnDefaults role={role} />}

      <div className={styles.permissionHeading}>
        <h2>Permissions</h2>
        <span>{PERMISSION_GROUPS.length} modules</span>
      </div>
      <section className={styles.permissionTools} aria-label="Filter permissions">
        <label>Find a permission
          <input type="search" className={inputClassName} maxLength={100} value={search}
            placeholder="Try Dogs or Export" onChange={e => setSearch(e.target.value)} />
        </label>
        <label>Module
          <select className={selectClassName} value={moduleFilter} onChange={e => setModuleFilter(e.target.value)}>
            <option value="">All modules</option>
            {PERMISSION_GROUPS.map(group => <option key={group}>{group}</option>)}
          </select>
        </label>
        <label>Show
          <select className={selectClassName} value={scope} onChange={e => setScope(e.target.value)}>
            <option value="all">All permissions</option>
            <option value="granted">Granted</option>
            {!readOnly && !fullAccess && <option value="available">Can be changed</option>}
            <option value="sensitive">Sensitive</option>
          </select>
        </label>
        <Button variant="ghost" onClick={() => { setModuleFilter(''); setScope('all'); setSearch(''); }}>Reset filters</Button>
      </section>
      <div className={styles.selectionBar}>
        <PermissionSelection keys={availableKeys} checked={checked} onSelect={select} disabled={locked} filtered={filtered} />
        <p className={styles.results} role="status">
          {shown.length ? `Showing ${shown.length} of ${total} permissions · ${count} granted` : 'No matching permissions. Try another search or reset the filters.'}
        </p>
      </div>
      <div className={styles.matrix}>
        {PERMISSION_GROUPS.map(group => {
          const items = shown.filter(item => item.group === group);
          if (!items.length) return null;
          const available = items.map(item => item.key).filter(editable);
          const allOn = available.every(checked);
          const granted = items.filter(item => checked(item.key)).length;
          const verb = allOn ? 'Clear' : 'Select';
          return (
            <Card key={group} flush aria-label={group}>
              <header className={styles.moduleHead}>
                <h3 aria-label={group}>
                  <PermissionSelection group={group} keys={available} checked={checked} onSelect={select}
                    disabled={locked} filtered={filtered} />
                </h3>
                <span className={styles.moduleCount}>{granted} of {items.length} granted</span>
                {filtered && available.length > 0 && (
                  <Button size="sm" variant="ghost" disabled={locked} aria-label={verb + ' shown in ' + group}
                    onClick={() => select(available, !allOn)}>
                    {verb} shown
                  </Button>
                )}
              </header>
              <ul className={styles.permList}>
                {items.map(item => {
                  const on = checked(item.key);
                  const enabled = editable(item.key);
                  const reason = ownAccess(item.key) ? 'Required for your role'
                    : !assignable.has(item.key) && !on ? fullOnly.has(item.key) ? 'Full-access roles only' : 'Unavailable in this admin'
                    : !readOnly && (!can(item.key) || linked.get(item.key)?.some(key => !can(key))) ? 'Outside your role' : '';
                  return (
                    <li key={item.key}>
                      <label className={styles.perm} data-checked={on} data-locked={!enabled}>
                        <input type="checkbox" checked={on} disabled={!enabled || locked}
                          onChange={e => select([item.key], e.target.checked)} />
                        <span className={styles.permText}>
                          <span className={styles.permLabel}>{item.label}
                            {item.sensitive && <Badge tone="warning">Sensitive</Badge>}
                          </span>
                          {reason && <span className={styles.permOnly}><Lock size={12} aria-hidden="true" />{reason}</span>}
                          {linked.get(item.key)?.map(key => (
                            <span key={key} className={styles.permOnly}>
                              Changes together with “{PERMISSIONS.find(permission => permission.key === key)?.label ?? key}”.
                            </span>
                          ))}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>
      {canEdit && !readOnly ? (
        <div className={styles.stickyFooter}>
          <span className="text-muted">{dirty ? 'You have unsaved changes.' : isNew ? 'New role' : 'All changes saved.'}</span>
          <Button variant="ghost" onClick={() => navigate('/roles')} disabled={locked}>
            Cancel
          </Button>
          <Button onClick={() => void submit(true)} disabled={locked} loading={save.isPending && closing}>
            Save and close
          </Button>
          <Button variant="primary" icon={<Save size={16} aria-hidden="true" />} onClick={() => void submit()} disabled={locked} loading={save.isPending && !closing}>
            {isNew ? 'Create role' : 'Save role'}
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        tone="danger"
        title="Delete this role?"
        message={`Delete “${role?.name}”? You can only delete a role when nobody is assigned to it.`}
        confirmLabel="Delete role"
        busy={remove.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={doDelete}
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes to this role will be lost."
        confirmLabel="Leave"
        tone="danger"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}
