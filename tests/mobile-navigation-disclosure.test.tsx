import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import AppLayout from '@/app/AppLayout';
import { ThemeProvider } from '@/app/providers/ThemeProvider';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  session.clear();
  localStorage.removeItem('sniff-admin-sidebar-collapsed');
});

it('opens the full phone menu from a collapsed desktop rail and restores focus on Escape', async () => {
  localStorage.setItem('sniff-admin-sidebar-collapsed', 'true');
  const user = { id: 9, name: 'Admin', email: 'admin@example.test', role: { id: 1, name: 'Administrator' }, permissions: ['bookings.view'] as const, avatar: 'A' };
  session.set('fixture', { ...user, permissions: [...user.permissions] });
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ success: '1', type: 'ok', message: 'OK', data: user })));
  const router = createMemoryRouter([{ path: '/', element: <AppLayout /> }]);
  render(<QueryClientProvider client={new QueryClient()}><AuthProvider><ThemeProvider><RouterProvider router={router} /></ThemeProvider></AuthProvider></QueryClientProvider>);

  const toggle = screen.getByRole('button', { name: 'Open menu' });
  await userEvent.click(toggle);
  const menu = screen.getByRole('complementary', { name: 'Main navigation' });
  expect(toggle).toHaveAttribute('aria-controls', menu.id);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(within(menu).getByText('Booking calendar')).not.toHaveClass('visually-hidden');
  expect(within(menu).getByRole('button', { name: 'Close menu' })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(toggle).toHaveFocus();
  expect(within(menu).getByText('Booking calendar')).toHaveClass('visually-hidden');
});
