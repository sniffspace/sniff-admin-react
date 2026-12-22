import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { PageHead, Button, LinkButton, Card, Field, inputClassName, selectClassName } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError, fieldOf, messageOf } from '@/lib/http';
import { IdentityAccessBar } from '@/modules/identity';
import { accessApi, accessKeys } from './api';
import type { AdminChallenge } from './api';
import styles from './NewAdmin.module.css';
import shared from './Access.module.css';
import { PasswordChecklist } from '@/components/common/PasswordChecklist';
import { PASSWORD_HINT, PASSWORD_MAX, passwordProblem } from '@/lib/passwordPolicy';

const initial = { firstname: '', lastname: '', email: '', roll_id: '', password: '', confirm: '', verification_code: '' };
type Key = keyof typeof initial;
type Errors = Partial<Record<Key | 'form', string>>;
type Proof = AdminChallenge & { expires: number; resend: number };
const namePattern = /^[A-Za-zÀ-ÖØ-öø-ÿ'’. -]+$/;
const emailPattern = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;

/**
 * Presents a separate verified registration form for a new admin identity.
 * @returns {React.ReactElement} The registration page or its permission warning.
 */
export default function NewAdminUserPage() {
  const { can } = useAuth();
  const permitted = can('admins.view') && can('admins.edit');
  const navigate = useNavigate();
  const cache = useQueryClient();
  const roles = useQuery({
    queryKey: accessKeys.roles,
    queryFn: ({ signal }) => accessApi.roles(signal),
    enabled: permitted,
  });
  const assignable = (roles.data?.rows ?? []).filter(role => role.permissions.every(key => can(key)));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [proof, setProof] = useState<Proof | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState<'send' | 'save' | null>(null);
  const pending = useRef(false);
  const address = form.email.trim().toLowerCase();
  const validEmail = address.length <= 191 && emailPattern.test(address);
  const role = assignable.find(candidate => String(candidate.id) === form.roll_id);

  useEffect(() => { document.title = 'New admin user · SniffSpace Admin'; }, []);
  useEffect(() => {
    if (!proof) return;
    const timer = window.setInterval(() => {
      setWait(Math.max(0, Math.ceil((proof.resend - Date.now()) / 1000)));
      if (Date.now() >= proof.expires) {
        setProof(null);
        setForm(current => ({ ...current, verification_code: '' }));
        setErrors(current => ({ ...current, email: 'The code expired. Request a new email code.' }));
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [proof]);

  /**
   * Invalidates a previous email challenge as soon as the destination changes.
   * @param {Key} key - Field being edited.
   * @param {string} value - Current input.
   * @returns {void}
   */
  function change(key: Key, value: string) {
    const reset = key === 'email' && address !== value.trim().toLowerCase();
    if (reset) { setProof(null); setWait(0); }
    setForm(current => ({ ...current, [key]: value, ...(reset ? { verification_code: '' } : {}) }));
    setErrors(current => ({ ...current, [key]: undefined, form: undefined }));
  }

  /**
   * Handles one explicit send or save. Credentials stay outside the query cache.
   * @param {'send' | 'save'} action - Requested operation.
   * @returns {Promise<void>} Completes after one response or local validation.
   */
  async function submit(action: 'send' | 'save') {
    if (!permitted || pending.current || (action === 'send' && wait > 0)) return;
    const next: Errors = {};
    if (!validEmail) next.email = 'Enter a valid email address.';
    const firstname = form.firstname.trim();
    const lastname = form.lastname.trim();
    if (action === 'save') {
      if (!firstname || !namePattern.test(firstname)) next.firstname = 'Enter a first name using letters, spaces, apostrophes, hyphens or full stops.';
      else if (new TextEncoder().encode(firstname).length > 47) next.firstname = 'The first name is too long to store securely. Please shorten it.';
      if (!lastname || !namePattern.test(lastname)) next.lastname = 'Enter a surname using letters, spaces, apostrophes, hyphens or full stops.';
      if (!role) next.roll_id = 'Choose an admin role.';
      const problem = passwordProblem(form.password, [firstname, lastname, form.email]);
      if (problem) next.password = problem;
      if (form.password !== form.confirm) next.confirm = 'Passwords do not match.';
      if (!proof || Date.now() >= proof.expires) next.email ??= 'Request an email code before creating the account.';
      else if (!/^\d{6}$/.test(form.verification_code)) next.verification_code = 'Enter the six-digit email code.';
    }
    setErrors(next);
    if (Object.keys(next).length) {
      window.requestAnimationFrame(() => document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus());
      return;
    }
    pending.current = true;
    setBusy(action);
    try {
      if (action === 'send') {
        const sent = await accessApi.verifyAdmin(address);
        setProof({ ...sent, expires: Date.now() + sent.expires_in_seconds * 1000, resend: Date.now() + sent.resend_after_seconds * 1000 });
        setWait(sent.resend_after_seconds);
        setForm(current => ({ ...current, verification_code: '' }));
        toast.success('Email code sent', 'Ask the account holder for the verification code.');
      } else if (proof && role) {
        const created = await accessApi.createAdmin({
          firstname, lastname, email: address, roll_id: role.id, password: form.password,
          challenge_id: proof.challenge_id, verification_code: form.verification_code,
        });
        setProof(null);
        setForm(initial);
        void cache.invalidateQueries({ queryKey: accessKeys.adminsAll });
        void cache.invalidateQueries({ queryKey: accessKeys.roles });
        void cache.invalidateQueries({ queryKey: ['customers'] });
        toast.success('Admin user created', `Account ${created.id} can sign in with a password and an email code.`);
        void navigate('/admins', { replace: true });
      }
    } catch (error) {
      const field = fieldOf(error);
      const message = messageOf(error);
      if (action === 'save' && (field === 'challenge_id' || (error instanceof ApiError && [409, 503].includes(error.status)))) {
        setProof(null);
        setWait(0);
        setForm(current => ({ ...current, verification_code: '' }));
      }
      const target = field === 'challenge_id' ? 'email' : field && Object.hasOwn(initial, field) ? field : 'form';
      setErrors({ [target]: message });
      toast.error(action === 'send' ? 'Email code not sent' : 'Admin user could not be created', message);
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  /**
   * Renders one labelled input with its field-specific errors and limits.
   * @param {Key} key - Form field.
   * @param {string} label - Visible label.
   * @param {number} maxLength - Maximum input length.
   * @param {string} type - Native input type.
   * @param {string} [hint] - Optional supporting text.
   * @returns {React.ReactElement} An accessible input.
   */
  function input(key: Key, label: string, maxLength: number, type = 'text', hint?: string) {
    const code = key === 'verification_code';
    return (
      <Field label={label} required error={errors[key]} hint={hint}>
        {({ id, describedBy, invalid }) => (
          <input id={id} className={inputClassName} required type={type} maxLength={maxLength} value={form[key]}
            inputMode={code ? 'numeric' : undefined} autoComplete={code ? 'one-time-code' : type === 'password' ? 'new-password' : 'off'}
            aria-invalid={invalid || undefined} aria-describedby={describedBy}
            onChange={event => change(key, code ? event.target.value.replace(/\D/g, '') : event.target.value)} />
        )}
      </Field>
    );
  }

  return (
    <>
      <PageHead title="New admin user" crumbs={[{ label: 'System' }, { label: 'Admin users', to: '/admins' }, { label: 'New admin user' }]}
        subtitle="Create a sign-in for someone who does not have a SniffSpace account."
        actions={<LinkButton to="/admins">Back to admin users</LinkButton>} />
      {!permitted ? <p className={shared.formError} role="alert">You do not have permission to create admin users.</p> : (
        <>
          <IdentityAccessBar />
          <form noValidate onSubmit={event => { event.preventDefault(); void submit('save'); }} aria-busy={Boolean(busy)}>
            {errors.form && <p className={shared.formError} role="alert">{errors.form}</p>}
            <fieldset className={styles.fields} disabled={Boolean(busy)}>
              <legend className="visually-hidden">New admin account</legend>
              <Card title="Account details" description="For existing accounts, use Give admin access on the admin users page.">
                <div className={styles.stack}>
                  <div className={styles.names}>
                    {input('firstname', 'First name', 50)}
                    {input('lastname', 'Surname', 50)}
                  </div>
                  {input('email', 'Email address', 191, 'email')}
                  <div className={styles.verify}>
                    <Button icon={<Mail size={16} aria-hidden="true" />} loading={busy === 'send'} disabled={wait > 0}
                      onClick={() => void submit('send')}>
                      {!proof ? 'Send email code' : wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
                    </Button>
                    <p role="status">{proof ? 'Code sent. It expires in 10 minutes.' : 'Ask the account holder to confirm their email.'}</p>
                  </div>
                  {proof && input('verification_code', 'Verification code', 6, 'text', 'Enter the six digits from the email.')}
                </div>
              </Card>
              <Card title="Role and sign-in" description="Choose the access this person needs.">
                <div className={styles.stack}>
                  {roles.isError && <p role="alert">Roles could not be loaded. <Button onClick={() => void roles.refetch()}>Try again</Button></p>}
                  {roles.data && !assignable.length && <p role="status">Your role has no assignable roles.</p>}
                  <Field label="Role" required error={errors.roll_id} hint={role?.full_access ? 'This role grants full access to the admin panel.' : undefined}>
                    {({ id, describedBy, invalid }) => (
                      <select id={id} className={selectClassName} required value={form.roll_id} aria-invalid={invalid || undefined}
                        aria-describedby={describedBy} onChange={event => change('roll_id', event.target.value)}>
                        <option value="">{roles.isPending ? 'Loading roles…' : 'Choose a role'}</option>
                        {assignable.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
                      </select>
                    )}
                  </Field>
                  {input('password', 'Password', PASSWORD_MAX, 'password', `${PASSWORD_HINT} The password will never be emailed.`)}
                  {input('confirm', 'Confirm password', PASSWORD_MAX, 'password')}
                  <PasswordChecklist value={form.password} personal={[form.firstname, form.lastname, form.email]} />
                  <div className={styles.security}><ShieldCheck size={20} aria-hidden="true" />
                    <span>Sign-in also requires a code sent to the verified email address.</span>
                  </div>
                </div>
              </Card>
            </fieldset>
            <div className={styles.actions}>
              <Button disabled={Boolean(busy)} onClick={() => void navigate('/admins')}>Cancel</Button>
              <Button variant="primary" type="submit" disabled={Boolean(busy)} loading={busy === 'save'}
                icon={<UserPlus size={16} aria-hidden="true" />}>Create admin user</Button>
            </div>
          </form>
        </>
      )}
    </>
  );
}
