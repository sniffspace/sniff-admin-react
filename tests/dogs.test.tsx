// BUG-2827 - the dogs screens had no tests. List: the rows, the owner cell in the
// spaces-list shape (name, then email or why not), every status badge, filters and
// search reaching the server. Record: facts, deactivate and delete with their
// confirmations and exact requests. Edit: a wrong name refused before any request,
// only the changed fields sent, back to the record. New: required fields, the
// request, the record opened after.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import DogsPage from '@/modules/dogs/DogsPage';
import DogDetailPage from '@/modules/dogs/DogDetailPage';
import DogEditPage from '@/modules/dogs/DogEditPage';
import DogNewPage from '@/modules/dogs/DogNewPage';
import type { Permission } from '@/types';

const OPTIONS = {
  gender: [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }],
  status: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'draft', label: 'Draft' }, { value: 'published', label: 'Published' }],
  suspension: [{ value: '1', label: 'Suspended' }, { value: '0', label: 'Not suspended' }, { value: 'invalid', label: 'Needs review' }],
  vaccination: [{ value: 'current', label: 'Current' }, { value: 'expired', label: 'Expired' }, { value: 'missing', label: 'Missing date' }],
  size: [{ value: 1, label: 'Small' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Intermediate' }, { value: 4, label: 'Large' }, { value: 5, label: 'X-large' }],
  energy: ['Low', 'Medium', 'High'], training: ['Basic', 'Intermediate', 'Advanced'],
  behaviour: ['No dogs', 'No other animals', 'Reactive', 'No people', 'Anxious'], activities: ['Chase', 'Fetch', 'Agility', 'Frisbee', 'Sniffari', 'Swimming'],
  limits: { name: 15, breed: 22, description: 2000, weight: 200 },
};
const OWNER = { id: 42, firstname: 'Jo', lastname: 'S***', email: 'j***@example.com', mobile: '04***123', identity: 'masked' };
const DOG = (o: Record<string, unknown> = {}) => ({
  id: 9, dogid: 2009, owner: OWNER, name: 'Rex', breed: 'Labrador', gender: 'male', size: 2, size_label: 'Medium', description: 'Loves the park', birthdate: '2020-01-01', weight: 20,
  vaccinationdate: '2030-01-01', desexed: true, socialisation: 1, energylevel: 'High', training_level: 'Basic', behaviourtraits: ['Reactive'], favouriteactivities: ['Fetch'],
  photo_url: null, draft: false, dogwaiver: true, dogwaivertime: '2026-01-01 10:00:00', created: '2026-01-01 10:00:00', updated: null,
  active: true, suspended: false, suspension_unknown: false, vaccination_expired: false, avg_rating: 0, total_review: 0, ...o,
});
const ROWS = [
  DOG(),
  DOG({ id: 10, name: 'Bella', owner: { id: 7, firstname: '', lastname: '', email: '', mobile: '', identity: 'masked', missing: true } }),
  DOG({ id: 11, name: 'Max', suspended: true }),
  DOG({ id: 12, name: 'Zoe', active: false }),
  DOG({ id: 13, name: 'Pip', draft: true }),
  DOG({ id: 14, name: 'Ivy', vaccination_expired: true, vaccinationdate: '2020-01-01' }),
];
const LIST = (rows = ROWS) => ({ rows, total: rows.length, page: 1, per_page: 25, total_pages: 1, identity_revealed: false, notice: null });

type Answer = { status?: number; body: unknown };
type Handler = (method: string, path: string, body: unknown) => Answer | undefined;
let calls: { method: string; path: string; body: unknown }[];
let handler: Handler;
const ok = (data: unknown): Answer => ({ body: { success: '1', message: 'ok', type: 'ok', data } });

beforeEach(() => {
  calls = [];
  handler = () => undefined;
  toast._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '') + url.search;
      const method = (init?.method || 'GET').toUpperCase();
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, path, body });
      let answer = handler(method, path, body);
      if (!answer) {
        if (path === '/auth/me') answer = ok(session.user);
        else if (path === '/identity-access') answer = ok({ status: 'closed', revealed: false, expires_in_seconds: 0, reveal_minutes: 30 });
        else if (path === '/dogs/options') answer = ok(OPTIONS);
        else if (path.startsWith('/dogs?')) answer = ok(LIST());
        else if (path === '/dogs/9' && method === 'GET') answer = ok({ dog: DOG(), identity_revealed: false, notice: null });
        else if (path === '/dogs/9' && method === 'PUT') answer = ok({ id: 9, changed: true });
        else if (path === '/dogs/9/status') answer = ok({ id: 9, active: false, changed: true });
        else if (path === '/dogs/9/delete') answer = ok({ id: 9, photos_removed: 0, photos_note: null });
        else if (path === '/dogs' && method === 'POST') answer = { status: 201, body: { success: '1', message: 'ok', type: 'dog_created', data: { id: 777, dogid: 200777 } } };
        else answer = ok({});
      }
      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

function mount(path: string, permissions: Permission[] = ['dogs.view', 'dogs.edit', 'dogs.delete', 'dogs.export', 'customers.view']) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter(
    [
      { path: '/dogs', element: <DogsPage /> },
      { path: '/dogs/new', element: <DogNewPage /> },
      { path: '/dogs/:id', element: <DogDetailPage /> },
      { path: '/dogs/:id/edit', element: <DogEditPage /> },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}

describe('Dogs list', () => {
  it('rows: the dog links to its page; the owner cell is name then email (masked copies while hidden); a gone owner says so; every status badge', async () => {
    mount('/dogs');
    expect(await screen.findByRole('link', { name: 'Rex' })).toHaveAttribute('href', '/dogs/9');
    const owner = screen.getAllByRole('link', { name: /Jo S\*\*\*/ })[0]!;
    expect(owner).toHaveAttribute('href', '/customers/42');
    expect(within(owner).getByText('j***@example.com · #42')).toBeInTheDocument();
    expect(screen.getByText('Owner #7 no longer exists')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Customer 7/ })).toBeNull();
    for (const label of ['Active', 'Suspended', 'Inactive', 'Draft', 'Vaccination expired']) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Labrador').length).toBe(6);
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show real details' })).toBeNull(); // a list stays masked (26 Nov 2026)
  });

  it('filters and search reach the server unchanged; the breed filter asks for any part', async () => {
    mount('/dogs?gender=female&breed=lab&status=active&suspended=1&vaccination=expired&owner_id=42');
    await screen.findByRole('link', { name: 'Rex' });
    const first = calls.find((c) => c.path.startsWith('/dogs?'))!.path;
    for (const part of ['gender=female', 'breed=lab', 'status=active', 'suspended=1', 'vaccination=expired', 'owner_id=42']) expect(first).toContain(part);
    /* the panel opens by itself when filters are active; otherwise open it */
    if (!screen.queryByPlaceholderText('Any part of the breed')) await userEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    expect(await screen.findByPlaceholderText('Any part of the breed')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search dogs, owners and bookings' }), 'Rex');
    await waitFor(() => expect(calls.some((c) => c.path.includes('search=Rex'))).toBe(true), { timeout: 4000 });
  });

  it('without dogs.export there is no export button; the real owner name shows after the code', async () => {
    handler = (_m, path) => {
      if (path === '/identity-access') return ok({ status: 'open', revealed: true, expires_in_seconds: 1800, reveal_minutes: 30 });
      if (path.startsWith('/dogs?')) return ok({ ...LIST([DOG({ owner: { ...OWNER, lastname: 'Smith', email: 'jo@example.com', identity: 'ok' } })]), identity_revealed: true });
      return undefined;
    };
    mount('/dogs', ['dogs.view']);
    expect(await screen.findByRole('link', { name: /Jo Smith/ })).toBeInTheDocument();
    expect(screen.getByText('jo@example.com · #42')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export CSV/ })).toBeNull();
  });
});

describe('Dog record', () => {
  it('shows the facts and the owner, deactivates after a confirmation with the exact request', async () => {
    mount('/dogs/9');
    expect(await screen.findByRole('heading', { name: 'Rex' })).toBeInTheDocument();
    expect(screen.getByText('2009')).toBeInTheDocument();
    expect(screen.getByText('Medium')).toBeInTheDocument();
    expect(screen.getByText('20 kg')).toBeInTheDocument();
    expect(screen.getByText('Loves the park')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Jo S\*\*\* · #42/ })).toHaveAttribute('href', '/customers/42');
    expect(screen.getByText('j***@example.com')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH' && c.path === '/dogs/9/status')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ active: false });
  });

  it('delete needs the word DELETE, sends the exact request and returns to the list', async () => {
    const router = mount('/dogs/9');
    await screen.findByRole('heading', { name: 'Rex' });
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Delete dog' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox'), 'DELETE');
    await userEvent.click(confirm);
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/dogs/9/delete')).toBe(true));
    expect(calls.find((c) => c.path === '/dogs/9/delete')!.body).toEqual({ confirm: 'DELETE' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/dogs'));
  });

  it('a refused deactivation (upcoming booking) is shown in the server\'s words and nothing else changes', async () => {
    handler = (m, path) => (m === 'PATCH' && path === '/dogs/9/status' ? { status: 409, body: { success: '0', message: 'This dog is part of an upcoming booking and cannot be deactivated.', type: 'dog_has_booking', data: null } } : undefined);
    mount('/dogs/9');
    await screen.findByRole('heading', { name: 'Rex' });
    await userEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Deactivate' }));
    expect((await screen.findAllByText(/upcoming booking and cannot be deactivated/)).length).toBeGreaterThan(0);
  });
});

describe('Dog edit', () => {
  it('a wrong new name is refused before any request; only changed fields are sent; back to the record after', async () => {
    const router = mount('/dogs/9/edit');
    const name = await screen.findByLabelText(/Dog name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'R-e-x-y'); // three punctuation marks: over the app's limit of two
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Dog name must be 1 to 15 characters/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await userEvent.clear(name);
    await userEvent.type(name, 'Rex');
    const breed = screen.getByLabelText(/^Breed/);
    await userEvent.clear(breed);
    await userEvent.type(breed, 'Poodle');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.path === '/dogs/9')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ breed: 'Poodle', name: 'Rex' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/dogs/9'));
  });

  it('the server\'s own refusal (restricted word) lands on the form', async () => {
    handler = (m, path) => (m === 'PUT' && path === '/dogs/9' ? { status: 422, body: { success: '0', message: '"sniffspace" is not allowed here. Please use different wording.', type: 'dog_validation', data: null } } : undefined);
    mount('/dogs/9/edit');
    const breed = await screen.findByLabelText(/^Breed/);
    await userEvent.clear(breed);
    await userEvent.type(breed, 'Sniffspace');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText(/is not allowed here/)).length).toBeGreaterThan(0);
  });
});

describe('New dog draft', () => {
  it('asks for the required fields, sends the exact request, and opens the new record', async () => {
    const router = mount('/dogs/new');
    await screen.findByRole('heading', { name: 'New dog draft' });
    expect(screen.getByText(/starts switched off/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create dog draft' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Select an owner and enter the dog name, birthdate, gender, vaccination due date and size/);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await userEvent.type(screen.getByRole('combobox', { name: 'Owner' }), '42');
    await userEvent.click(await screen.findByRole('option', { name: /Use ID 42/ }));
    await userEvent.type(screen.getByLabelText(/Dog name/), 'Rex');
    await userEvent.type(screen.getByLabelText(/Date of birth/), '2020-01-01');
    await userEvent.selectOptions(screen.getByLabelText(/Gender/), 'male');
    await userEvent.type(screen.getByLabelText(/Vaccination due date/), '2030-01-01');
    await userEvent.selectOptions(screen.getByLabelText(/^Size/), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Create dog draft' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/dogs')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ owner_id: 42, name: 'Rex', birthdate: '2020-01-01', gender: 'male', vaccinationdate: '2030-01-01', size: 2, weight: null });
    await waitFor(() => expect(router.state.location.pathname).toBe('/dogs/777'));
  });
});
