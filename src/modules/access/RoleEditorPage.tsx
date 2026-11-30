import { useEffect, useMemo, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Save, Trash2 } from 'lucide-react';
import type { Permission } from '@/types';
import { Badge, Button, Card, Field, PageHead, inputClassName } from '@/components/ui';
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

export default function RoleEditorPage() {
  const params = useParams();
  const isNew = params.id === 'new';
  const roleId = isNew ? 0 : Number(params.id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can, user: me, refresh: refreshSession } = useAuth();
  const canEdit = can('roles.edit');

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
  const actionsOf = useMemo(() => new Map(catalogue.map((c) => [c.key, c.myadmin_actions])), [catalogue]);

  const [name, setName] = useState('');
  const [fullAccess, setFullAccess] = useState(false);
  const [chosen, setChosen] = useState<Set<Permission>>(new Set());
  const [errors, setErrors] = useState<{ name?: string; form?: string }>({});
  const [dirty, setDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  /* Seed the form once per loaded role. */
  useEffect(() => {
    if (!role) return;
    setName(role.name);
    setFullAccess(role.full_access);
    setChosen(new Set(role.permissions));
    setDirty(false);
  }, [role]);

  useEffect(() => {
    document.title = `${isNew ? 'New role' : (role?.name ?? 'Role')} · SniffSpace Admin`;
  }, [isNew, role?.name]);

  /* Leaving with unsaved changes asks first. */
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);

  const isOwnRole = Boolean(role && me && role.id === me.role.id);
  const readOnly = !canEdit || role?.access_type === 'exclude';

  const toggle = (key: Permission) => {
    if (readOnly || fullAccess || !assignable.has(key)) return;
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setDirty(true);
  };
  const toggleGroup = (group: string, on: boolean) => {
    if (readOnly || fullAccess) return;
    setChosen((prev) => {
      const next = new Set(prev);
      for (const p of PERMISSIONS.filter((x) => x.group === group && assignable.has(x.key))) {
        if (on) next.add(p.key);
        else next.delete(p.key);
      }
      return next;
    });
    setDirty(true);
  };

  const save = useMutation({
    mutationFn: async () => {
      const permissions = PERMISSIONS.map((p) => p.key).filter((k) => chosen.has(k));
      if (isNew) return accessApi.createRole({ name: name.trim(), permissions });
      return accessApi.updateRole(roleId, { name: name.trim(), full_access: fullAccess, ...(fullAccess ? {} : { permissions }) });
    },
  });
  const remove = useMutation({ mutationFn: () => accessApi.deleteRole(roleId) });

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setErrors({ name: 'Please enter a role name.' });
    if (trimmed.length < 2) return setErrors({ name: 'The role name needs at least 2 characters.' });
    if (!NAME_PATTERN.test(trimmed)) return setErrors({ name: "The role name can use letters, numbers, spaces and & ' ( ) . , / - only." });
    setErrors({});
    try {
      const saved = await save.mutateAsync();
      setDirty(false);
      await queryClient.invalidateQueries({ queryKey: accessKeys.roles });
      await queryClient.invalidateQueries({ queryKey: accessKeys.adminsAll });
      if (isOwnRole) await refreshSession();
      toast.success(isNew ? `Role “${trimmed}” has been created.` : `Role “${trimmed}” has been saved.`);
      if (isNew) navigate(`/roles/${saved.role.id}`, { replace: true });
    } catch (cause) {
      const type = cause instanceof ApiError ? cause.type : '';
      if (type === 'duplicate') setErrors({ name: messageOf(cause) });
      else setErrors({ form: messageOf(cause) });
    }
  };

  const doDelete = async () => {
    try {
      await remove.mutateAsync();
      setDirty(false);
      await queryClient.invalidateQueries({ queryKey: accessKeys.roles });
      toast.success(`Role “${role?.name}” has been deleted.`);
      navigate('/roles', { replace: true });
    } catch (cause) {
      setConfirmDelete(false);
      toast.error('The role was not deleted', messageOf(cause));
    }
  };

  if (!isNew && (!Number.isInteger(roleId) || roleId <= 0)) return <ErrorState error={new Error('That role does not exist.')} />;
  if (existing.error) return <ErrorState error={existing.error} onRetry={() => void existing.refetch()} />;
  if ((!isNew && existing.isPending) || (isNew && catalogueQuery.isPending)) return <PawLoader label="Loading role…" />;

  const total = PERMISSIONS.length;
  const count = fullAccess ? total : chosen.size;

  return (
    <>
      <PageHead
        title={isNew ? 'New role' : (role?.name ?? 'Role')}
        subtitle={isNew ? 'Name the role and tick what it may do.' : `${count} of ${total} permissions`}
        crumbs={[{ label: 'System' }, { label: 'Roles', to: '/roles' }, { label: isNew ? 'New role' : (role?.name ?? '') }]}
        aside={role?.full_access ? <Badge tone="brand">Full access</Badge> : undefined}
        actions={
          canEdit && !isNew && role && !role.full_access ? (
            <Button variant="ghost" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setConfirmDelete(true)}>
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
        <p className={styles.note}>This role uses an exclude list, which only the old admin can edit. You can still view it here.</p>
      ) : null}
      {isOwnRole ? <p className={styles.note}>This is your own role. You cannot remove “Change what each role may do” from it.</p> : null}

      <Card title="Role details">
        <div className={styles.detailsGrid}>
          <Field label="Role name" required error={errors.name}>
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                className={inputClassName}
                value={name}
                maxLength={100}
                disabled={readOnly}
                onChange={(e) => {
                  setName(e.target.value);
                  setDirty(true);
                }}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
              />
            )}
          </Field>
          {!isNew ? (
            <label className={styles.switchRow} htmlFor="role-full-access">
              <input
                id="role-full-access"
                type="checkbox"
                aria-label="Full access"
                checked={fullAccess}
                disabled={readOnly}
                onChange={(e) => {
                  setFullAccess(e.target.checked);
                  setDirty(true);
                }}
              />
              <span>
                <strong>Full access</strong>
                <span className="text-muted"> — every permission, including new ones the old admin never had.</span>
              </span>
            </label>
          ) : null}
        </div>
      </Card>

      <div className={styles.matrix}>
        {PERMISSION_GROUPS.map((group) => {
          const items = PERMISSIONS.filter((p) => p.group === group);
          const groupAssignable = items.filter((p) => assignable.has(p.key));
          const allOn = groupAssignable.length > 0 && groupAssignable.every((p) => fullAccess || chosen.has(p.key));
          return (
            <Card
              key={group}
              title={group}
              actions={
                !readOnly && !fullAccess && groupAssignable.length ? (
                  <Button size="sm" variant="ghost" onClick={() => toggleGroup(group, !allOn)}>
                    {allOn ? 'Clear all' : 'Select all'}
                  </Button>
                ) : undefined
              }
            >
              <ul className={styles.permList}>
                {items.map((p) => {
                  const isAssignable = assignable.has(p.key);
                  const checked = fullAccess || chosen.has(p.key);
                  const locked = readOnly || fullAccess || !isAssignable;
                  const actions = actionsOf.get(p.key) ?? [];
                  return (
                    <li key={p.key}>
                      <label className={`${styles.perm} ${locked ? styles.permLocked : ''}`}>
                        <input type="checkbox" checked={checked} disabled={locked} onChange={() => toggle(p.key)} />
                        <span className={styles.permText}>
                          <span className={styles.permLabel}>
                            {p.label}
                            {p.sensitive ? <Badge tone="warning">Sensitive</Badge> : null}
                            {!isAssignable ? (
                              <span className={styles.permOnly} title="The old admin has no matching action, so only full-access roles can hold this.">
                                <Lock size={12} aria-hidden="true" /> Full-access roles only
                              </span>
                            ) : null}
                          </span>
                          {actions.length ? <span className={styles.permActions}>Old admin: {actions.map((a) => a.split('/')[1]).join(', ')}</span> : null}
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
          <span className="text-muted">{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</span>
          <Button onClick={() => navigate('/roles')} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="primary" icon={<Save size={16} aria-hidden="true" />} onClick={() => void submit()} loading={save.isPending}>
            {isNew ? 'Create role' : 'Save role'}
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        tone="danger"
        title="Delete this role?"
        message={`“${role?.name}” will be removed from both admins. Roles that people still hold cannot be deleted.`}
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
