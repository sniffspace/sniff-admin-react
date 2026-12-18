import { useEffect } from 'react';
import { useCatalogueSearch } from '@/hooks/useCatalogueSearch';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight, Plus, ShieldCheck } from 'lucide-react';
import { Badge, Card, LinkButton, PageHead } from '@/components/ui';
import { ColumnVisibilitySwitch } from '@/components/columns/RoleColumns';
import { SearchInput } from '@/components/common/SearchInput';
import { ErrorState, TableSkeleton, EmptyState } from '@/components/common/States';
import { useAuth } from '@/context/useAuth';
import { PERMISSIONS } from '@/data/permissions';
import { pluralise } from '@/lib/format';
import { accessApi, accessKeys } from './api';
import styles from './Access.module.css';

export default function RolesPage() {
  const { can, user } = useAuth();
  const { search, setSearch, term } = useCatalogueSearch();
  const roles = useQuery({
    queryKey: term ? [...accessKeys.roles, { search: term }] : accessKeys.roles,
    queryFn: ({ signal }) => accessApi.roles(signal, term),
    placeholderData: keepPreviousData,
    gcTime: term ? 0 : undefined,
  });
  const matches = roles.data?.rows ?? [];
  const available = roles.data?.available ?? matches.length;
  const searching = roles.isPlaceholderData || search.trim() !== term;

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
      <ColumnVisibilitySwitch />
      {(available > 0 || search || term) && (
        <div className={styles.roleTools}>
          <SearchInput value={search} onChange={setSearch} label="Search roles" placeholder="Search roles by name or ID" />
          <span role="status">
            {searching ? 'Searching…' : term ? `Showing ${roles.data?.total} of ${available} roles` : pluralise(available, 'role', 'roles')}
          </span>
        </div>
      )}
      {roles.error ? (
        <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />
      ) : roles.isPending || searching ? (
        <Card flush>
          <TableSkeleton rows={4} columns={3} />
        </Card>
      ) : available === 0 ? (
        <EmptyState title="No admin roles" />
      ) : matches.length === 0 ? (
        <EmptyState title="No matching roles" message="Try another name or clear the search." />
      ) : (
        <ul className={styles.roleGrid}>
          {matches.map((role) => (
            <li key={role.id}>
              <Link to={`/roles/${role.id}`} className={styles.roleCard}>
                <div className={styles.roleHead}>
                  <span className={styles.roleIcon}><ShieldCheck size={20} aria-hidden="true" /></span>
                  <h2 className={styles.roleName}>{role.name}</h2>
                  {user && String(user.role.id) === String(role.id) ? <Badge>Your role</Badge> : null}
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
