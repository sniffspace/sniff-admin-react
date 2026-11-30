import { http } from '@/lib/http';
import type { SessionUser } from '@/types';

/**
 * Admin sign-in, the existing concept:
 *   1. signIn(email, password) - checked by the SniffSpace sign-in service. An
 *      admin without the email code is signed in straight away; one with it
 *      gets a challenge and the code is emailed.
 *   2. verifyCode(challenge, code) - only for admins with the email code on.
 */
export interface SignedIn {
  status: 'signed_in';
  token: string;
  user: SessionUser;
}

export interface CodeRequired {
  status: 'code_required';
  challenge_id: string;
  /** "tw***@s*********.example" */
  masked_email: string;
  expires_in_seconds: number;
  resend_after_seconds: number;
}

export type SignInStep = SignedIn | CodeRequired;

function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

/**
 * The SniffSpace sign-in page (myAdmin's way, owner 2026-11-26): VITE_ADMIN_AUTH_URL with
 * ?app=new-admin, so the page sends the admin back here (/auth/callback). '' when the setting
 * is missing or is not a plain http(s) address - the admin's own form is used then.
 */
export function authAppSignInUrl(): string {
  const base = String(import.meta.env.VITE_ADMIN_AUTH_URL ?? '').trim();
  if (!/^https?:\/\/[^\s'"<>\\`]+$/i.test(base)) return '';
  return `${base}${base.includes('?') ? '&' : '?'}app=new-admin`;
}

/** The page the admin wanted, kept across the trip to the sign-in page (this browser tab only). */
const RETURN_KEY = 'sniff-admin-return-to';
export function safeReturnPath(path: unknown): string {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return '/';
  const pathname = path.split(/[?#]/, 1)[0] ?? '';
  if (/[\\\s]/.test(pathname) || /^\/(?:sign-in|auth\/callback)\/?$/i.test(pathname)) return '/';
  return path;
}
export const returnTo = {
  save(path: string): void {
    try {
      sessionStorage.setItem(RETURN_KEY, safeReturnPath(path));
    } catch {
      /* Storage blocked: the admin lands on the dashboard instead. */
    }
  },
  take(): string {
    let path = '/';
    try {
      path = sessionStorage.getItem(RETURN_KEY) ?? '/';
      sessionStorage.removeItem(RETURN_KEY);
    } catch {
      /* Storage blocked: the dashboard. */
    }
    return safeReturnPath(path);
  },
};

export const authApi = {
  signIn: (email: string, password: string) =>
    http.post<SignInStep>('/auth/sign-in', { email, password, timezone: browserZone().slice(0, 30) }),
  /** Back from the sign-in page: its link, used once. The screen shows its own message, so no fallback toast. */
  authApp: (chkkey: string, token: string) =>
    http.post<SignedIn>('/auth/auth-app', { chkkey, token, timezone: browserZone().slice(0, 30) }, { quiet: true }),
  verifyCode: (challenge_id: string, code: string) => http.post<SignedIn>('/auth/verify-code', { challenge_id, code }),
  resendCode: (challenge_id: string) => http.post<CodeRequired>('/auth/resend-code', { challenge_id }),
  me: () => http.get<SessionUser>('/auth/me'),
  signOut: () => http.post<null>('/auth/sign-out'),
};
