import { TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui';
import { formatWallClock } from '@/lib/format';
import type { PayoutHost } from './api';
import fin from './Finance.module.css';

/**
 * A host's bank account as it may be shown without the access code: the bank, the BSB and the last three
 * digits of the account number. The block is highlighted while the details count as updated, as the old
 * admin's "Bank details updated" was (client, 22 Dec 2026).
 *
 * @param {object} props - The component's props.
 * @param {PayoutHost['bank']} props.bank - The host's bank state from the payouts API.
 * @param {boolean} [props.when] - Also say when the details were changed (the record page has the room).
 * @returns {JSX.Element} The block.
 */
export function MaskedBank({ bank, when = false }: { bank: PayoutHost['bank']; when?: boolean }) {
  if (!bank.on_file) {
    return (
      <Badge tone="danger" dot>
        Missing
      </Badge>
    );
  }
  const masked = bank.masked;
  const digits = Boolean(masked?.bsb || masked?.account_ending);
  return (
    <span className={fin.maskedBank} data-changed={bank.changed_recently ? 'true' : 'false'}>
      {masked?.bank_name ? <span className={fin.maskedBankName}>{masked.bank_name}</span> : null}
      {digits ? (
        <span className={fin.maskedBankLine}>
          {masked?.bsb ? (
            <span>
              BSB <span className={fin.maskedDigits}>{masked.bsb}</span>
            </span>
          ) : null}
          {masked?.account_ending ? <span className={fin.maskedDigits}>Ending {masked.account_ending}</span> : null}
        </span>
      ) : null}
      {!digits && !masked?.bank_name && !bank.changed_recently ? (
        <Badge tone="success" dot>
          On file
        </Badge>
      ) : null}
      {bank.changed_recently ? <UpdatedMark bank={bank} when={when} /> : null}
    </span>
  );
}

/**
 * The words that mark changed bank details, and when they changed.
 *
 * @param {object} props - The component's props.
 * @param {PayoutHost['bank']} props.bank - The host's bank state from the payouts API.
 * @param {boolean} props.when - Also say when the details were changed.
 * @returns {JSX.Element} The mark.
 */
function UpdatedMark({ bank, when }: { bank: PayoutHost['bank']; when: boolean }) {
  return (
    <span className={fin.maskedBankMark}>
      <TriangleAlert size={14} aria-hidden="true" />
      <span>Bank details updated</span>
      {when && bank.changed_at ? <span className={fin.maskedBankWhen}>{formatWallClock(bank.changed_at)}</span> : null}
    </span>
  );
}

/**
 * The "Bank details updated" highlight on its own, for a page that shows the REAL account under it
 * (the masked copy would only repeat it). Nothing when the details have not changed lately.
 *
 * @param {object} props - The component's props.
 * @param {PayoutHost['bank']} props.bank - The host's bank state from the payouts API.
 * @returns {JSX.Element | null} The highlighted mark, or nothing.
 */
export function BankUpdatedMark({ bank }: { bank: PayoutHost['bank'] }) {
  if (!bank.on_file || !bank.changed_recently) return null;
  return (
    <span className={fin.maskedBank} data-changed="true">
      <UpdatedMark bank={bank} when />
    </span>
  );
}
