import { StrictMode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import AuthCallback from '@/modules/auth/AuthCallback';
import { SharedSignIn } from '@/modules/auth/AuthAppRedirect';
import RequireSession from '@/app/RequireSession';
import { browser } from '@/lib/browser';
import { returnTo, safeReturnPath } from '@/modules/auth/api';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ isSignedIn: false }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

it('leaves a protected deep link directly before rendering staff content and keeps its filter and anchor', () => {
  vi.stubEnv('VITE_ADMIN_AUTH_URL', 'https://auth.example.test/admin');
  const leave = vi.spyOn(browser, 'leaveTo').mockImplementation(() => {});
  const path = '/bookings/99?view=guest#ledger';
  const router = createMemoryRouter([
    { element: <RequireSession />, children: [{ path: '/bookings/:id', element: <p>Staff content</p> }] },
    { path: '/sign-in', element: <Outlet /> },
  ], { initialEntries: [path] });
  const { container } = render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  expect(leave).toHaveBeenCalledExactlyOnceWith('https://auth.example.test/admin?app=new-admin');
  expect(router.state.location.pathname).toBe('/bookings/99');
  expect(container).toBeEmptyDOMElement();
  expect(screen.queryByText('Staff content')).toBeNull();
  expect(returnTo.take()).toBe(path);
});

it('rejects external destinations supplied as a return path', () => {
  for (const candidate of ['//outside.test', '/\\\\outside.test', 'https://outside.test/', '/sign-in?reason=expired', '/auth/callback', null]) {
    expect(safeReturnPath(candidate)).toBe('/');
  }
});

it('returns to the same visit after retrying an incomplete sign-in callback', async () => {
  const from = '/bookings/99?view=guest#ledger';
  returnTo.save(from);
  const leave = vi.spyOn(browser, 'leaveTo').mockImplementation(() => {});
  const router = createMemoryRouter([
    { path: '/auth/callback', element: <AuthCallback /> },
    { path: '/sign-in', element: <SharedSignIn url="https://auth.example.test/admin" /> },
  ], { initialEntries: ['/auth/callback'] });
  render(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByRole('link', { name: 'Sign in again' }));
  expect(leave).toHaveBeenCalledOnce();
  expect(returnTo.take()).toBe(from);
});
