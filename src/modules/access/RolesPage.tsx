import { useEffect } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Plus, ShieldCheck } from 'lucide-react';
import { Badge, Card, LinkButton, PageHead } from '@/components/ui';
import { ErrorState, TableSkeleton, EmptyState } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { PERMISSIONS } from '@/data/permissions';
import { pluralise } from '@/lib/format';
import { accessApi, accessKeys } from './api';
import styles from './Access.module.css';

export default function RolesPage() {
  const { can } = useAuth();
  const roles = useQuery({ queryKey: accessKeys.roles, queryFn: ({ signal }) => accessApi.roles(signal) });

  useEffect(() => {
    document.title = 'Roles · SniffSpace Admin';
  }, []);

  return (
    <>
      <PageHead
        title="Roles"
        subtitle="Choose a role to see what its members can view and change."
        crumbs={[{ label: 'System' }, { label: 'Roles' }]}
        actions={
          <>
          <LinkButton to="/admins">Admin users</LinkButton>
          {can('roles.edit') && (
            <LinkButton to="/roles/new" variant="primary" icon={<Plus size={16} aria-hidden="true" />}>
              New role
            </LinkButton>
          )}
          </>
        }
      />
      {roles.error ? (
        <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />
      ) : roles.isPending ? (
        <Card flush>
          <TableSkeleton rows={4} columns={3} />
        </Card>
      ) : roles.data.rows.length === 0 ? (
        <EmptyState title="No admin roles" />
      ) : (
        <ul className={styles.roleGrid}>
          {roles.data.rows.map((role) => (
            <li key={role.id}>
              <Link to={`/roles/${role.id}`} className={styles.roleCard}>
                <div className={styles.roleHead}>
                  <ShieldCheck size={20} aria-hidden="true" />
                  <h2 className={styles.roleName}>{role.name}</h2>
                  {role.full_access ? <Badge tone="brand">Full access</Badge> : null}
                  {role.access_type === 'exclude' ? <Badge tone="warning">View only</Badge> : null}
                </div>
                <p className={styles.roleMeta}>
                  {pluralise(role.users, 'person', 'people')} ·{' '}
                  {role.full_access ? 'every permission' : `${role.permissions.length} of ${PERMISSIONS.length} permissions`}
                </p>
                <span className={styles.roleOpen}>
                  {can('roles.edit') && role.access_type !== 'exclude' && role.permissions.every(key => can(key)) ? 'Edit permissions' : 'View permissions'} <ChevronRight size={16} aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
