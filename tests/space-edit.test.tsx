import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import SpaceEditPage from '@/modules/spaces/SpaceEditPage';
import type { Permission } from '@/types';

const photos = Array.from({ length: 6 }, (_, i) => ({ main: `https://cdn.example/501/space/p${i}_main.jpg`, thumb: `https://cdn.example/501/space/p${i}_thumb.jpg` }));
const VALUES = {
  name: 'Big Yard', shortdesc: 'Fenced paddock', longdesc: 'Lots of room', address: '1 Big St', suburb: 'Perth', state: 'WA', postcode: '6000', latitude: -31.95, longitude: 115.86,
  spacesize: 2, spacesizeunit: '2', fencing: 'Fully Fenced', fencingtype: 'Wore', fencingheight: 0, escape_proof: '', dog_size: [1, 3], activities: [38], amenities: [], thingstoconsider: [50],
  space_rules: ['No smoking'], propertyotherpets: 0, propertyotherpetsvisibility: null, propertyotherpetsdetails: '', propertypeople: 0, propertypeoplevisibility: 0, propertypeopledetails: '',
  suranimals: 0, suranimalsdetails: '', surpeople: 0, surpeopledetails: '', contactlessentry: 1, accessinstructions: 'Gate code at the box', booking_instruction: '', hourrate: 15,
  additional_price: 5, maxdogs: 4, timeperbooking: '4.0', gap_between_bookings: null, advance_booking_hours: null, host_notification: null, photos,
};
const EDIT = {
  id: 565, space_no: 300565, host: { id: 501, name: "Sarah O'Brien" }, isdraft: false, values: VALUES, updated: null,
  options: {
    activities: [{ value: 38, label: 'Chase' }, { value: 39, label: 'Fetch' }], amenities: [{ value: 44, label: 'Pet shower' }], thingstoconsider: [{ value: 50, label: 'Pick up rubbish' }],
    fencing: ['Fully Fenced', 'Partially Fenced', 'No Fence'], fencingtype: ['Colorbond', 'Wooden', 'Rural', 'Wire'], fenceheight: [3, 4, 5, 6, 7].map((h) => ({ value: h, label: `${h} feet` })),
    spacesizeunit: [{ value: '1', label: 'Square metre(s)' }, { value: '2', label: 'Acre(s)' }, { value: '3', label: 'Hectare(s)' }],
    dog_size: [{ value: 1, label: 'Small (2-7kg)' }, { value: 3, label: 'Intermediate (12-27kg)' }],
    timeperbooking: [{ value: '0.5', label: '30 min' }, { value: '1', label: '1 hour' }, { value: '4', label: '4 hours' }], gap_between_bookings: [{ value: 15, label: '15 min' }, { value: 30, label: '30 min' }],
    state: ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'],
  },
  rules: { photo_min: 6, photo_max: 20, max_dogs_min: 2 },
};

type Handler = (method: string, path: string, body: unknown) => { status?: number; body: unknown } | undefined;
let calls: { method: string; path: string; body: unknown }[];
let handler: Handler;
const ok = (data: unknown) => ({ body: { success: '1', message: 'ok', type: 'ok', data } });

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
      const body = init?.body instanceof FormData ? 'FORM' : init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path, body });
      let answer = handler(method, path, body);
      if (!answer) {
        if (path === '/auth/me') answer = ok(session.user);
        else if (path === '/spaces/565/edit') answer = ok(EDIT);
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

function mount(permissions: Permission[] = ['spaces.view', 'spaces.edit']) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter(
    [
      { path: '/spaces/:id/edit', element: <SpaceEditPage /> },
      { path: '/spaces/:id', element: <p>Space page</p> },
    ],
    { initialEntries: ['/spaces/565/edit'] },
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
const puts = () => calls.filter((c) => c.method === 'PUT');

describe('Editing a space', () => {
  it('without spaces.edit the form does not open', async () => {
    mount(['spaces.view']);
    expect(await screen.findByText('Your role cannot edit spaces.')).toBeInTheDocument();
  });

  it('shows the stored values; an old value nobody can choose today is shown and kept', async () => {
    mount();
    expect(await screen.findByDisplayValue('Big Yard')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Wore (old value, kept until changed)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '4.0 (old value, kept until changed)' })).toBeInTheDocument();
    expect(screen.getAllByText('Not answered').length).toBeGreaterThan(0);
  });

  it('Save sends the whole form with the changes and goes back to the space page', async () => {
    handler = (m) => (m === 'PUT' ? ok({ changed: true, fields: ['name', 'hourrate'], photos_removed: 0, warnings: [] }) : undefined);
    const router = mount();
    const name = await screen.findByDisplayValue('Big Yard');
    await userEvent.clear(name);
    await userEvent.type(name, 'Big Yard Bondi');
    const price = screen.getByLabelText('Price per hour ($, whole dollars)');
    await userEvent.clear(price);
    await userEvent.type(price, '22');
    await userEvent.click(screen.getByText('Fetch'));
    await userEvent.type(screen.getByLabelText('Reason (optional)'), 'Host asked');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    const sent = puts()[0]!.body as Record<string, unknown>;
    expect(sent).toMatchObject({ name: 'Big Yard Bondi', hourrate: 22, activities: [38, 39], fencingtype: 'Wore', timeperbooking: '4.0', host_notification: null, reason: 'Host asked' });
    expect(sent.photos).toEqual(photos);
    await waitFor(() => expect(router.state.location.pathname).toBe('/spaces/565'));
  });

  it("the server's refusal is shown at its field", async () => {
    handler = (m) => (m === 'PUT' ? { status: 400, body: { success: '0', message: 'Long description: Please remove the phone number — contact details can’t be shared here.', type: 'validation', data: { field: 'longdesc' } } } : undefined);
    mount();
    const long = await screen.findByLabelText('Long description');
    await userEvent.type(long, ' call 0412 345 678');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save changes' }));
    expect(await screen.findAllByText(/Please remove the phone number/)).not.toHaveLength(0);
    expect(long).toHaveAttribute('aria-invalid', 'true');
  });

  it('quick checks stop an obvious mistake before sending', async () => {
    mount();
    const name = await screen.findByDisplayValue('Big Yard');
    await userEvent.clear(name);
    await userEvent.type(name, 'Big <Yard>');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText('Space name cannot contain the < or > characters.')).length).toBeGreaterThan(0);
    expect(puts()).toHaveLength(0);
  });

  /* Owner rule, 3 Dec 2026: the first field at fault takes focus. On this long form it stayed on Save. */
  it('a failed quick check moves focus to the first field at fault', async () => {
    mount();
    const name = await screen.findByDisplayValue('Big Yard');
    await userEvent.clear(name);
    await userEvent.type(name, 'Big <Yard>');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(name).toHaveFocus());
  });

  it('photos: make cover, move, remove (not below the minimum on a published space), upload adds one', async () => {
    handler = (m, p) => (m === 'POST' && p === '/spaces/565/photos' ? ok({ main: 'https://cdn.example/501/space/new_main.jpg', thumb: 'https://cdn.example/501/space/new_thumb.jpg' }) : m === 'PUT' ? ok({ changed: true, warnings: [] }) : undefined);
    mount();
    await screen.findByDisplayValue('Big Yard');
    await userEvent.click(screen.getByRole('button', { name: 'Make photo 3 the cover' }));
    await userEvent.click(screen.getByRole('button', { name: 'Move photo 2 later' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove photo 6' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText('Please keep at least 6 property photos on a published space.')).length).toBeGreaterThan(0);
    expect(puts()).toHaveLength(0);
    const file = new File(['x'], 'yard.jpg', { type: 'image/jpeg' });
    await userEvent.upload(screen.getByLabelText('Add photos'), file);
    await waitFor(() => expect(screen.getByRole('img', { name: 'Space photo 6' })).toHaveAttribute('src', 'https://cdn.example/501/space/new_thumb.jpg'));
    expect(calls.find((c) => c.method === 'POST')?.body).toBe('FORM');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    const sent = (puts()[0]!.body as { photos: { main: string }[] }).photos.map((p) => p.main.replace('https://cdn.example/501/space/', ''));
    expect(sent).toEqual(['p2_main.jpg', 'p1_main.jpg', 'p0_main.jpg', 'p3_main.jpg', 'p4_main.jpg', 'new_main.jpg']);
  });

  it('Place from postcode fills latitude and longitude from the site’s postcode table', async () => {
    handler = (_m, p) => (p.startsWith('/spaces/postcode-place') ? ok({ latitude: -33.8697, longitude: 151.2099, suburb: 'SYDNEY' }) : undefined);
    mount();
    const postcode = await screen.findByLabelText('Postcode');
    await userEvent.clear(postcode);
    await userEvent.type(postcode, '2000');
    await userEvent.click(screen.getByRole('button', { name: 'Place from postcode' }));
    await waitFor(() => expect(screen.getByLabelText('Latitude')).toHaveValue(-33.8697));
    expect(screen.getByLabelText('Longitude')).toHaveValue(151.2099);
    expect(calls.some((c) => c.path === '/spaces/postcode-place?postcode=2000&suburb=Perth')).toBe(true);
  });

  it('a host approval notice shows the hours-ahead field', async () => {
    mount();
    await screen.findByDisplayValue('Big Yard');
    expect(screen.queryByLabelText('Book at least (hours ahead)')).toBeNull();
    const group = screen.getByRole('group', { name: /Host wants notice/ });
    await userEvent.click(within(group).getByText('Yes'));
    expect(screen.getByLabelText('Book at least (hours ahead)')).toBeInTheDocument();
  });
});

/*
 * Owner, 22 Dec 2026: Save first shows what is about to change, old beside new; the save happens on
 * that popup's own button, and a change can be put back from there.
 */
describe('Review changes before a space is saved', () => {
  const edit = async () => {
    const name = await screen.findByDisplayValue('Big Yard');
    await userEvent.clear(name);
    await userEvent.type(name, 'Big Yard Bondi');
    await userEvent.click(screen.getByText('Fetch'));
    return name;
  };

  it('Save shows only what changed and sends nothing; Save changes sends it once', async () => {
    handler = (m) => (m === 'PUT' ? ok({ changed: true, fields: ['name', 'activities'], photos_removed: 0, warnings: [] }) : undefined);
    const router = mount();
    await edit();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: 'Review changes' });
    expect(puts()).toHaveLength(0);
    const table = within(dialog).getByRole('table', { name: 'Changes to save' });
    expect(within(table).getAllByRole('rowheader').map((th) => th.textContent)).toEqual(['Space name', 'Activities']);
    const cells = (label: string) => within(within(table).getByRole('rowheader', { name: label }).closest('tr')!).getAllByRole('cell');
    const [before, after] = cells('Space name');
    expect(before).toHaveTextContent(/^Big Yard$/);
    expect(after).toHaveTextContent(/^Big Yard Bondi$/);
    expect(after!.querySelector('ins')).toHaveTextContent('Bondi');
    expect(cells('Activities')[1]!.querySelector('ins')).toHaveTextContent('Fetch');
    const save = within(dialog).getByRole('button', { name: 'Save changes' });
    await userEvent.dblClick(save);
    await waitFor(() => expect(router.state.location.pathname).toBe('/spaces/565'));
    expect(puts()).toHaveLength(1);
    expect(puts()[0]!.body).toMatchObject({ name: 'Big Yard Bondi', activities: [38, 39] });
  });

  it('Revert puts the stored value back on the form; with nothing left the popup closes', async () => {
    mount();
    const name = await edit();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: 'Review changes' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revert Space name' }));
    expect(name).toHaveValue('Big Yard');
    expect(within(dialog).queryByRole('group', { name: 'Space name' })).toBeNull();
    expect(within(dialog).getByText('1 change to save. Check it, then save.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revert Activities' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Review changes' })).toBeNull());
    expect(screen.getByText('No changes yet.')).toBeInTheDocument();
    expect(puts()).toHaveLength(0);
  });

  it('Keep editing goes back to the form exactly as typed', async () => {
    mount();
    const name = await edit();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('dialog', { name: 'Review changes' })).toBeNull();
    expect(name).toHaveValue('Big Yard Bondi');
    expect(puts()).toHaveLength(0);
  });

  it('a refused save closes the popup and leaves the form as typed, with the reason', async () => {
    handler = (m) => (m === 'PUT' ? { status: 409, body: { success: '0', message: 'This space is being changed right now, by the host or another admin. Try again in a moment.', type: 'busy' } } : undefined);
    const router = mount();
    const name = await edit();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save changes' }));
    expect((await screen.findAllByText(/being changed right now/)).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Review changes' })).toBeNull());
    expect(name).toHaveValue('Big Yard Bondi');
    expect(router.state.location.pathname).toBe('/spaces/565/edit');
  });

  it('with nothing changed Save asks the server as before, without the popup', async () => {
    handler = (m) => (m === 'PUT' ? ok({ changed: false }) : undefined);
    mount();
    await screen.findByDisplayValue('Big Yard');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(screen.queryByRole('dialog', { name: 'Review changes' })).toBeNull();
    expect(await screen.findByText('Nothing to save')).toBeInTheDocument();
  });

  it('a mistake on the form is shown first; the popup waits until it is fixed', async () => {
    mount();
    const name = await screen.findByDisplayValue('Big Yard');
    await userEvent.type(name, ' <b>');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText('Space name cannot contain the < or > characters.')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('dialog', { name: 'Review changes' })).toBeNull();
  });
});

/*
 * Owner, 30 Nov 2026: the photo tiles' buttons showed no icons, and nothing on hover. Each icon-only
 * button keeps its icon, and shows its own label as the hover title.
 */
describe('Photo tile buttons', () => {
  it('every icon-only button has its icon and a hover title that says what it does', async () => {
    mount();
    const remove = await screen.findByRole('button', { name: 'Remove photo 1' });
    expect(remove).toHaveAttribute('title', 'Remove photo 1');
    expect(remove.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Move photo 2 earlier' })).toHaveAttribute('title', 'Move photo 2 earlier');
    expect(screen.getByRole('button', { name: 'Move photo 1 later' })).toHaveAttribute('title', 'Move photo 1 later');
  });

  it('a button with words keeps no automatic title', async () => {
    mount();
    const save = await screen.findByRole('button', { name: /^Save/ });
    expect(save).not.toHaveAttribute('title');
  });
});
