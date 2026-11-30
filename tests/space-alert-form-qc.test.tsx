import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import SpaceAlertFormPage from '@/modules/space-alerts/SpaceAlertFormPage';

vi.mock('@/modules/spaces/GoogleAddressField', () => ({
  GoogleAddressField: ({ onSelect }: { onSelect: (value: unknown) => void }) => <button type="button" onClick={() => onSelect({ address: '10 High Street, Perth WA 6000, Australia', suburb: 'Perth', state: 'WA', postcode: '6000', latitude: -31.95, longitude: 115.86 })}>Choose Google address</button>,
}));

const calls: { method: string; path: string; body: Record<string, unknown> | null }[] = [];
beforeEach(() => {
  calls.length = 0;
  session.set('tok', { id: 1, name: 'Admin', email: 'admin@example.test', role: { id: 1, name: 'Administrator' }, permissions: ['alerts.edit'], avatar: 'A' });
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace(/^\/api/, '') + url.search;
    const method = (init?.method || 'GET').toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null;
    calls.push({ method, path, body });
    let data: unknown = {};
    if (path === '/auth/me') data = session.user;
    if (path.startsWith('/space-alerts/options/customers')) data = { rows: [{ id: 42, label: 'Customer #42', detail: 'Masked details' }], total: 1, page: 1, perPage: 20 };
    if (method === 'POST' && path === '/space-alerts') data = { id: 77 };
    return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); session.clear(); });

it('space alert form uses address selection and saves the full location with a customer', async () => {
  const router = createMemoryRouter([
    { path: '/marketing/space-alerts/new', element: <SpaceAlertFormPage /> },
    { path: '/marketing/space-alerts/:id', element: <p>Saved alert</p> },
  ], { initialEntries: ['/marketing/space-alerts/new'] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  const user = userEvent.setup();
  expect(await screen.findByRole('heading', { name: 'Add space alert' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Enter address manually' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save alert' })).toBeInTheDocument();
  await user.type(screen.getByRole('textbox', { name: /Alert name/ }), 'Perth garden');
  await user.click(screen.getByRole('button', { name: 'Choose Google address' }));
  expect(screen.getByRole('textbox', { name: 'Postcode' })).toHaveValue('6000');
  await user.click(screen.getByRole('button', { name: 'Save alert' }));
  expect(await screen.findByText('Please select a customer.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Select customer' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'GET' && call.path.startsWith('/space-alerts/options/customers?') && call.path.includes('page=1'))).toBe(true));
  const picker = await screen.findByRole('checkbox', { name: /Customer #42/ });
  await user.click(picker);
  await user.click(screen.getByRole('button', { name: 'Save alert' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.path === '/space-alerts')).toBe(true));
  const saved = calls.find((call) => call.method === 'POST' && call.path === '/space-alerts')?.body;
  expect(saved).toMatchObject({ user_id: 42, alert_name: 'Perth garden', alert_address: '10 High Street, Perth WA 6000, Australia', suburb: 'Perth', state: 'WA', postcode: '6000', latitude: -31.95, longitude: 115.86 });
  expect(await screen.findByText('Saved alert')).toBeInTheDocument();
});
