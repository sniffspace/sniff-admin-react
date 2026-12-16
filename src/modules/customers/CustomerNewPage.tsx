import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { useBlocker, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { Button, Card, Field, PageHead, inputClassName, selectClassName } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { customerKeys, customersApi, type CustomerCreateOptions } from './api';
import { checkCustomer, emptyCustomer, type CustomerForm, type FormErrors } from './customerCreate';
import styles from './Customers.module.css';

type TextField = 'firstname' | 'lastname' | 'mobile' | 'business_name' | 'abn' | 'email';

/**
 * Opens the customer form only for operators with the separate creation grant.
 *
 * @returns The form, an access notice or a retryable loading state.
 */
export default function CustomerNewPage() {
  const { can } = useAuth();
  const allowed = can('customers.view') && can('customers.create');
  const options = useQuery({
    queryKey: customerKeys.createOptions, queryFn: ({ signal }) => customersApi.createOptions(signal),
    enabled: allowed, staleTime: 300_000, retry: false,
  });
  useEffect(() => { document.title = 'New customer · Users · SniffSpace Admin'; }, []);
  if (!allowed) return <ErrorState error={new Error('Your role cannot create customers.')} />;
  return (
    <>
      <PageHead title="New customer" crumbs={[{ label: 'Operations' }, { label: 'Users', to: '/customers' }, { label: 'New customer' }]}
        subtitle="Complete the customer’s profile. They can finish the remaining checks when they sign in." />
      {options.error ? <ErrorState error={options.error} onRetry={() => void options.refetch()} />
        : options.data ? <CustomerFormView rules={options.data} /> : <PawLoader label="Loading the customer form…" />}
    </>
  );
}

/**
 * Keeps the customer profile local until the operator submits the form.
 *
 * @param props - Published registration rules and state choices.
 * @returns The customer form, confirmation prompts and save controls.
 */
function CustomerFormView({ rules }: { rules: CustomerCreateOptions }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyCustomer);
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const leaving = useRef(false);
  const focusProblem = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = form !== emptyCustomer;
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  const email = form.email.trim().toLowerCase();
  const { limits } = rules;

  useEffect(() => {
    if (!window.matchMedia?.('(pointer: coarse)').matches) {
      formRef.current?.querySelector<HTMLInputElement>('input[name="firstname"]')?.focus({ preventScroll: true });
    }
  }, []);
  useEffect(() => {
    if (busy || !focusProblem.current) return;
    focusProblem.current = false;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)')?.focus();
  }, [errors, busy]);

  /**
   * Reports a failed action and focuses the first problem once.
   *
   * @param found - Validation feedback keyed by field.
   * @returns Nothing.
   */
  const reportErrors = (found: FormErrors) => {
    focusProblem.current = true;
    setErrors(found);
  };

  /**
   * Updates the active field without moving focus while the operator types.
   *
   * @param key - Edited field.
   * @param value - New value.
   * @returns Nothing.
   */
  const change = <K extends keyof CustomerForm>(key: K, value: CustomerForm[K]) => {
    setForm(previous => ({ ...previous, [key]: value }));
    setErrors(previous => ({
      ...previous, [key]: undefined, ...(key === 'user_type' ? { abn: undefined, business_name: undefined } : {}),
    }));
  };

  /**
   * Accepts a full ABN pasted with the spaces shown in the visitor example.
   *
   * @param event - Clipboard input before the browser enforces the digit limit.
   * @returns Nothing.
   */
  const pasteAbn = (event: ClipboardEvent<HTMLInputElement>) => {
    const value = event.clipboardData.getData('text').replace(/\s/g, '');
    if (value.length !== limits.abn || !/^\d+$/.test(value)) return;
    event.preventDefault();
    change('abn', value);
  };

  /**
   * Creates a customer in a single request and opens the new record.
   *
   * @returns A promise resolved after the save attempt.
   */
  const submit = async () => {
    if (working.current) return;
    const found = checkCustomer(form, rules);
    if (Object.keys(found).length || !form.account_type || !form.user_type) {
      reportErrors(found);
      return;
    }
    setErrors({});
    working.current = true;
    setBusy(true);
    try {
      const result = await customersApi.create({
        ...form, email, firstname: form.firstname.trim(), lastname: form.lastname.trim(), mobile: form.mobile.trim(),
        user_type: form.user_type, account_type: form.account_type,
        business_name: form.user_type === '1' ? form.business_name.trim() : '', abn: form.user_type === '1' ? form.abn.trim() : '',
      });
      leaving.current = true;
      void queryClient.invalidateQueries({ queryKey: customerKeys.all });
      toast.success('Customer created', 'The customer can complete the remaining checks when they sign in.');
      navigate(`/customers/${result.id}`, { replace: true });
    } catch (error) {
      const field = error instanceof ApiError ? (error.body as { data?: { field?: string } } | undefined)?.data?.field : undefined;
      if (field && Object.hasOwn(emptyCustomer, field)) reportErrors({ [field]: messageOf(error) });
      else toast.error('Customer not created', messageOf(error));
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  /**
   * Renders a labelled input with the server's length limit.
   *
   * @param key - Profile field.
   * @param label - Visible label.
   * @param placeholder - Example or guidance.
   * @param max - Maximum input length.
   * @param type - HTML input type.
   * @returns The field and any validation feedback.
   */
  const text = (key: TextField, label: string, placeholder: string, max: number, type = 'text') => (
    <Field label={label} required={key !== 'business_name'} error={errors[key]}>
      {({ id, describedBy, invalid }) => (
        <input id={id} name={key} type={type} className={inputClassName} placeholder={placeholder}
          autoComplete="off" inputMode={key === 'abn' ? 'numeric' : undefined} maxLength={max} value={form[key]}
          onChange={event => change(key, key === 'abn' ? event.target.value.replace(/\s/g, '') : event.target.value)}
          onPaste={key === 'abn' ? pasteAbn : undefined}
          required={key !== 'business_name'} disabled={busy}
          aria-invalid={invalid || undefined} aria-describedby={describedBy} />
      )}
    </Field>
  );
  /**
   * Renders a required selection without assuming a customer preference.
   *
   * @param key - Profile field.
   * @param label - Visible label.
   * @param placeholder - Empty choice.
   * @param choices - Available values and labels.
   * @returns The field and any validation feedback.
   */
  const select = (key: 'state' | 'account_type' | 'user_type', label: string, placeholder: string, choices: CustomerCreateOptions['states']) => (
    <Field label={label} required error={errors[key]}>
      {({ id, describedBy, invalid }) => (
        <select id={id} name={key} className={selectClassName} required value={form[key]} disabled={busy}
          onChange={event => change(key, event.target.value)} aria-invalid={invalid || undefined} aria-describedby={describedBy}>
          <option value="">{placeholder}</option>
          {choices.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      )}
    </Field>
  );

  return (
    <>
      <form className={`${styles.editStack} ${styles.createForm}`} ref={formRef} noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
        <Card title="Customer details">
          <div className={styles.formGrid}>
            {text('firstname', 'First name', 'e.g. John', limits.name)}
            {text('lastname', 'Last name', 'e.g. Smith', limits.name)}
            {text('email', 'Email address', 'e.g. name@example.com', limits.email, 'email')}
            {text('mobile', 'Phone number', 'e.g. 0412 345 678', limits.mobile, 'tel')}
            {select('state', 'State', 'Select a state', rules.states)}
          </div>
        </Card>
        <Card title="Account details">
          <div className={styles.formGrid}>
            {select('user_type', 'Account type', 'Select an account type', [
              { value: '2', label: 'Personal' }, { value: '1', label: 'Business' },
            ])}
            {select('account_type', 'How will they use SniffSpace?', 'Select how they will use it', [
              { value: 'dog', label: 'Guest' }, { value: 'space', label: 'Host' }, { value: 'both', label: 'Guest and host' },
            ])}
            {form.user_type === '1' ? <>
              {text('business_name', 'Business name', 'Enter the business name', limits.business_name)}
              {text('abn', 'ABN', 'e.g. 12 345 678 901', limits.abn)}
            </> : null}
          </div>
        </Card>
        <Card title="Communication preferences">
          <div className={styles.preferences}>
            <div className={styles.preference}>
              <strong>Account &amp; Service Updates</strong>
              <p>Account notices, booking confirmations and vaccination reminders are separate from marketing preferences.</p>
            </div>
            <div className={styles.preference}>
              <label className={styles.consent}>
                <input type="checkbox" name="is_newsletter" aria-describedby="news-preference" checked={form.is_newsletter === 1}
                  disabled={busy} onChange={event => change('is_newsletter', event.target.checked ? 1 : 0)} />
                The customer has agreed to receive SniffSpace News &amp; Offers.
              </label>
              <p id="news-preference">This optional subscription covers tips, news and promotions. The customer can unsubscribe at any time.</p>
            </div>
          </div>
        </Card>
        <div className={styles.stickyFooter}>
          <span>{dirty ? 'You have unsaved changes.' : 'No changes yet.'}</span>
          <Button onClick={() => navigate('/customers')} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" icon={<UserPlus size={16} aria-hidden="true" />} loading={busy} disabled={busy}>
            Create customer
          </Button>
        </div>
      </form>
      <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?"
        message="Your changes to this customer will be lost." confirmLabel="Leave" tone="danger"
        onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
    </>
  );
}
