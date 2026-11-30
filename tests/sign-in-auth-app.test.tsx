import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { browser } from '@/lib/browser';
import SignInPage from '@/modules/auth/SignInPage';
import { returnTo } from '@/modules/auth/api';

/* With VITE_ADMIN_AUTH_URL the admin signs in on the SniffSpace sign-in page, like myAdmin (26 Nov 2026). */

const AUTH = 'http://auth.test/sniff-new-authentication/admin';
type Handler = (path: string, body: Record<string, unknown>) => { status: number; body: unknown };
let handler: Handler;
const requests: { path: string; body: Record<string, unknown> }[] = [];
let leave: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  session.clear();
  sessionStorage.clear();
  requests.length = 0;
  leave = vi.spyOn(browser, 'leaveTo').mockImplementation(() => {});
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
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function renderSignIn(url = '/sign-in') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/sign-in" element={<SignInPage />} />
            <Route path="/" element={<p>Dashboard home</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('SignIn through the SniffSpace sign-in page', () => {
  it('sends the admin there with app=new-admin, keeps the page they wanted, and shows no form', async () => {
    vi.stubEnv('VITE_ADMIN_AUTH_URL', AUTH);
    handler = () => ({ status: 200, body: {} });
    renderSignIn('/sign-in?next=%2Fbookings');
    await waitFor(() => expect(leave).toHaveBeenCalledWith(`${AUTH}?app=new-admin`));
    expect(leave).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Continue to the sign-in page' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Welcome back' })).toBeNull();
    expect(returnTo.take()).toBe('/bookings');
    expect(requests).toHaveLength(0);
  });

  it('an address that is not a plain http(s) one is ignored: the form stays', () => {
    vi.stubEnv('VITE_ADMIN_AUTH_URL', 'javascript:alert(1)');
    handler = () => ({ status: 200, body: {} });
    renderSignIn();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(leave).not.toHaveBeenCalled();
  });

  it('without the setting, a sign-in the API answers with "sign in elsewhere" goes to the page it names', async () => {
    vi.stubEnv('VITE_ADMIN_AUTH_URL', '');
    handler = () => ({
      status: 403,
      body: { success: '0', type: 'sign_in_elsewhere', message: 'Please sign in through the SniffSpace sign-in page.', data: { sign_in_url: `${AUTH}?app=new-admin` } },
    });
    renderSignIn();
    await userEvent.type(screen.getByLabelText('Email'), 'owner@x.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Correct-Horse-9');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(leave).toHaveBeenCalledWith(`${AUTH}?app=new-admin`));
    expect(returnTo.take()).toBe('/');
  });
});
