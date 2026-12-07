import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Layers, MapPin, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { ContentSkeleton } from '@/components/common/States';
import { googleMapsLibrary, mapsAuthFailure } from '@/lib/googleMaps';
import type { MapBounds, VenuePin } from './api';
import styles from './Dashboard.module.css';

type LatLng = { lat: number; lng: number };
type SdkMap = { getZoom: () => number; addListener: (name: string, fn: () => void) => { remove: () => void };
  moveCamera: (options: { center: LatLng; zoom: number }) => void; fitBounds: (bounds: MapBounds, padding: number) => void };
type Overlay = {
  onAdd: () => void; onRemove: () => void; draw: () => void; setMap: (map: SdkMap | null) => void;
  getPanes: () => { overlayMouseTarget: HTMLElement } | null;
  getProjection: () => { fromLatLngToDivPixel: (position: LatLng) => { x: number; y: number } | null } | null;
};
type MapsLibrary = { Map: new (element: HTMLElement, options: object) => SdkMap;
  OverlayView: { new(): Overlay; preventMapHitsAndGesturesFrom: (element: HTMLElement) => void } };
type MapView = { map: SdkMap; pins: HTMLElement; overlay: Overlay };
const australia = { lat: -25.7, lng: 134 };
// A single Mercator world keeps an eastward drag from returning to the same sites.
const world = { north: 85, south: -85, east: 179.99999, west: -179.99999 };

type Pixel = { x: number; y: number };
type PinTarget = Pixel & { button: HTMLButtonElement; ids: string[] };
const pinSize = 44;

/**
 * Gives nearby pins one tap target until the current zoom leaves room for each button.
 *
 * @param container - The Google overlay containing the venue buttons.
 * @param project - Projects a saved venue coordinate at the current zoom.
 * @returns No value.
 */
function placePins(container: HTMLElement, project: (position: LatLng) => Pixel | null) {
  const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'));
  const selected = buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true');
  if (selected > 0) buttons.unshift(...buttons.splice(selected, 1));
  const cells = new Map<string, PinTarget[]>();
  const targets: PinTarget[] = [];
  for (const button of buttons) {
    const id = button.dataset.pinId;
    const point = project({ lat: Number(button.dataset.lat), lng: Number(button.dataset.lng) });
    if (!id || !point) { button.hidden = true; continue; }
    button.style.left = point.x + 'px';
    button.style.top = point.y + 'px';
    const col = Math.floor(point.x / pinSize), row = Math.floor(point.y / pinSize);
    const target = cells.get(col + ',' + row)?.find(other =>
      Math.abs(other.x - point.x) < pinSize && Math.abs(other.y - point.y) < pinSize);
    button.hidden = Boolean(target);
    if (target) {
      target.ids.push(id);
      delete button.dataset.nearby;
      continue;
    }
    const next = { x: point.x, y: point.y, button, ids: [id] };
    targets.push(next);
    // Only adjacent grid cells can contain another overlapping touch target.
    for (let x = col - 1; x <= col + 1; x++) {
      for (let y = row - 1; y <= row + 1; y++) {
        const key = x + ',' + y;
        const neighbours = cells.get(key);
        if (neighbours) neighbours.push(next);
        else cells.set(key, [next]);
      }
    }
  }
  for (const { button, ids } of targets) {
    const grouped = ids.length > 1;
    const label = grouped ? 'Choose a location near ' + button.dataset.name : button.dataset.label ?? '';
    if (grouped) button.dataset.nearby = ids.join(' ');
    else delete button.dataset.nearby;
    if (button.title !== label) {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
  }
}

/**
 * Positions the accessible map buttons using the provider's current camera projection.
 *
 * @param sdk - The Google Maps library.
 * @param element - The map container.
 * @param onTilesReady - Releases the map skeleton when the first geography has drawn.
 * @returns The map and its removable interactive overlay.
 */
function mountMap(sdk: MapsLibrary, element: HTMLElement, onTilesReady: () => void): MapView {
  const map = new sdk.Map(element, { center: australia, zoom: 4, minZoom: 3, restriction: { latLngBounds: world, strictBounds: true },
    mapTypeId: 'roadmap', mapTypeControl: false,
    streetViewControl: false, cameraControl: false, zoomControl: true, fullscreenControl: true, gestureHandling: 'cooperative' });
  const pins = document.createElement('div');
  pins.className = styles.pinLayer ?? '';
  const overlay = new sdk.OverlayView();
  const showLabels = () => { pins.dataset.names = String(map.getZoom() >= 12); };
  const zoomListener = map.addListener('zoom_changed', showLabels);
  const tileListener = map.addListener('tilesloaded', onTilesReady);
  overlay.onAdd = () => {
    overlay.getPanes()?.overlayMouseTarget.append(pins);
    sdk.OverlayView.preventMapHitsAndGesturesFrom(pins);
  };
  overlay.draw = () => {
    const projection = overlay.getProjection();
    if (projection) placePins(pins, position => projection.fromLatLngToDivPixel(position));
  };
  overlay.onRemove = () => { tileListener.remove(); zoomListener.remove(); pins.remove(); };
  overlay.setMap(map);
  return { map, pins, overlay };
}

/**
 * Frames the returned locations at a useful zoom for either one point or an area.
 *
 * @param map - The active Google map.
 * @param bounds - The extent supplied by the records API.
 * @returns No value.
 */
function fitArea(map: SdkMap, bounds: MapBounds) {
  if (bounds.north === bounds.south && bounds.east === bounds.west) {
    map.moveCamera({ center: { lat: bounds.north, lng: bounds.east }, zoom: 10 });
  } else map.fitBounds(bounds, 40);
}

/**
 * Renders each saved venue position on Google Maps and labels spaces at street zoom.
 *
 * @param props - The layer, geographic selection and its navigation callbacks.
 * @returns The map and its keyboard-operable pins, with a retry action for connection errors.
 */
export function GoogleActivityMap({ pins, bounds, selection, reset, onSelect, children }: {
  pins: VenuePin[]; bounds?: MapBounds | null; selection?: VenuePin; reset: number;
  onSelect: (pin: VenuePin) => void; children?: ReactNode;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<MapView>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [tilesReady, setTilesReady] = useState(false);
  const [nearby, setNearby] = useState<{ pins: VenuePin[]; data: VenuePin[] }>();
  const menu = nearby?.data === pins ? nearby.pins : undefined;
  const menuHeading = useRef<HTMLHeadingElement>(null);
  const menuOpener = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => {
    setNearby(undefined);
    menuOpener.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const heading = menuHeading.current;
    if (!menu || !heading) return;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView?.({ block: 'nearest' });
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && heading.closest('section')?.contains(document.activeElement)) closeMenu();
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [menu, closeMenu]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let active = true, mounted: MapView | undefined, tileTimeout: number | undefined;
    const rejected = () => { if (active) setError('Google Maps could not authorise this site.'); };
    window.addEventListener(mapsAuthFailure, rejected);
    const start = () => {
      void googleMapsLibrary<MapsLibrary>('maps').then(sdk => {
        if (!active) return;
        const timeoutMessage = 'Google Maps could not display its tiles.';
        tileTimeout = window.setTimeout(() => { if (active) setError(timeoutMessage); }, 20000);
        mounted = mountMap(sdk, element, () => {
          window.clearTimeout(tileTimeout);
          if (active) { setTilesReady(true); setError(previous => previous === timeoutMessage ? '' : previous); }
        });
        setView(mounted);
      }).catch(() => { if (active) setError('Google Maps could not load.'); });
    };
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === 'undefined') start();
    else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { observer?.disconnect(); start(); }
      }, { rootMargin: '400px' });
      observer.observe(element);
    }
    return () => { active = false; window.clearTimeout(tileTimeout); observer?.disconnect(); mounted?.overlay.setMap(null); window.removeEventListener(mapsAuthFailure, rejected); };
  }, [attempt]);

  useLayoutEffect(() => { view?.overlay.draw(); }, [view, pins, selection?.id]);
  const latitude = selection?.latitude, longitude = selection?.longitude;
  const north = bounds?.north, east = bounds?.east, south = bounds?.south, west = bounds?.west;
  useEffect(() => {
    if (!view) return;
    if (latitude !== undefined && longitude !== undefined) {
      view.map.moveCamera({ center: { lat: latitude, lng: longitude }, zoom: 15 });
    } else if (north !== undefined && east !== undefined && south !== undefined && west !== undefined) {
      fitArea(view.map, { north, east, south, west });
    }
  }, [view, latitude, longitude, north, east, south, west, reset]);

  return <div className={styles.mapFrame} data-error={Boolean(error)}>
    <div key={attempt} className={styles.mapCanvas} ref={canvas} data-map-credits={view && !error ? '' : undefined} role="region" aria-label="Google map of space locations" />
    {!tilesReady && !error && <div className={styles.mapTilesPending}><ContentSkeleton shape="map" label="Loading Google Maps…" /></div>}
    {view && !error && createPortal(pins.map(pin =>
      <button key={pin.id} className={styles.countPin} type="button" data-pin-id={pin.id} data-lat={pin.latitude} data-lng={pin.longitude}
        data-name={pin.label} data-label={pin.accessible_label}
        aria-pressed={selection?.id === pin.id} aria-label={pin.accessible_label} title={pin.accessible_label} onClick={event => {
          const members = event.currentTarget.dataset.nearby;
          if (members) {
            const ids = new Set(members.split(' '));
            menuOpener.current = event.currentTarget;
            setNearby({ pins: pins.filter(item => ids.has(String(item.id))), data: pins });
          } else { setNearby(undefined); onSelect(pin); }
        }}>
        <span><Layers className={styles.nearbyIcon} size={15} aria-hidden="true" /><MapPin className={styles.venueIcon} size={14} aria-hidden="true" />
          {pin.count > 1 && <b className={styles.pinCount}>{pin.count}</b>}
          <b className={styles.pinName}>{pin.label}</b></span>
      </button>), view.pins)}
    {error && <div className={styles.mapError} role="status"><span>{error} The record list is available below.</span>
      <Button type="button" size="sm" variant="secondary" onClick={() => { setError(''); setView(undefined); setTilesReady(false); setAttempt(a => a + 1); }}>Retry map</Button></div>}
    {menu && <section className={styles.venuePopup} aria-label="Nearby locations">
      <div className={styles.popHeader}><Layers size={17} aria-hidden="true" /><h3 ref={menuHeading} tabIndex={-1}>Choose a location</h3>
        <button type="button" aria-label="Close nearby locations" onClick={closeMenu}><X size={16} /></button></div>
      <ul className={styles.popupRows}>{menu.map(pin => <li key={pin.id}><button type="button" onClick={() => { setNearby(undefined); onSelect(pin); }}>
        <span>{pin.label}<small className={styles.nearbyLocality}>{pin.locality}</small></span><ChevronRight size={15} aria-hidden="true" /></button></li>)}</ul>
    </section>}
    {!menu && children}
  </div>;
}
