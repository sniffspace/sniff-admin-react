import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { Button, Card, Field, PageHead, inputClassName, selectClassName } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { IdentityAccessBar } from '@/modules/identity';
import { unreadableText } from '@/modules/customers/api';
import styles from '@/modules/customers/Customers.module.css';
import { profileApi, profileKeys } from './api';
import type { Profile, ProfileData, ProfileLimits, ProfileSave } from './api';

/** The form: every value as typed; the country as the select's value. */
interface Form {
  firstname: string;
  username: string;
  phone: string;
  fax: string;
  address: string;
  suburb: string;
  state: string;
  country_id: string;
  postcode: string;
  lastname: string;
  mobile: string;
  password: string;
  confirm_password: string;
}
type Key = keyof Form;
type Errors = Partial<Record<Key | 'form', string>>;

const NAME_PATTERN = /^[A-Za-zÀ-ÖØ-öø-ÿ'’. -]+$/;
const NAME_HINT = "letters, spaces and ' - . characters";
const LABELS: Record<string, string> = {
  firstname: 'Name',
  lastname: 'Surname',
  username: 'Username',
  phone: 'Phone',
  mobile: 'Mobile',
  fax: 'Fax',
  address: 'Address',
  suburb: 'Suburb',
  state: 'State',
  country: 'Country',
  postcode: 'Postcode',
  password: 'Password',
};

const formFrom = (p: Profile): Form => ({
  firstname: p.firstname,
  username: p.username,
  phone: p.phone,
  fax: p.fax,
  address: p.address,
  suburb: p.suburb,
  state: p.state,
  country_id: String(p.country_id || 0),
  postcode: p.postcode,
  lastname: p.identity === 'ok' ? p.lastname ?? '' : '',
  mobile: p.identity === 'ok' ? p.mobile ?? '' : '',
  password: '',
  confirm_password: '',
});

/** Old myAdmin's checks, in its order and with the server's own words (the server checks again and decides). */
function check(f: Form, limits: ProfileLimits, identityOk: boolean): Errors {
  const e: Errors = {};
  const name = f.firstname.trim();
  if (!name) e.firstname = 'Please enter your name.';
  else if (name.length > limits.firstname) e.firstname = `Name must be 1 to ${limits.firstname} characters.`;
  else if (!NAME_PATTERN.test(name)) e.firstname = `Name can only contain ${NAME_HINT}`;

  const user = f.username.trim();
  if (!user) e.username = 'Please enter your username.';
  else if (user.length < 6) e.username = 'Username must have at least 6 characters.';
  else if (user.length > limits.username) e.username = `Username can be up to ${limits.username} characters.`;
  else if (/\s/.test(user)) e.username = 'Whitespace is not allowed in the username.';
  else if (user.startsWith('_')) e.username = 'Username should not start with an underscore (_).';
  else if (!/^[A-Za-z0-9_]+$/.test(user)) e.username = 'Username can only contain letters, numbers and underscores (_).';

  for (const [key, label] of [['phone', 'Phone'], ['fax', 'Fax']] as const) {
    const digits = f[key].replace(/\s+/g, '');
    if (digits && !/^\d+$/.test(digits)) e[key] = `${label} can contain digits only.`;
    else if (digits && digits.length !== 10) e[key] = `${label} must be 10 digits long.`;
  }
  for (const [key, label] of [['address', 'Address'], ['suburb', 'Suburb'], ['state', 'State']] as const) {
    const value = f[key].trim();
    if (value.length > limits[key]) e[key] = `${label} can be up to ${limits[key]} characters.`;
    else if (/[<>]/.test(value)) e[key] = `${label} cannot contain the < or > characters.`;
  }
  const postcode = f.postcode.trim();
  if (postcode && !/^\d+$/.test(postcode)) e.postcode = 'Postcode can contain digits only.';
  else if (postcode && postcode.length !== 4) e.postcode = 'Postcode must be 4 digits.';

  if (identityOk) {
    const last = f.lastname.trim();
    if (!last) e.lastname = 'Please enter your surname.';
    else if (last.length > limits.lastname) e.lastname = `Surname must be 1 to ${limits.lastname} characters.`;
    else if (!NAME_PATTERN.test(last)) e.lastname = `Surname can only contain ${NAME_HINT}`;
    if (!f.mobile.trim()) e.mobile = 'Please enter your mobile number.';
    else if (!/^[0-9+\-\s()]*$/.test(f.mobile)) e.mobile = 'Please enter a valid Australian phone number.';
    if (f.password) {
      if (f.password.length < 7) e.password = 'Password must have at least 7 characters.';
      else if (f.password.length > limits.password) e.password = `Password can be up to ${limits.password} characters.`;
      else if (!/[A-Z]/.test(f.password) || !/\d/.test(f.password) || !/[^A-Za-z0-9\s]/.test(f.password)) e.password = 'Password must have at least one uppercase letter, one digit and one special character.';
      else if (/\s/.test(f.password)) e.password = 'Whitespace is not allowed in the password.';
      else if (!f.confirm_password) e.confirm_password = 'Please confirm the new password.';
      else if (f.confirm_password !== f.password) e.confirm_password = 'Confirm password must be the same as the new password.';
    }
  }
  return e;
}

/**
 * My profile - old myAdmin's "update profile" (owner, 26 Nov 2026). Name, username, phone, fax and
 * the address are the admin's own row and save straight away; surname, mobile and a new password
 * are kept in the sign-in service, so they change only after the access code. The email is the
 * sign-in address and is never changed here.
 */
export default function ProfilePage() {
  const queryClient = useQueryClient();
  const { refresh } = useAuth();
  const query = useQuery({ queryKey: profileKeys.me, queryFn: ({ signal }) => profileApi.get(signal) });
  const data = query.data;
  const p = data?.profile;
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [dirty, setDirty] = useState(false);
  const [problemTick, setProblemTick] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const shownIdentity = useRef<string | null>(null);

  useEffect(() => {
    document.title = 'My profile · SniffSpace Admin';
  }, []);
  useEffect(() => {
    if (p && !form) {
      setForm(formFrom(p));
      shownIdentity.current = p.identity;
    }
  }, [p, form]);
  /* The access code entered (or its window ended) while the page is open: the surname, mobile and
     password follow, and everything else typed so far stays. */
  useEffect(() => {
    if (!p || !form || shownIdentity.current === p.identity) return;
    shownIdentity.current = p.identity;
    setForm((f) => (f ? { ...f, lastname: p.identity === 'ok' ? p.lastname ?? '' : '', mobile: p.identity === 'ok' ? p.mobile ?? '' : '', password: '', confirm_password: '' } : f));
    setErrors((e) => ({ ...e, lastname: undefined, mobile: undefined, password: undefined, confirm_password: undefined }));
  }, [p, form]);
  /* After a refused save, the first field with a problem gets the focus. */
  useEffect(() => {
    if (problemTick) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problemTick]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  const save = useMutation({ mutationFn: (body: ProfileSave) => profileApi.save(body) });

  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!data || !p || !form) return <PawLoader label="Loading your profile…" />;

  const limits = data.limits;
  const identityOk = p.identity === 'ok';
  const set = (key: Key, value: string) => {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setErrors((e) => ({ ...e, [key]: undefined, form: undefined }));
    setDirty(true);
  };

  const submit = async () => {
    if (save.isPending) return;
    const found = check(form, limits, identityOk);
    setErrors(found);
    if (Object.keys(found).length) {
      setProblemTick((n) => n + 1);
      return;
    }
    const body: ProfileSave = {
      firstname: form.firstname.trim(),
      username: form.username.trim(),
      phone: form.phone.replace(/\s+/g, ''),
      fax: form.fax.replace(/\s+/g, ''),
      address: form.address.trim(),
      suburb: form.suburb.trim(),
      state: form.state.trim(),
      country_id: Number(form.country_id) || 0,
      postcode: form.postcode.trim(),
      /* The surname, mobile and password go only once their real values are on the page. */
      ...(identityOk ? { lastname: form.lastname.trim(), mobile: form.mobile.trim() } : {}),
      ...(identityOk && form.password ? { password: form.password, confirm_password: form.confirm_password } : {}),
    };
    try {
      const result = await save.mutateAsync(body);
      toast.success('Profile saved', `Changed: ${result.changed.map((k) => LABELS[k] ?? k).join(', ')}.`);
      setDirty(false);
      await queryClient.invalidateQueries({ queryKey: profileKeys.me });
      const fresh = queryClient.getQueryData<ProfileData>(profileKeys.me);
      if (fresh) {
        shownIdentity.current = fresh.profile.identity;
        setForm(formFrom(fresh.profile));
      }
      void refresh(); // the name in the top bar
    } catch (error) {
      if (error instanceof ApiError && error.status === 400 && error.message === 'Nothing has changed.') {
        toast.info('Nothing to save', 'No details were changed.');
        setDirty(false);
        return;
      }
      const fieldName = error instanceof ApiError ? ((error.body as { data?: { field?: string } } | undefined)?.data?.field ?? null) : null;
      if (fieldName && fieldName in form) {
        setErrors({ [fieldName]: messageOf(error) });
        setProblemTick((n) => n + 1);
      } else setErrors({ form: messageOf(error) });
      toast.error('Not saved', messageOf(error));
    }
  };

  const input = (key: Key, label: string, opts: { placeholder: string; required?: boolean; hint?: string; max?: number; type?: string; numeric?: boolean; autoComplete?: string }) => (
    <Field label={label} required={opts.required} hint={opts.hint} error={errors[key]}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          name={key}
          required={opts.required}
          placeholder={opts.placeholder}
          className={inputClassName}
          type={opts.type ?? 'text'}
          inputMode={opts.numeric ? 'numeric' : undefined}
          value={form[key]}
          maxLength={opts.max}
          disabled={save.isPending}
          onChange={(e) => set(key, e.target.value)}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          autoComplete={opts.autoComplete ?? 'off'}
        />
      )}
    </Field>
  );
  const readOnly = (label: string, value: string | null, hint?: string) => (
    <Field label={label} hint={hint}>
      {({ id, describedBy }) => <output id={id} aria-describedby={describedBy} className={styles.readOnly}>{value ?? unreadableText(p.identity)}</output>}
    </Field>
  );

  return (
    <>
      <PageHead title="My profile" crumbs={[{ label: 'My profile' }]} subtitle="Update your own SniffSpace admin account. Fields marked with an asterisk are required." />

      <IdentityAccessBar />
      {data.notice ? (
        <p className={styles.notice} role="status">
          {data.notice}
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
        <Card title="Admin details" aria-label="Admin details">
          <div className={styles.formGrid}>
            {input('firstname', 'Name', { required: true, max: limits.firstname, placeholder: 'e.g. John', autoComplete: 'given-name', hint: 'Your first name in the admin area.' })}
            {input('username', 'Username', { required: true, max: limits.username, placeholder: 'e.g. alex_smith',
              hint: `Use 6 to ${limits.username} letters, numbers or underscores. Start with a letter or number.` })}
            {input('phone', 'Phone', { type: 'tel', numeric: true, max: limits.phone + 4, placeholder: 'e.g. 02 1234 5678', hint: 'Optional, 10 digits.' })}
            {input('fax', 'Fax', { type: 'tel', numeric: true, max: limits.fax + 4, placeholder: 'e.g. 02 1234 5678', hint: 'Optional, 10 digits.' })}
          </div>
        </Card>

        <Card title="Sign-in details" aria-label="Sign-in details">
          {p.identity === 'masked' ? (
            <p className={styles.notice} role="status">Enter your access code to change your surname, mobile or password.</p>
          ) : null}
          <div className={styles.formGrid}>
            {identityOk ? input('lastname', 'Surname', { required: true, max: limits.lastname, placeholder: 'e.g. Smith', autoComplete: 'family-name' }) : readOnly('Surname', p.lastname)}
            {identityOk ? input('mobile', 'Mobile', { type: 'tel', required: true, max: 20, placeholder: 'e.g. 0412 345 678', hint: 'Australian number.' }) : readOnly('Mobile', p.mobile)}
            {readOnly('Email', p.email, 'Your sign-in email is read-only.')}
          </div>
        </Card>

        <Card title="Address" aria-label="Address">
          <div className={styles.formGrid}>
            {input('address', 'Address', { max: limits.address, placeholder: 'e.g. 12 Park Street', autoComplete: 'address-line1' })}
            {input('suburb', 'Suburb', { max: limits.suburb, placeholder: 'e.g. Newtown', autoComplete: 'address-level2' })}
            {input('state', 'State', { max: limits.state, placeholder: 'e.g. NSW', autoComplete: 'address-level1' })}
            {input('postcode', 'Postcode', { numeric: true, max: limits.postcode, placeholder: 'e.g. 2042', autoComplete: 'postal-code' })}
            <Field label="Country" error={errors.country_id}>
              {({ id, describedBy, invalid }) => (
                <select id={id} name="country_id" className={selectClassName} value={form.country_id} disabled={save.isPending}
                  onChange={event => set('country_id', event.target.value)} aria-describedby={describedBy} aria-invalid={invalid || undefined}>
                  <option value="0">Not set</option>
                  {data.countries.map(country => <option key={country.id} value={String(country.id)}>{country.name}</option>)}
                </select>
              )}
            </Field>
          </div>
        </Card>

        {identityOk ? (
          <Card title="Change password" aria-label="Change password" description="Leave both fields empty to keep your current password.">
            <div className={styles.formGrid}>
              {input('password', 'New password', { type: 'password', max: limits.password, placeholder: 'Enter a new password', autoComplete: 'new-password',
                hint: `Use 7 to ${limits.password} characters with an uppercase letter, a number and a special character. No spaces.` })}
              {input('confirm_password', 'Confirm new password', { type: 'password', max: limits.password,
                placeholder: 'Re-enter your new password', autoComplete: 'new-password', required: Boolean(form.password) })}
            </div>
          </Card>
        ) : null}

        <div className={styles.stickyFooter}>
          <span className="text-muted">{dirty ? 'You have unsaved changes.' : 'No changes yet.'}</span>
          <Button type="submit" variant="primary" icon={<Save size={16} aria-hidden="true" />} loading={save.isPending}>
            Save
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes to your profile will be lost."
        confirmLabel="Leave"
        tone="danger"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}
