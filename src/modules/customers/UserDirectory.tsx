import { useState } from 'react';
import { Copy, ExternalLink, Plus } from 'lucide-react';
import type { SortOrder } from '@/types';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/ui';
import { formatMoney, formatNumber } from '@/lib/format';
import { toast } from '@/hooks/useToast';
import type { UsersSummary } from './api';
import css from './UserDirectory.module.css';
import styles from './Customers.module.css';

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

/**
 * Opens the public registration address, so a new user verifies their own contact details.
 * @param props - The registration address from the server, when it has one.
 * @returns The New user button and its dialog.
 */
export function NewUserButton({ registration, secondary }: { registration?: string | null; secondary?: boolean }) {
  const [create, setCreate] = useState(false);
  const label = secondary ? 'Registration link' : 'New user';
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
    <>
      <Button variant={secondary ? 'secondary' : 'primary'} className={secondary ? styles.registrationLink : undefined}
        title={secondary ? label : undefined} aria-label={secondary ? label : undefined}
        icon={secondary ? <ExternalLink size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
        onClick={() => setCreate(true)}>{label}</Button>
      {create && <Modal open title={label} size="sm" onClose={() => setCreate(false)}>
        <div className={css.registration}>
          <p>The new user completes registration and verifies their own contact details in SniffSpace.</p>
          {address ? <>
            <a href={address} target="_blank" rel="noopener noreferrer">Open registration <ExternalLink size={15} /></a>
            <code>{address}</code>
            <Button variant="secondary" icon={<Copy size={15} />} onClick={() => void copy()}>Copy registration link</Button>
          </> : <p>Ask the user to choose Create account in the SniffSpace app. The registration link is unavailable.</p>}
        </div>
      </Modal>}
    </>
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
