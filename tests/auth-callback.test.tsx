import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import AuthCallback from '@/modules/auth/AuthCallback';
import { returnTo } from '@/modules/auth/api';

/* Back from the SniffSpace sign-in page with chkkey + token (myAdmin's way, 26 Nov 2026). */

const ADMIN = { id: 1, name: 'Admin Owner', email: 'owner@x', role: { id: 1, name: 'Administrator' }, permissions: ['dashboard.view'], avatar: 'AO' };
const TOKEN = 'ab'.repeat(32);

type Handler = (path: string, body: Record<string, unknown>) => { status: number; body: unknown };
let handler: Handler;
const requests: { path: string; body: Record<string, unknown> }[] = [];
const envelope = (data: unknown, type = 'ok', message = 'Done') => ({ success: '1', message, type, data });
const failure = (status: number, type: string, message: string) => ({ status, body: { success: '0', type, message } });
const signedIn = () => ({ status: 200, body: envelope({ status: 'signed_in', token: 'tok-1', user: ADMIN }, 'signed_in', 'Signed in successfully.') });

beforeEach(() => {
  session.clear();
  sessionStorage.clear();
  requests.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace(/^\/api/, '');
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      requests.push({ path, body });
      const out = handler(path, body);
      return new Response(JSON.stringify(out.body), { status: out.status, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={[url]}>
            <Routes>
              <Route
                path="/auth/callback"
                element={
                  <>
                    <AuthCallback />
                    <Where />
                  </>
                }
              />
              <Route path="/" element={<p>Dashboard home</p>} />
              <Route path="/bookings" element={<p>Bookings list</p>} />
              <Route path="/sign-in" element={<p>Sign-in page</p>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

describe('AuthCallback', () => {
  it('sends chkkey and token once (even in StrictMode), signs in and goes where the admin was going', async () => {
    returnTo.save('/bookings');
    handler = signedIn;
    renderAt(`/auth/callback?chkkey=QUJD%2BZA%3D%3D&token=${TOKEN}`);
    expect(await screen.findByText('Bookings list')).toBeInTheDocument();
    expect(requests).toHaveLength(1);
    expect(requests[0]?.path).toBe('/auth/auth-app');
    expect(requests[0]?.body).toMatchObject({ chkkey: 'QUJD+ZA==', token: TOKEN });
    expect(session.token).toBe('tok-1');
  });

  it('without a saved page the admin lands on the dashboard', async () => {
    handler = signedIn;
    renderAt(`/auth/callback?chkkey=abc&token=${TOKEN}`);
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument();
  });

  it("a refused link shows the API's own words and a way back to sign in; the link has left the address", async () => {
    handler = () => failure(401, 'link_used', 'This sign-in link has already been used. Please sign in again.');
    renderAt(`/auth/callback?chkkey=abc&token=${TOKEN}`);
    expect(await screen.findByText('This sign-in link has already been used. Please sign in again.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/sign-in');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/auth\/callback$/);
    expect(session.isSignedIn).toBe(false);
  });

  it('a link without chkkey or token is never sent', async () => {
    handler = signedIn;
    renderAt(`/auth/callback?token=${TOKEN}`);
    expect(await screen.findByText('This sign-in link is not complete. Please sign in again.')).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it('a saved page that is not one of this admin\'s own pages is ignored', async () => {
    returnTo.save('//elsewhere.example/x');
    handler = signedIn;
    renderAt(`/auth/callback?chkkey=abc&token=${TOKEN}`);
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument();
  });
});
