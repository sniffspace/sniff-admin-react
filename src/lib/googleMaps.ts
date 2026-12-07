import { http } from './http';

type MapsSdk = { importLibrary: (name: string) => Promise<unknown> };
type MapsWindow = Window & { google?: { maps?: MapsSdk }; __sniffAdminMapsReady?: () => void; gm_authFailure?: () => void };
let pending: Promise<MapsSdk> | undefined;
let listenForAuth = false;
export const mapsAuthFailure = 'sniff-google-maps-auth-failure';

/**
 * Loads the browser SDK once for the dashboard map and space address search.
 *
 * @returns The Google Maps SDK with its library importer.
 */
async function loadSdk(): Promise<MapsSdk> {
  const host = window as MapsWindow;
  if (!listenForAuth) {
    const previous = host.gm_authFailure;
    host.gm_authFailure = () => { host.dispatchEvent(new Event(mapsAuthFailure)); previous?.(); };
    listenForAuth = true;
  }
  if (host.google?.maps?.importLibrary) return host.google.maps;
  const { key } = await http.get<{ key: string }>('/spaces/map-config');
  if (!key) throw new Error('Google Maps is not configured for this admin.');
  return new Promise<MapsSdk>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = (message: string) => {
      window.clearTimeout(timeout);
      script.remove();
      delete host.__sniffAdminMapsReady;
      reject(new Error(message));
    };
    const timeout = window.setTimeout(() => fail('Google Maps took too long to load.'), 12000);
    host.__sniffAdminMapsReady = () => {
      if (!host.google?.maps?.importLibrary) { fail('Google Maps is unavailable.'); return; }
      window.clearTimeout(timeout);
      delete host.__sniffAdminMapsReady;
      resolve(host.google.maps);
    };
    const params = new URLSearchParams({ key, loading: 'async', callback: '__sniffAdminMapsReady', region: 'AU', language: 'en-AU' });
    script.async = true;
    script.referrerPolicy = 'strict-origin-when-cross-origin';
    script.onerror = () => fail('Google Maps could not load.');
    script.src = 'https://maps.googleapis.com/maps/api/js?' + params;
    document.head.appendChild(script);
  });
}

/**
 * Imports one Google Maps library using the shared browser connection.
 *
 * @param name - The Maps JavaScript API library to request.
 * @returns The library exported by the provider.
 */
export async function googleMapsLibrary<T>(name: 'maps' | 'places' | 'geocoding'): Promise<T> {
  const sdk = (window as MapsWindow).google?.maps;
  if (sdk?.importLibrary) return await sdk.importLibrary(name) as T;
  pending ??= loadSdk().catch(error => { pending = undefined; throw error; });
  return await (await pending).importLibrary(name) as T;
}
