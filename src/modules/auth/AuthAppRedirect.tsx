import { useLayoutEffect, useRef } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '@/context/useAuth';
import { browser } from '@/lib/browser';
import { returnTo, safeReturnPath } from './api';

/** Saves the requested admin URL and leaves for shared sign-in before the browser paints. */
export function AuthAppRedirect({ url, from }: { url: string; from: string }) {
  const started = useRef(false);
  useLayoutEffect(() => {
    if (started.current) return;
    started.current = true;
    returnTo.save(from);
    browser.leaveTo(url);
  }, [url, from]);
  return null;
}

/** Handles a direct sign-in link without loading the local sign-in form. */
export function SharedSignIn({ url }: { url: string }) {
  const { isSignedIn } = useAuth();
  const { state, search } = useLocation();
  const from = safeReturnPath(state?.from ?? new URLSearchParams(search).get('next'));
  return isSignedIn ? <Navigate to={from} replace /> : <AuthAppRedirect url={url} from={from} />;
}
