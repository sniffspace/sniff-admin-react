import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import ActivityMap from '@/modules/dashboard/ActivityMap';
import { dashboardApi, type MapRecord, type RecordMap, type VenuePin } from '@/modules/dashboard/api';

const gate = vi.hoisted(() => ({ revealed: false }));
vi.mock('@/modules/identity', () => ({ useIdentityAccess: () => gate, IdentityAccessBar: () => null }));
const first: VenuePin = { id: 9, label: 'Wattle Run', locality: 'Sydney NSW 2000', count: 1, summary: '1 space',
  accessible_label: 'Wattle Run, 1 space', latitude: -33.84, longitude: 151.03 };
const second = { ...first, id: 12, label: 'Fern Paddock', accessible_label: 'Fern Paddock, 1 space', latitude: -33.87 };
const row: MapRecord = { id: 9, title: first.label, detail: 'Space 77 · Active', pin_id: 9, locality: first.locality, venue: null,
  address_label: 'Space address', address: null, pin_note: null, href: '/spaces/9', action: 'Open space' };
const answer: RecordMap = { layers: [{ key: 'spaces', label: 'Spaces' }],
  layer: 'spaces', scope: 'Current space listings', pins: [first, second], bounds: { north: -33.84, south: -33.87, east: 151.03, west: 151.03 },
  coverage: '2 of 3 spaces mapped', missing: 1, missing_label: '1 without coordinates', selected: null, rows: [row], identity_revealed: false };
const request = (overlap = false) => {
  const moveCamera = vi.fn(), projected = vi.fn(({ lat }: { lat: number }) => ({ x: 30, y: overlap || lat === first.latitude ? 40 : 100 }));
  const Map = vi.fn(function(element: HTMLElement) { return { element, moveCamera,
    getZoom: () => 14, addListener: () => ({ remove: vi.fn() }), fitBounds: vi.fn() }; });
  class OverlayView {
    element?: HTMLElement;
    onAdd = () => {}; draw = () => {}; onRemove = () => {};
    static preventMapHitsAndGesturesFrom() {}
    setMap(map: { element: HTMLElement } | null) { if (map) { this.element = map.element; this.onAdd(); this.draw(); } else this.onRemove(); }
    getPanes() { return { overlayMouseTarget: this.element }; }
    getProjection() { return { fromLatLngToDivPixel: projected }; }
  }
  vi.stubGlobal('google', { maps: { importLibrary: vi.fn(async () => ({ Map, OverlayView })) } });
  return { moveCamera, projected, Map };
};
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<MemoryRouter><QueryClientProvider client={client}><ActivityMap filters={{ period: 'custom', from: '2026-07-01', to: '2026-07-31', state: 'NSW' }} /></QueryClientProvider></MemoryRouter>);
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); gate.revealed = false; });

it('shows the first filtered answer without a tab switch and never displays inferred zero counts during loading', async () => {
  const { Map } = request();
  let resolve!: (data: RecordMap) => void;
  const read = vi.spyOn(dashboardApi, 'records').mockImplementation(() => new Promise(done => { resolve = done; }));
  mount();
  expect(screen.getByText('Loading map records…')).toBeInTheDocument();
  expect(document.querySelector('[data-skeleton="map"]')).toBeInTheDocument();
  expect(document.querySelector('[data-skeleton="records"]')).toBeInTheDocument();
  expect(screen.queryByText(/0 (?:spaces|bookings)/)).toBeNull();
  await act(async () => resolve(answer));
  expect(await screen.findByText('2 of 3 spaces mapped')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Wattle Run, 1 space' })).toBeInTheDocument();
  expect(Map).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({
    cameraControl: false, zoomControl: true,
    minZoom: expect.any(Number), restriction: { strictBounds: true, latLngBounds: expect.objectContaining({ west: expect.any(Number), east: expect.any(Number) }) },
  }));
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0]?.[0]).toEqual({ state: 'NSW', page: 1, per_page: 10 });
  expect(screen.queryByRole('button', { name: 'Bookings' })).toBeNull();
});

it.each([false, true])('opens the named venue at its own coordinates with the access-code address rule (%s)', async revealed => {
  gate.revealed = revealed;
  const { moveCamera, projected } = request();
  const privateRow = { ...row, address: revealed ? '7 Example Road, Sydney NSW 2000' : null };
  const read = vi.spyOn(dashboardApi, 'records').mockImplementation(async q => ({ ...answer, identity_revealed: revealed, rows: [privateRow], selected: q.pin ? first : null }));
  mount();
  await userEvent.click(await screen.findByRole('button', { name: 'Wattle Run, 1 space' }));
  const detail = within(await screen.findByRole('region', { name: 'Map details' }));
  expect(await detail.findByRole('link', { name: 'Open space' })).toHaveAttribute('href', '/spaces/9');
  expect(detail.getByText(revealed ? '7 Example Road, Sydney NSW 2000' : first.locality)).toBeInTheDocument();
  expect(detail.queryByText('7 Example Road, Sydney NSW 2000') !== null).toBe(revealed);
  expect(projected).toHaveBeenCalledWith({ lat: second.latitude, lng: second.longitude });
  expect(moveCamera).toHaveBeenCalledWith({ center: { lat: first.latitude, lng: first.longitude }, zoom: 15 });
  expect(detail.getByRole('heading', { name: first.label })).toBeInTheDocument();
  await userEvent.click(detail.getByRole('button', { name: 'Close map details' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Map details' })).toBeNull());
  expect(read.mock.calls.some(([q]) => q.pin === 9)).toBe(true);
});

it('offers overlapping venues through one keyboard target and opens the chosen venue at its exact location', async () => {
  const { moveCamera } = request(true);
  const read = vi.spyOn(dashboardApi, 'records').mockResolvedValue(answer);
  const user = userEvent.setup();
  mount();
  const group = await screen.findByRole('button', { name: 'Choose a location near Wattle Run' });
  expect(screen.queryByRole('button', { name: second.accessible_label })).toBeNull();
  const reads = read.mock.calls.length;
  group.focus();
  await user.keyboard('{Enter}');
  const chooser = within(await screen.findByRole('region', { name: 'Nearby locations' }));
  expect(chooser.getByRole('heading', { name: 'Choose a location' })).toHaveFocus();
  expect(read).toHaveBeenCalledTimes(reads);
  await user.keyboard('{Escape}');
  expect(group).toHaveFocus();
  await user.keyboard('{Enter}');
  await user.click(within(await screen.findByRole('region', { name: 'Nearby locations' })).getByRole('button', { name: /Fern Paddock/ }));
  expect(moveCamera).toHaveBeenCalledWith({ center: { lat: second.latitude, lng: second.longitude }, zoom: 15 });
  expect(read.mock.calls.some(([q]) => q.pin === second.id)).toBe(true);
});
