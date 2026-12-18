import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import DogEditPage from '@/modules/dogs/DogEditPage';

const dog = {
  id: 19, dogid: 2019, owner: { id: 31, firstname: 'Sam', lastname: 'P***' }, state: 'active',
  name: 'Pip', breed: 'Labrador', gender: 'female', size: 2, birthdate: '2020-01-01',
  vaccinationdate: '2030-01-01', active: true, suspended: false, photo_url: null,
};
const options = {
  gender: [{ value: 'female', label: 'Female' }], size: [{ value: 2, label: 'Medium' }],
  energy: ['Medium'], training: ['Basic'], behaviour: ['Reactive'], activities: ['Fetch'],
  limits: { name: 15, breed: 22, description: 2000, weight: 200, breed_min: 3, description_min: 6 },
  blocked_words: { name: ['admin'], free_text: ['admin'] },
};

/**
 * Opens the edit form with controlled write and refresh times, using only local fixtures.
 *
 * @param scenario - Which part of the save to delay or refuse.
 * @returns The edit fields, recorded updates and completion control.
 */
async function openEditor(scenario: 'slow-write' | 'slow-refresh' | 'refusal') {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const updates: unknown[] = [];
  let refreshing = false;
  session.set('fixture', { id: 7, name: 'Editor', email: 'ed@example.org', role: { id: 2, name: 'Editor' },
    permissions: ['dogs.view', 'dogs.edit'], avatar: 'E' });
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = new URL(input, 'http://localhost').pathname.replace(/^\/api/, '');
    let data: unknown;
    if (init?.method === 'PUT' && path === '/dogs/19') {
      updates.push(JSON.parse(String(init.body)));
      if (scenario === 'slow-write') await pending;
      if (scenario === 'refusal' && updates.length === 1) {
        return Response.json({ success: '0', type: 'dog_validation', message: 'Check the breed.', data: { field: 'breed' } }, { status: 422 });
      }
      data = { id: 19, changed: true };
    } else if (path === '/dogs/19') {
      if (updates.length && scenario === 'slow-refresh') {
        refreshing = true;
        await pending;
      }
      data = { dog, notice: null, identity_revealed: false };
    } else if (path === '/dogs/options') data = options;
    else if (path === '/identity-access') data = { status: 'closed', revealed: false, expires_in_seconds: 0, reveal_minutes: 30 };
    else if (path === '/auth/me') data = session.user;
    else throw new Error('Unexpected dog edit request');
    return Response.json({ success: '1', message: 'OK', type: 'ok', data });
  }));
  const router = createMemoryRouter([
    { path: '/dogs/:id/edit', element: <DogEditPage /> },
    { path: '/dogs/:id', element: <p>Saved dog record</p> },
  ], { initialEntries: ['/dogs/19/edit'] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  const field = await screen.findByLabelText(/^Breed/);
  fireEvent.change(field, { target: { value: 'Collie' } });
  const save = screen.getByRole('button', { name: 'Save' });
  const form = save.closest('form')!;
  return { field, save, form, updates, refreshing: () => refreshing, release, router };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  session.clear();
  toast._reset();
});

it('a second click during the post-save refresh cannot submit a duplicate dog update or lose edits', async () => {
  const editor = await openEditor('slow-refresh');
  fireEvent.click(editor.save);
  await waitFor(() => expect(editor.refreshing()).toBe(true));
  try {
    await act(async () => { fireEvent.click(editor.save); });
    expect(editor.updates).toEqual([{ name: 'Pip', breed: 'Collie' }]);
    expect(editor.save).toBeDisabled();
    expect(editor.field).toBeDisabled();
  } finally {
    await act(async () => editor.release());
  }
  await screen.findByText('Saved dog record');
  expect(editor.router.state.location.pathname).toBe('/dogs/19');
});

it('two rapid form submits are coalesced before the pending state renders', async () => {
  const editor = await openEditor('slow-write');
  try {
    await act(async () => {
      fireEvent.submit(editor.form);
      fireEvent.submit(editor.form);
    });
    expect(editor.updates).toHaveLength(1);
  } finally {
    await act(async () => editor.release());
  }
  await screen.findByText('Saved dog record');
});

it('a rejected save keeps the draft, explains the error and allows one corrected retry', async () => {
  const editor = await openEditor('refusal');
  fireEvent.click(editor.save);
  await screen.findByText('Check the breed.');
  expect(editor.field).toHaveValue('Collie');
  expect(editor.field).toBeEnabled();
  expect(editor.save).toBeEnabled();
  fireEvent.change(editor.field, { target: { value: 'Poodle' } });
  fireEvent.click(editor.save);
  await screen.findByText('Saved dog record');
  expect(editor.updates).toEqual([{ name: 'Pip', breed: 'Collie' }, { name: 'Pip', breed: 'Poodle' }]);
});
