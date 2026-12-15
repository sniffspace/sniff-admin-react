import { useState } from 'react';
import { Copy, ExternalLink, Plus, Download } from 'lucide-react';
import type { SortOrder } from '@/types';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { Button } from '@/components/ui';
import { formatMoney, formatNumber } from '@/lib/format';
import { toast } from '@/hooks/useToast';
import type { UsersSummary } from './api';
import { statusOptions, spaceOptions } from './directoryColumns';
import type { ServerTableApi } from '@/hooks/useServerTable';
import css from './UserDirectory.module.css';

/**
 * Displays only server totals for the full filtered population.
 * @param props - Current figures and financial access.
 * @returns The visible metric cards, with space reserved while loading.
 */
export function UserMetrics({ summary, finance }: { summary?: UsersSummary; finance: boolean }) {
  const growth = summary?.growth_this_month_pct;
  const metrics = [
    { label: 'Total users', value: summary && formatNumber(summary.total),
      hint: growth == null ? (summary ? `${formatNumber(summary.joined_this_month)} joined this month` : '') : `${growth > 0 ? '▲ ' : ''}${growth.toLocaleString('en-AU')}% this month` },
    { label: 'Verified', value: summary && formatNumber(summary.verified),
      hint: summary && `${formatNumber(summary.unverified)} unverified` },
    ...(finance ? [
      { label: 'Guest wallet credit', value: summary?.guest_wallet_cents == null ? null : formatMoney(summary.guest_wallet_cents),
        hint: summary?.guest_wallet_users == null ? '' : `Across ${formatNumber(summary.guest_wallet_users)} ${summary.guest_wallet_users === 1 ? 'user' : 'users'}` },
      { label: 'Host wallet credit', value: summary?.host_wallet_cents == null ? null : formatMoney(summary.host_wallet_cents),
        hint: summary?.host_wallet_users == null ? '' : `Across ${formatNumber(summary.host_wallet_users)} ${summary.host_wallet_users === 1 ? 'host' : 'hosts'}` },
    ] : []),
  ];
  return (
    <dl className={css.metrics} aria-label="Matching users" aria-busy={!summary}>
      {metrics.map(metric => (
        <div key={metric.label}>
          <dt>{metric.label}</dt><dd>{metric.value ?? '—'}<small>{metric.hint}</small></dd>
        </div>
      ))}
    </dl>
  );
}

interface QuickProps {
  table: ServerTableApi;
  showSpaces: boolean;
  canEdit: boolean;
  registration?: string | null;
  exporting: boolean;
  onExport?: () => void;
}

/**
 * Keeps common filters at hand and reuses the public registration flow for new users.
 * @param props - URL-backed filter controls and authorised actions.
 * @returns Search, filters, reset and list actions.
 */
export function QuickFilters({ table, showSpaces, canEdit, registration, exporting, onExport }: QuickProps) {
  const [create, setCreate] = useState(false);
  const choices = (key: string, label: string, all: string, options: Record<string, string>) => {
    const raw = table.params.filters[key];
    const many = Array.isArray(raw) && raw.length > 1;
    return (
      <select aria-label={label} data-selected={!!raw || undefined} value={many ? 'multiple' : String(raw ?? '')} onChange={e => table.setFilter(key, e.target.value || undefined)}>
        <option value="">{all}</option>
        {many && <option value="multiple" disabled>Multiple roles</option>}
        {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    );
  };
  const address = registration && /^https?:\/\//i.test(registration) ? registration : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address!);
      toast.success('Registration link copied');
    } catch {
      toast.error('Select the link and copy it manually.');
    }
  };
  return (
    <div className={css.quick} role="group" aria-label="User filters and actions">
      <SearchInput value={table.search} onChange={table.setSearch} placeholder="Search name, email, phone, account ID…" label="Search users" />
      {choices('user_status', 'User status', 'All statuses', statusOptions)}
      {choices('account_type', 'Role', 'All roles', { dog: 'Guest only', space: 'Host only', both: 'Guest + Host', none: 'Not set' })}
      {showSpaces && choices('space_status', 'Space status', 'All spaces', spaceOptions)}
      <Button size="sm" variant="secondary" onClick={table.resetFilters}>Reset</Button>
      {onExport && <Button variant="secondary" size="sm" icon={<Download size={14} />} onClick={onExport} loading={exporting}
        disabled={table.search.trim() !== (table.params.search ?? '')}>Export CSV</Button>}
      {canEdit && <Button size="sm" variant="primary" icon={<Plus size={15} />} onClick={() => setCreate(true)}>New user</Button>}
      {create && <Modal open title="New user" size="sm" onClose={() => setCreate(false)}>
        <div className={css.registration}>
          <p>The new user completes registration and verifies their own contact details in SniffSpace.</p>
          {address ? <>
            <a href={address} target="_blank" rel="noopener noreferrer">Open registration <ExternalLink size={15} /></a>
            <code>{address}</code>
            <Button variant="secondary" icon={<Copy size={15} />} onClick={() => void copy()}>Copy registration link</Button>
          </> : <p>Ask the user to choose Create account in the SniffSpace app. The registration link is unavailable.</p>}
        </div>
      </Modal>}
    </div>
  );
}

/**
 * Provides secondary sorts without widening the directory with redundant columns.
 * @param props - Sort selection and server callback.
 * @returns The sign-in, verification and account sort controls.
 */
export function UserSort({ sort, order, onSort }: { sort?: string; order?: SortOrder; onSort: (key: string) => void }) {
  return <div className={css.sort}>
    <span>More sorting options</span>
    {Object.entries({ sign_in: 'Signs in with', last_login_time: 'Last sign-in', verified: 'Verified', active: 'Account status' }).map(([key, title]) => (
      <button type="button" key={key} onClick={() => onSort(key)} aria-pressed={key === sort}>{title}{key === sort ? order === 'asc' ? ' ↑' : ' ↓' : ''}</button>
    ))}
  </div>;
}
