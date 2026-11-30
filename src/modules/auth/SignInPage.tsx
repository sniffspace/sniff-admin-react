import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router';
import { ArrowLeft, Eye, EyeOff, KeyRound, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { session } from '@/lib/session';
import { browser } from '@/lib/browser';
import { ApiError, messageOf } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import { authApi, authAppSignInUrl, returnTo, safeReturnPath } from './api';
import { AuthAppRedirect } from './AuthAppRedirect';
import type { CodeRequired } from './api';
import logo from '@/assets/sniffspace-logo.webp';
import styles from './SignInPage.module.css';

const REASONS: Record<string, string> = {
  expired: 'Your session has ended. Please sign in again.',
  'signed-out': 'You have been signed out.',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FieldErrors = { email?: string; password?: string; code?: string; form?: string };

/**
 * The admin's sign-in - the same concept the old admin uses: email + password,
 * then a 6-digit email code for admins who have it switched on. Only admin
 * roles get past the first step.
 */
export default function SignInPage() {
  const { isSignedIn } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();

  const rawFrom = (location.state as { from?: string } | null)?.from ?? params.get('next') ?? '/';
  const from = safeReturnPath(rawFrom);
  const note = REASONS[params.get('reason') ?? ''];
  const authAppUrl = authAppSignInUrl();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState<CodeRequired | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [resendIn, setResendIn] = useState(0);
  const [info, setInfo] = useState('');

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = 'Sign in · SniffSpace Admin';
  }, []);
  useEffect(() => {
    if (challenge) codeRef.current?.focus();
    else emailRef.current?.focus();
  }, [challenge]);
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);
  if (isSignedIn) return <Navigate to={from} replace />;
  if (authAppUrl) return <AuthAppRedirect url={authAppUrl} from={from} />;

  /* The API names the field it refused (data.field); put the message there. */
  const errorFor = (cause: unknown): FieldErrors => {
    const message = messageOf(cause, 'Sign-in could not be completed. Please try again.');
    if (cause instanceof ApiError) {
      const field = (cause.body as { data?: { field?: string } } | undefined)?.data?.field;
      if (field === 'email' || field === 'password' || field === 'code') return { [field]: message };
    }
    return { form: message };
  };

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    const next: FieldErrors = {};
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) next.email = 'Please enter your email address.';
    else if (!EMAIL_PATTERN.test(cleanEmail)) next.email = 'Please enter a valid email address.';
    if (!password) next.password = 'Please enter your password.';
    setErrors(next);
    if (next.email || next.password) {
      toast.error('Check sign-in details', next.email || next.password);
      return (next.email ? emailRef : passwordRef).current?.focus();
    }

    setBusy(true);
    setInfo('');
    try {
      const step = await authApi.signIn(cleanEmail, password);
      if (step.status === 'signed_in') {
        session.set(step.token, step.user);
        toast.success('Signed in');
        return;
      }
      setPassword('');
      setCode('');
      setChallenge(step);
      setResendIn(step.resend_after_seconds);
    } catch (cause) {
      /* The API says this admin signs in on the SniffSpace sign-in page (its setting is on even if ours is not). */
      const elsewhere =
        cause instanceof ApiError && cause.type === 'sign_in_elsewhere'
          ? (cause.body as { data?: { sign_in_url?: string } } | undefined)?.data?.sign_in_url
          : undefined;
      if (elsewhere && /^https?:\/\//i.test(elsewhere)) {
        returnTo.save(from);
        browser.leaveTo(elsewhere);
        return;
      }
      setErrors(errorFor(cause));
      toast.error('Sign-in failed', messageOf(cause));
      setPassword('');
      passwordRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    if (!challenge) return;
    const clean = code.replace(/\D/g, '');
    if (clean.length !== 6) {
      setErrors({ code: 'Please enter the 6-digit code from your email.' });
      toast.error('Check the code', 'Please enter the 6-digit code from your email.');
      return codeRef.current?.focus();
    }
    setBusy(true);
    setErrors({});
    try {
      const done = await authApi.verifyCode(challenge.challenge_id, clean);
      session.set(done.token, done.user);
      toast.success('Signed in');
    } catch (cause) {
      toast.error('Code not accepted', messageOf(cause));
      const type = cause instanceof ApiError ? cause.type : '';
      /* An expired or used challenge, or a locked code, means starting again. */
      if (type === 'challenge_expired' || type === 'code_used' || type === 'code_locked') {
        setChallenge(null);
        setErrors({ form: messageOf(cause) });
      } else {
        setErrors({ code: messageOf(cause) });
        setCode('');
        codeRef.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!challenge || resendIn > 0 || busy) return;
    setBusy(true);
    setErrors({});
    try {
      const next = await authApi.resendCode(challenge.challenge_id);
      setChallenge(next);
      setCode('');
      setResendIn(next.resend_after_seconds);
      setInfo('A new code is on its way. The previous code no longer works.');
      toast.success('New code requested', 'The previous code no longer works.');
    } catch (cause) {
      toast.error('Code request failed', messageOf(cause));
      const type = cause instanceof ApiError ? cause.type : '';
      if (type === 'resend_limit' || type === 'challenge_expired') {
        setChallenge(null);
        setErrors({ form: messageOf(cause) });
      } else setErrors({ code: messageOf(cause) });
    } finally {
      setBusy(false);
    }
  };

  const startAgain = () => {
    setChallenge(null);
    setCode('');
    setErrors({});
    setInfo('');
  };

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <aside className={styles.brandPanel} aria-label="SniffSpace Admin">
          <div className={styles.brandLockup}><img className={styles.lockupLogo} src={logo} alt="SniffSpace" width={154} height={74} /></div>
          <div className={styles.brandMessage}>
            <span className={styles.eyebrow}>Staff workspace</span>
            <h2>Everything in one place.</h2>
            <p>Manage customers, spaces, bookings and operations with the same clear tools across every screen.</p>
          </div>
          <p className={styles.brandFooter}>SniffSpace · Australia</p>
        </aside>
      <section className={styles.card} aria-labelledby="signin-title">
        <img src={logo} alt="SniffSpace" width={154} height={74} className={styles.logo} />
        <h1 id="signin-title" className={styles.title}>
          {challenge ? 'Check your email' : 'Welcome back'}
        </h1>

        {errors.form ? (
          <p className={styles.formError} role="alert">
            {errors.form}
          </p>
        ) : null}

        {!challenge ? (
          <form onSubmit={submitPassword} noValidate>
            <p className={styles.lead}>Sign in with your admin account.</p>
            {note && !errors.form ? (
              <p className={styles.note} role="status">
                {note}
              </p>
            ) : null}

            <label className={styles.label} htmlFor="signin-email">
              Email
            </label>
            <div className={styles.inputWrap}>
              <Mail size={18} aria-hidden="true" className={styles.inputIcon} />
              <input
                id="signin-email"
                ref={emailRef}
                className={styles.input}
                type="email"
                inputMode="email"
                autoComplete="username"
                maxLength={191}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? 'signin-email-error' : undefined}
              />
            </div>
            {errors.email ? (
              <p id="signin-email-error" className={styles.error}>
                {errors.email}
              </p>
            ) : null}

            <label className={styles.label} htmlFor="signin-password">
              Password
            </label>
            <div className={styles.inputWrap}>
              <LockKeyhole size={18} aria-hidden="true" className={styles.inputIcon} />
              <input
                id="signin-password"
                ref={passwordRef}
                className={`${styles.input} ${styles.withToggle}`}
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'signin-password-error' : undefined}
              />
              <button
                type="button"
                className={styles.toggle}
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            {errors.password ? (
              <p id="signin-password-error" className={styles.error}>
                {errors.password}
              </p>
            ) : null}

            <button type="submit" className={styles.button} disabled={busy} aria-busy={busy || undefined}>
              <ShieldCheck size={18} aria-hidden="true" />
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        ) : (
          <form onSubmit={submitCode} noValidate>
            <p className={styles.lead}>
              We sent a 6-digit code to <strong>{challenge.masked_email}</strong>. It expires in{' '}
              {challenge.expires_in_seconds < 120
                ? `${challenge.expires_in_seconds} seconds`
                : `${Math.round(challenge.expires_in_seconds / 60)} minutes`}
              .
            </p>
            {info ? (
              <p className={styles.note} role="status">
                {info}
              </p>
            ) : null}
            <label className={styles.label} htmlFor="signin-code">
              Sign-in code
            </label>
            <div className={styles.inputWrap}>
              <KeyRound size={18} aria-hidden="true" className={styles.inputIcon} />
              <input
                id="signin-code"
                ref={codeRef}
                className={`${styles.input} ${styles.codeInput}`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                aria-invalid={errors.code ? true : undefined}
                aria-describedby={errors.code ? 'signin-code-error' : undefined}
              />
            </div>
            {errors.code ? (
              <p id="signin-code-error" className={styles.error}>
                {errors.code}
              </p>
            ) : null}
            <button type="submit" className={styles.button} disabled={busy} aria-busy={busy || undefined}>
              <ShieldCheck size={18} aria-hidden="true" />
              {busy ? 'Checking…' : 'Verify and sign in'}
            </button>
            <div className={styles.links}>
              <button type="button" className={styles.linkButton} onClick={startAgain}>
                <ArrowLeft size={14} aria-hidden="true" /> Back
              </button>
              <button type="button" className={styles.linkButton} onClick={resend} disabled={busy || resendIn > 0}>
                {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}

        <p className={styles.fine}>Access is limited to SniffSpace staff. Every action is recorded.</p>
      </section>
      </div>
    </main>
  );
}
