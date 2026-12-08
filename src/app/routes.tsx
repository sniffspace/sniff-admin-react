import { lazy } from 'react';
import { createBrowserRouter } from 'react-router';
import type { RouteObject } from 'react-router';
import AppLayout from './AppLayout';
import RequireSession from './RequireSession';
import RequirePermission from './RequirePermission';
import RouteError, { NotFound } from './RouteError';
import { MODULE_ROUTES } from '@/modules';

import { SharedSignIn } from '@/modules/auth/AuthAppRedirect';
import { authAppSignInUrl } from '@/modules/auth/api';

const sharedSignInUrl = authAppSignInUrl();
const SignInPage = lazy(() => import('@/modules/auth/SignInPage'));
const AuthCallback = lazy(() => import('@/modules/auth/AuthCallback'));

/**
 * Three layers: the public sign-in, the session gate, then the permission gate
 * around every module screen. Modules contribute their own routes through
 * MODULE_ROUTES, so adding one never touches this file.
 */
export const routes: RouteObject[] = [
  { path: '/sign-in', element: sharedSignInUrl ? <SharedSignIn url={sharedSignInUrl} /> : <SignInPage />, errorElement: <RouteError /> },
  /* Back from the SniffSpace sign-in page (chkkey + token), when VITE_ADMIN_AUTH_URL is set. */
  { path: '/auth/callback', element: <AuthCallback />, errorElement: <RouteError /> },
  {
    element: <RequireSession />,
    errorElement: <RouteError />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            element: <RequirePermission />,
            children: [...MODULE_ROUTES, { path: '*', element: <NotFound /> }],
          },
        ],
      },
    ],
  },
];

// export const router = createBrowserRouter(routes);
export const router = createBrowserRouter(routes, {
  basename: import.meta.env.BASE_URL,
});
