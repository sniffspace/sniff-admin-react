import { useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Field, inputClassName } from '@/components/ui';
import { Landmark, Save } from 'lucide-react';
import styles from './Customers.module.css';
import { Modal } from '@/components/common/Modal';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { customerKeys, customersApi } from './api';
import type { BankInput, BankRow } from './api';
import type { Id } from '@/types';

const FIELDS = [
  ['account_holder_name', 'Account holder name', 50], ['bank_name', 'Bank name', 50],
  ['bsb_code', 'BSB', 7], ['account_number', 'Account number', 10], ['confirm_account_number', 'Confirm account number', 10],
] as const;

/** Edits one host account from the access-code-protected record page. */
export function BankAccountForm({ customerId, account, close }: { customerId: Id; account: BankRow | null; close: () => void }) {
  const client = useQueryClient();
  const busy = useRef(false);
  const formId = useId();
  const [attempted, setAttempted] = useState(false);
  const [form, setForm] = useState<BankInput>({
    account_holder_name: account?.account_holder_name || '', bank_name: account?.bank_name || '',
    bsb_code: account?.bsb_code || '', account_number: account?.account_number || '', confirm_account_number: '',
  });
  const [error, setError] = useState('');
  const mutation = useMutation({ mutationFn: () => customersApi.saveBank(customerId, account?.id, form), gcTime: 0 });
  const errors: Partial<Record<keyof BankInput, string>> = {};
  if (!form.account_holder_name.trim() || /[<>]/.test(form.account_holder_name)) errors.account_holder_name = 'Enter the account holder name as it appears on the account.';
  if (!form.bank_name.trim() || /[<>]/.test(form.bank_name)) errors.bank_name = 'Enter a valid bank name.';
  if (!/^\d{3}-?\d{3}$/.test(form.bsb_code)) errors.bsb_code = 'Enter a six-digit BSB.';
  if (!/^\d{6,10}$/.test(form.account_number)) errors.account_number = 'Enter an account number with 6 to 10 digits.';
  if (!form.confirm_account_number || form.account_number !== form.confirm_account_number) errors.confirm_account_number = 'The account numbers must match.';
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    setAttempted(true);
    const first = Object.keys(errors)[0];
    if (first) { document.getElementById(formId)?.querySelector<HTMLInputElement>('[name="' + first + '"]')?.focus(); return; }
    busy.current = true;
    setError('');
    try {
      await mutation.mutateAsync();
      await client.invalidateQueries({ queryKey: customerKeys.bank(customerId) });
      toast.success(account ? 'Bank details updated' : 'Bank account added');
      close();
    } catch (cause) { setError(messageOf(cause)); }
    finally { busy.current = false; }
  };
  return <Modal open title={account ? 'Edit bank details' : 'Add bank account'} busy={mutation.isPending} onClose={close}
    description="Bank details for this host’s payouts."
    footer={<><Button type="button" variant="secondary" disabled={mutation.isPending} onClick={close}>Cancel</Button>
      <Button type="submit" form={formId} variant="primary" icon={<Save size={16} aria-hidden="true" />} loading={mutation.isPending}>Save bank details</Button></>}>
    <form id={formId} onSubmit={submit} autoComplete="off" noValidate className={styles.bankForm}>
      {FIELDS.map(([key, label, max]) => <Field key={key} label={label} required className={key === 'account_holder_name' ? styles.bankWide : undefined}
        error={attempted ? errors[key] : undefined} hint={key === 'account_holder_name' ? 'Use the name on the bank account.' : undefined}>
        {({ id, describedBy, invalid }) => <div className={styles.bankInputWrap}>
          {key === 'bank_name' && <Landmark size={17} aria-hidden="true" />}
          <input id={id} name={key} className={inputClassName} value={form[key]} required maxLength={max} disabled={mutation.isPending}
            aria-invalid={invalid || undefined} aria-describedby={describedBy} placeholder={key === 'bsb_code' ? '000-000' : undefined}
            inputMode={key === 'bsb_code' || key.includes('number') ? 'numeric' : 'text'}
            onChange={e => {
              let value = e.target.value;
              if (key === 'bsb_code') {
                const digits = value.replace(/\D/g, '').slice(0, 6);
                value = digits.length > 3 ? digits.slice(0, 3) + '-' + digits.slice(3) : digits;
              }
              setForm({ ...form, [key]: value });
            }} />
        </div>}
      </Field>)}
      {error && <p className={styles.bankError} role="alert">{error}</p>}
    </form>
  </Modal>;
}
