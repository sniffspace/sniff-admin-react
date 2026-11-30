import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { session } from '@/lib/session';
import { messageOf } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import { PawLoader } from '@/components/common/PawLoader';
import { authApi, returnTo } from './api';
import logo from '@/assets/sniffspace-logo.webp';
import styles from './SignInPage.module.css';

const INCOMPLETE = 'This sign-in link is not complete. Please sign in again.';

/**
 * Back from the SniffSpace sign-in page (myAdmin's way, owner 2026-11-26). The page sends the
 * admin here with chkkey + token: they leave the address bar at once, are sent to the admin API
 * a single time (a link works once, so a repeated effect must not send it again), and the admin
 * then lands on the page they wanted.
 */
export default function AuthCallback() {
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState<'working' | 'done' | { failed: string }>('working');
  const target = useRef('/');
  const sent = useRef(false);

  useEffect(() => {
    document.title = 'Signing in · SniffSpace Admin';
    if (sent.current) return;
    sent.current = true;
    target.current = returnTo.take();
    const params = new URLSearchParams(location.search);
    const chkkey = params.get('chkkey') ?? '';
    const token = params.get('token') ?? '';
    navigate(location.pathname, { replace: true });
    if (!chkkey || !token) {
      setState({ failed: INCOMPLETE });
      return;
    }
    authApi.authApp(chkkey, token).then(
      (done) => {
        session.set(done.token, done.user);
        toast.success('Signed in');
        setState('done');
      },
      (cause: unknown) => setState({ failed: messageOf(cause, 'Sign-in could not be completed. Please try again.') }),
    );
  }, [location.pathname, location.search, navigate]);

  if (state === 'done') return <Navigate to={target.current} replace />;

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="callback-title">
        <img src={logo} alt="SniffSpace" width={154} height={74} className={styles.logo} />
        <h1 id="callback-title" className={styles.title}>
          {state === 'working' ? 'Signing you in' : 'Sign-in not completed'}
        </h1>
        {state === 'working' ? (
          <PawLoader layout="section" label="Signing you in…" />
        ) : (
          <>
            <p className={styles.formError} role="alert">
              {state.failed}
            </p>
            <div className={styles.links}>
              <Link to="/sign-in" state={{ from: target.current }}>Sign in again</Link>
            </div>
          </>
        )}
        <p className={styles.fine}>Access is limited to SniffSpace staff. Every action is recorded.</p>
      </section>
    </main>
  );
}
