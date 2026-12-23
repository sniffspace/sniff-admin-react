import { useState } from 'react';
import { Copy, ExternalLink, Plus } from 'lucide-react';
import type { SortOrder } from '@/types';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/ui';
import { toast } from '@/hooks/useToast';
import css from './UserDirectory.module.css';
import styles from './Customers.module.css';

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
