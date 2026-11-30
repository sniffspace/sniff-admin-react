import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import SignInPage from '@/modules/auth/SignInPage';

const ADMIN = { id: 1, name: 'Admin Owner', email: 'owner@x', role: { id: 1, name: 'Administrator' }, permissions: ['dashboard.view'], avatar: 'AO' };

type Handler = (path: string, body: Record<string, unknown>) => { status: number; body: unknown };
let handler: Handler;
const requests: { path: string; body: Record<string, unknown> }[] = [];

function envelope(data: unknown, type = 'ok', message = 'Done') {
  return { success: '1', message, type, data };
}
function failure(status: number, type: string, message: string, data?: unknown) {
  return { status, body: { success: '0', type, message, ...(data ? { data } : {}) } };
}

beforeEach(() => {
  session.clear();
  requests.length = 0;
  /* These tests are about the admin's own sign-in form, which shows only while VITE_ADMIN_AUTH_URL is empty; with
     it set the admin goes to the SniffSpace sign-in page instead (sign-in-auth-app.test.tsx). Pinned here so a
     machine's own .env cannot decide which form is tested. */
  vi.stubEnv('VITE_ADMIN_AUTH_URL', '');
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
});

function renderSignIn() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/sign-in']}>
          <Routes>
            <Route path="/sign-in" element={<SignInPage />} />
            <Route path="/" element={<p>Dashboard home</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('SignIn', () => {
  it('checks the form before calling the API, with the message under the right field', async () => {
    handler = () => ({ status: 200, body: envelope(null) });
    renderSignIn();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Please enter your email address.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Email'), 'not-an-email');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Email'));
    await userEvent.type(screen.getByLabelText('Email'), 'owner@x.com');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Please enter your password.')).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it('an admin without the email code goes straight to the dashboard', async () => {
    handler = () => ({ status: 200, body: envelope({ status: 'signed_in', token: 'tok-1', user: ADMIN }) });
    renderSignIn();
    await userEvent.type(screen.getByLabelText('Email'), '  Owner@X.com ');
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('Dashboard home');
    expect(session.token).toBe('tok-1');
    expect(requests[0]).toMatchObject({ path: '/auth/sign-in', body: { email: 'owner@x.com', password: 'pw' } });
  });

  it('wrong password: the server message is shown and the password is cleared', async () => {
    handler = () => failure(401, 'invalid_credentials', 'The email or password is not correct.');
    renderSignIn();
    await userEvent.type(screen.getByLabelText('Email'), 'owner@x.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The email or password is not correct.');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(session.isSignedIn).toBe(false);
  });

  it('a customer account is told plainly it cannot use the admin', async () => {
    handler = () => failure(403, 'not_admin', 'This account cannot sign in to the admin panel.');
    renderSignIn();
    await userEvent.type(screen.getByLabelText('Email'), 'guest@x.com');
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This account cannot sign in to the admin panel.');
  });

  it('email code: the code step appears, a wrong code shows tries left, the right code signs in', async () => {
    handler = (path, body) => {
      if (path === '/auth/sign-in') {
        return {
          status: 200,
          body: envelope({ status: 'code_required', challenge_id: 'ch-1', masked_email: 'ow***@x.com', expires_in_seconds: 90, resend_after_seconds: 30 }),
        };
      }
      if (body.code === '111111') return failure(400, 'code_wrong', 'That code is not correct. 4 tries left.', { tries_left: 4 });
      return { status: 200, body: envelope({ status: 'signed_in', token: 'tok-2', user: ADMIN }) };
    };
    renderSignIn();
    await userEvent.type(screen.getByLabelText('Email'), 'owner@x.com');
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(/ow\*\*\*@x\.com/)).toBeInTheDocument();
    expect(screen.getByText(/expires in 90 seconds/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Resend code in 30s/ })).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Sign-in code'), '11a1111');
    expect(screen.getByLabelText('Sign-in code')).toHaveValue('111111');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    expect(await screen.findByText('That code is not correct. 4 tries left.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Sign-in code'), '222222');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    await screen.findByText('Dashboard home');
    expect(session.token).toBe('tok-2');
    expect(requests.at(-1)).toMatchObject({ path: '/auth/verify-code', body: { challenge_id: 'ch-1', code: '222222' } });
  });

  it('a short code is refused locally; an expired challenge sends the person back to the first step', async () => {
    handler = (path) =>
      path === '/auth/sign-in'
        ? { status: 200, body: envelope({ status: 'code_required', challenge_id: 'ch-1', masked_email: 'o@x.com', expires_in_seconds: 90, resend_after_seconds: 30 }) }
        : failure(401, 'challenge_expired', 'Your sign-in has expired. Please start again.');
    renderSignIn();
    await userEvent.type(screen.getByLabelText('Email'), 'owner@x.com');
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByLabelText('Sign-in code');
    await userEvent.type(screen.getByLabelText('Sign-in code'), '123');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    expect(screen.getByText('Please enter the 6-digit code from your email.')).toBeInTheDocument();
    const before = requests.length;
    expect(before).toBe(1);

    await userEvent.type(screen.getByLabelText('Sign-in code'), '456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    await waitFor(() => expect(screen.getByLabelText('Email')).toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent('Your sign-in has expired. Please start again.');
  });
});
