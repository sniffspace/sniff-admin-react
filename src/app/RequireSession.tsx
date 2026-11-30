import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/context/useAuth';

import { AuthAppRedirect } from '@/modules/auth/AuthAppRedirect';
import { authAppSignInUrl } from '@/modules/auth/api';

/** Everything behind the shell needs a session; without one, sign-in, remembering where we were. */
export default function RequireSession() {
  const { isSignedIn } = useAuth();
  const location = useLocation();

  if (!isSignedIn) {
    const from = location.pathname + location.search + location.hash;
    const url = authAppSignInUrl();
    return url ? <AuthAppRedirect url={url} from={from} /> : <Navigate to="/sign-in" replace state={{ from }} />;
  }
  return <Outlet />;
}
