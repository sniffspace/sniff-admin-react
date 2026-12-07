import { useState } from 'react';
import { Timestamp } from '@/components/common/Timestamp';
import { useAuth } from '@/context/useAuth';
import { useIdentityAccess } from '@/modules/identity';
import { BankAccountForm } from './BankAccountForm';
import { useQuery } from '@tanstack/react-query';
import type { Id } from '@/types';
import { Badge, Button } from '@/components/ui';
import { EmptyState, ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { formatMoney } from '@/lib/format';
import { customerKeys, customersApi, unreadableText } from './api';
import styles from './Customers.module.css';

/* BSB as banks print it: 062-000. */
const bsb = (value: string) => (/^\d{6}$/.test(value) ? `${value.slice(0, 3)}-${value.slice(3)}` : value);

/** Displays the host payout accounts and access-controlled bank editor. */
export function CustomerBank({ customerId }: { customerId: Id }) {
  const { can } = useAuth();
  const access = useIdentityAccess();
  const [editor, setEditor] = useState<number | 'new' | null>(null);
  const query = useQuery({ queryKey: [...customerKeys.bank(customerId), access.revealed], enabled: !access.loading, gcTime: 0, queryFn: ({ signal }) => customersApi.bank(customerId, signal), staleTime: 0 });

  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <PawLoader layout="section" label="Loading bank details…" />;
  const revealed = access.revealed && query.data.identity_revealed;
  const canEdit = can('customers.edit') && can('customers.bank');
  const editable = canEdit && revealed;
  const { rows, wallet_cents: wallet, notice } = query.data;

  return (
    <div>
      <div className={styles.tabHead}>
        <p className={styles.channelHint}>
          Where their host payouts go. Wallet balance waiting for payout: <strong>{formatMoney(wallet)}</strong>.
        </p>
      </div>
      {revealed && rows.some(row => row.identity === 'ok') ? <p className={styles.channelHint}>Access to bank details is recorded in the activity log.</p> : null}
      {notice ? (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      ) : null}
      {canEdit && !revealed ? <p className={styles.channelHint}>Use Show real details above to unlock bank account editing with your access code.</p> : null}
      {canEdit ? <Button variant="secondary" disabled={!editable} onClick={() => setEditor('new')}>Add bank account</Button> : null}
      {editable && editor && (editor === 'new' || rows.some(row => row.id === editor && row.identity === 'ok')) ? <BankAccountForm key={editor} customerId={customerId} account={editor === 'new' ? null : rows.find(row => row.id === editor)!} close={() => setEditor(null)} /> : null}
      {!rows.length ? <EmptyState title="No bank account" message="They have not added a bank account for payouts." /> : null}
      {rows.length ? (
        <ul className={styles.bankList}>
          {rows.map((b) => (
            <li key={b.id} className={`${styles.bankCard} ${b.is_default ? styles.bankPrimary : ''}`}>
              <div className={styles.messageHead}>
                <span className={styles.messageTitle}>{(revealed && b.bank_name) || b.method}</span>
                <span className={styles.rowActions}>{editable && b.identity === 'ok' ? <Button variant="secondary" size="sm" onClick={() => setEditor(b.id)}>Edit bank details</Button> : null}{b.is_default ? <Badge tone="success">Primary · payouts go here</Badge> : null}</span>
              </div>
              {revealed && b.identity === 'ok' ? (
                <dl className={styles.facts}>
                  <div className={styles.fact}>
                    <dt>Account name</dt>
                    <dd>{b.account_holder_name || '—'}</dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>BSB</dt>
                    <dd>{b.bsb_code ? bsb(b.bsb_code) : '—'}</dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>Account number</dt>
                    <dd>{b.account_number || '—'}</dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>Added</dt>
                    <dd>{b.added ? <Timestamp value={b.added} wall /> : '—'}</dd>
                  </div>
                </dl>
              ) : (
                <dl className={styles.facts}>
                  <div className={styles.fact}>
                    <dt>Account number</dt>
                    <dd>{b.identity === 'masked' ? b.account_number || 'Hidden' : '—'}</dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>Added</dt>
                    <dd>{b.added ? <Timestamp value={b.added} wall /> : '—'}</dd>
                  </div>
                  <div className={styles.factWide}>
                    <dd className="text-muted">
                      {b.identity === 'masked'
                        ? 'Enter your access code to see the account name, BSB and full number.'
                        : b.identity === 'missing'
                          ? 'This account has no record in the sign-in service.'
                          : unreadableText(b.identity)}
                    </dd>
                  </div>
                </dl>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
