import { useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { Button, Card, Field, PageHead, inputClassName, selectClassName } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { STATE_OPTIONS } from '@/modules/dashboard/api';
import { customerKeys, customersApi, unreadableText } from './api';
import type { CustomerDetail, CustomerEdit } from './api';
import styles from './Customers.module.css';

type FieldKey = keyof CustomerEdit;
type Errors = Partial<Record<FieldKey | 'form', string>>;

const NAME_PATTERN = /^[A-Za-zÀ-ÖØ-öø-ÿ'’. -]+$/;
const USES = [
  { value: 'dog', label: 'Dog owner (books spaces)' },
  { value: 'space', label: 'Host (lists spaces)' },
  { value: 'both', label: 'Both' },
] as const;

const LABELS: Record<FieldKey, string> = {
  firstname: 'First name',
  lastname: 'Surname',
  mobile: 'Mobile',
  state: 'State',
  account_type: 'Uses SniffSpace as',
  user_type: 'Personal or business',
  abn: 'ABN',
  business_name: 'Business name',
};

const formFrom = (c: CustomerDetail): CustomerEdit => ({
  firstname: c.firstname,
  lastname: c.lastname ?? '',
  mobile: c.mobile ?? '',
  state: STATE_OPTIONS.some((s) => s.value === c.state.toUpperCase()) ? c.state.toUpperCase() : '',
  account_type: c.account_type ?? 'both',
  user_type: c.user_type === 'business' ? '1' : '2',
  abn: c.abn,
  business_name: c.business_name,
});

/**
 * Quick checks before the server's (the server's rules and words decide).
 *
 * @param form - The values on the form.
 * @param identityOk - Whether the real surname and mobile are shown, so they can be checked.
 * @param storedFirst - The first name the account holds. An account that never finished signing up has none,
 *   and an unchanged empty name must not stop the other details saving (the field is locked until the access code).
 * @returns One message per field at fault.
 */
function check(form: CustomerEdit, identityOk: boolean, storedFirst: string): Errors {
  const e: Errors = {};
  const first = form.firstname.trim();
  if (!first) { if (storedFirst.trim()) e.firstname = 'Please enter the first name.'; }
  else if (first.length > 50) e.firstname = 'First name must be 1 to 50 characters.';
  else if (!NAME_PATTERN.test(first)) e.firstname = "First name can only contain letters, spaces and ' - . characters";
  if (identityOk) {
    const last = form.lastname.trim();
    if (last.length > 50) e.lastname = 'Surname must be 1 to 50 characters.';
    else if (last && !NAME_PATTERN.test(last)) e.lastname = "Surname can only contain letters, spaces and ' - . characters";
    if (form.mobile && !/^[0-9+\-\s()]*$/.test(form.mobile)) e.mobile = 'Please enter a valid phone number.';
  }
  if (form.user_type === '1') {
    if (!/^\d{11}$/.test(form.abn.trim())) e.abn = form.abn.trim() ? 'ABN must be exactly 11 digits.' : 'Please enter the 11-digit ABN number.';
    if (!form.business_name.trim()) e.business_name = 'Please enter the business name.';
  }
  return e;
}

/**
 * Edit a customer: the fields the app's Personal Details screen edits, plus
 * myAdmin's business name. Saving goes back to the customer's page. Email and
 * verification are the customer's own and are not edited here.
 */
export default function CustomerEditPage() {
  const { id: rawId } = useParams();
  return <CustomerEditor key={rawId} id={Number(rawId)} />;
}

/**
 * Keeps edits and private values scoped to the customer in the current route.
 *
 * @param props - The customer ID from the route.
 * @returns The editable record or its loading, access or error state.
 */
function CustomerEditor({ id }: { id: number }) {
  const valid = Number.isInteger(id) && id > 0;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const canEdit = can('customers.edit');

  const record = useQuery({ queryKey: customerKeys.one(id), queryFn: ({ signal }) => customersApi.one(id, signal), enabled: valid });
  const c = record.data?.customer;
  const [form, setForm] = useState<CustomerEdit | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [dirty, setDirty] = useState(false);
  const leaving = useRef(false);
  const [shownIdentity, setShownIdentity] = useState<CustomerDetail['identity'] | null>(null);
  const [problemTick, setProblemTick] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!c || (form && shownIdentity === c.identity)) return;
    const initial = formFrom(c);
    // Refresh the protected inputs on unlock and expiry without discarding the account selections.
    setForm(current => current ? {
      ...current, firstname: initial.firstname, lastname: initial.lastname, mobile: initial.mobile,
    } : initial);
    setErrors(current => ({ ...current, firstname: undefined, lastname: undefined, mobile: undefined }));
    setShownIdentity(c.identity);
  }, [c, form, shownIdentity]);
  const ready = Boolean(form && c && c.identity === shownIdentity);
  useEffect(() => {
    // On a phone the first unlocked field may sit far below the customer's name and access controls.
    if (!ready || window.matchMedia?.('(pointer: coarse)').matches) return;
    const field = formRef.current?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled)');
    if (field && field.getBoundingClientRect().bottom <= window.innerHeight) field.focus({ preventScroll: true });
  }, [ready]);
  useEffect(() => {
    if (!problemTick) return;
    const invalid = '[aria-invalid="true"]:not(:disabled), input[type="radio"][data-error]:checked:not(:disabled)';
    formRef.current?.querySelector<HTMLElement>(invalid)?.focus();
  }, [problemTick]);
  const name = c ? [c.firstname, c.lastname].filter(Boolean).join(' ') || `Customer ${c.id}` : 'Customer';
  useEffect(() => {
    document.title = `Edit ${name} · Users · SniffSpace Admin`;
  }, [name]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);

  const save = useMutation({
    mutationFn: (body: Partial<CustomerEdit>) => customersApi.update(id, body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: customerKeys.all }),
  });

  const backToView = () => {
    leaving.current = true;
    navigate(`/customers/${id}`, { replace: true });
  };

  if (!valid) return <ErrorState error={new Error('That customer does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!ready || !c || !form) return <PawLoader label="Loading the customer…" />;
  if (!canEdit) return <ErrorState error={new Error('Your role cannot edit customers.')} />;
  if (c.deleted) return <ErrorState error={new Error('This account has been deleted, so it can no longer be edited.')} />;

  const identityOk = c.identity === 'ok';
  const set = <K extends FieldKey>(key: K, value: CustomerEdit[K]) => {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setErrors((e) => ({ ...e, [key]: undefined, form: undefined }));
    setDirty(true);
  };

  const submit = async () => {
    if (save.isPending) return;
    const found = check(form, identityOk, c.firstname ?? '');
    setErrors(found);
    if (Object.keys(found).length) {
      setProblemTick(n => n + 1);
      return;
    }
    /* Surname and mobile go only when their real values could be read; otherwise the server keeps them as they are. */
    const { lastname, mobile, ...rest } = form;
    const body: Partial<CustomerEdit> = { ...rest, firstname: rest.firstname.trim(), ...(identityOk ? { lastname: lastname.trim(), mobile: mobile.trim() } : {}) };
    try {
      const result = await save.mutateAsync(body);
      toast.success('Customer saved', `Changed: ${result.changed.map((k) => LABELS[k] ?? k).join(', ')}.`);
      backToView();
    } catch (error) {
      if (error instanceof ApiError && error.status === 400 && error.message === 'Nothing has changed.') {
        toast.info('Nothing to save', 'No details were changed.');
        backToView();
        return;
      }
      const field = error instanceof ApiError ? ((error.body as { data?: { field?: FieldKey } } | undefined)?.data?.field ?? null) : null;
      if (field && Object.hasOwn(form, field)) {
        setErrors({ [field]: messageOf(error) });
        setProblemTick(n => n + 1);
      } else setErrors({ form: messageOf(error) });
      toast.error('Not saved', messageOf(error));
    }
  };

  const text = (key: 'firstname' | 'lastname' | 'mobile' | 'abn' | 'business_name', label: string, opts: { placeholder: string; required?: boolean; hint?: string; max?: number; disabled?: boolean; type?: string }) => (
    <Field label={label} required={opts.required} hint={opts.hint} error={errors[key]}>
      {({ id: fieldId, describedBy, invalid }) => (
        <input
          id={fieldId}
          name={key}
          placeholder={opts.placeholder}
          required={opts.required && !opts.disabled}
          inputMode={key === 'abn' ? 'numeric' : undefined}
          className={inputClassName}
          type={opts.type ?? 'text'}
          value={form[key]}
          maxLength={opts.max}
          disabled={opts.disabled || save.isPending}
          onChange={(e) => set(key, e.target.value)}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          autoComplete="off"
        />
      )}
    </Field>
  );

  return (
    <>
      <PageHead
        title={`Edit ${name}`}
        crumbs={[{ label: 'Operations' }, { label: 'Users', to: '/customers' }, { label: name, to: `/customers/${id}` }, { label: 'Edit' }]}
        subtitle={`Customer ${c.id}. Saving returns you to the customer’s page and leaves verification unchanged.`}
      />

      <IdentityAccessBar />
      {c.identity === 'masked' ? (
        <p data-cue-clear className={styles.notice} role="status">
          Select Show and enter your access code to edit the name and mobile. You can change the state and account settings now.
        </p>
      ) : !identityOk ? (
        <p data-cue-clear className={styles.notice} role="status">
          {c.identity === 'missing'
            ? 'This customer has no record in the sign-in service, so the surname and mobile cannot be changed. The other details can.'
            : 'The sign-in service could not be read, so the surname, mobile and first name cannot be changed right now. The other details can.'}
        </p>
      ) : null}
      {errors.form ? (
        <p className={styles.formError} role="alert">
          {errors.form}
        </p>
      ) : null}

      <form
        ref={formRef}
        className={`${styles.editStack} ${styles.profileForm}`}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Card title="Customer details" aria-label="Customer details">
          <div className={styles.formGrid}>
            {text('firstname', 'First name', { required: true, max: 50, placeholder: 'e.g. John', disabled: c.identity === 'unavailable' || c.identity === 'masked' })}
            {identityOk ? text('lastname', 'Surname', { max: 50, placeholder: 'e.g. Smith' }) : <Field label="Surname">{({ id }) => <output id={id} className={styles.readOnly}>{unreadableText(c.identity)}</output>}</Field>}
            {identityOk
              ? text('mobile', 'Mobile', { type: 'tel', max: 20, placeholder: 'e.g. 0412 345 678', hint: 'Australian number.' })
              : <Field label="Mobile">{({ id }) => <output id={id} className={styles.readOnly}>{unreadableText(c.identity)}</output>}</Field>}
            <Field label="Email" hint="Only the customer can change it in the app.">
              {({ id, describedBy }) => <output id={id} aria-describedby={describedBy} className={styles.readOnly}>{c.email ?? unreadableText(c.identity)}</output>}
            </Field>
            <Field label="State" error={errors.state}>
              {({ id: fieldId, describedBy, invalid }) => (
                <select id={fieldId} name="state" className={selectClassName} value={form.state} disabled={save.isPending} onChange={(e) => set('state', e.target.value)} aria-describedby={describedBy} aria-invalid={invalid || undefined}>
                  <option value="">Not set</option>
                  {STATE_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        </Card>

        <Card title="Account settings" aria-label="Account settings">
          <div className={styles.optionGrid}>
            <fieldset className={styles.choiceGroup}>
              <legend>How do they use SniffSpace?</legend>
              {USES.map((u) => (
                <label key={u.value} htmlFor={`uses-${u.value}`} className={styles.choice}>
                  <input id={`uses-${u.value}`} type="radio" name="account_type" value={u.value} checked={form.account_type === u.value}
                    onChange={() => set('account_type', u.value)} disabled={save.isPending}
                    data-error={errors.account_type ? true : undefined} aria-describedby={errors.account_type ? 'uses-error' : undefined} />
                  {u.label}
                </label>
              ))}
              {errors.account_type && <span id="uses-error" className={styles.choiceError} role="alert">{errors.account_type}</span>}
            </fieldset>
            <fieldset className={styles.choiceGroup}>
              <legend>Account type</legend>
              <label htmlFor="kind-personal" className={styles.choice}>
                <input id="kind-personal" type="radio" name="user_type" value="2" checked={form.user_type === '2'} onChange={() => set('user_type', '2')}
                  disabled={save.isPending} data-error={errors.user_type ? true : undefined} aria-describedby={errors.user_type ? 'kind-error' : undefined} />
                Personal
              </label>
              <label htmlFor="kind-business" className={styles.choice}>
                <input id="kind-business" type="radio" name="user_type" value="1" checked={form.user_type === '1'} onChange={() => set('user_type', '1')}
                  disabled={save.isPending} data-error={errors.user_type ? true : undefined} aria-describedby={errors.user_type ? 'kind-error' : undefined} />
                Business
              </label>
              {errors.user_type && <span id="kind-error" className={styles.choiceError} role="alert">{errors.user_type}</span>}
            </fieldset>
          </div>
          {form.user_type === '1' ? (
            <div className={styles.formGrid}>
              {text('business_name', 'Business name', { required: true, max: 100, placeholder: 'Enter the business name' })}
              {text('abn', 'ABN', { required: true, max: 11, placeholder: 'e.g. 12345678901', hint: 'Enter all 11 digits.' })}
            </div>
          ) : c.user_type === 'business' ? (
            <p data-cue-clear className={styles.notice} role="status">Changing to Personal clears the business name and ABN when you save.</p>
          ) : null}
        </Card>

        <div className={styles.stickyFooter}>
          <span className="text-muted">{dirty ? 'You have unsaved changes.' : 'No changes yet.'}</span>
          <Button onClick={() => navigate(`/customers/${id}`)} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon={<Save size={16} aria-hidden="true" />} loading={save.isPending}>
            Save
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes to this customer will be lost."
        confirmLabel="Leave"
        tone="danger"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}
