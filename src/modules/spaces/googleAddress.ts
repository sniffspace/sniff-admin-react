import { spacesApi } from './api';

type Component = { types: string[]; longText?: string; shortText?: string };
export type PickedAddress = { address: string; suburb: string; state: string; postcode: string; latitude: number; longitude: number; flatNumber: string; streetNumber: string; streetName: string; streetType: string; country: 'AU'; addresstype: 'default' | 'other' };
export type ManualAddress = Omit<PickedAddress, 'latitude' | 'longitude'> & { latitude: number | null; longitude: number | null };
export type Prediction = { text: string; toPlace: () => Place };
type Place = { addressComponents?: Component[]; formattedAddress?: string; location?: { lat: () => number; lng: () => number }; fetchFields: (fields: { fields: string[] }) => Promise<unknown> };
type PlacesLibrary = { AutocompleteSessionToken: new () => unknown; AutocompleteSuggestion: { fetchAutocompleteSuggestions: (request: Record<string, unknown>) => Promise<{ suggestions: { placePrediction?: { text: { toString: () => string }; toPlace: () => Place } }[] }> } };
type MapsWindow = Window & { google?: { maps?: { importLibrary: (name: string) => Promise<PlacesLibrary> } }; __sniffAdminMapsReady?: () => void };

let loading: Promise<PlacesLibrary> | null = null;
function mapsWindow() { return window as MapsWindow; }

export function parseAustralianAddress(place: Pick<Place, 'addressComponents' | 'formattedAddress' | 'location'>): PickedAddress | null {
  const pieces = place.addressComponents || [];
  const part = (type: string, short = false) => { const item = pieces.find((x) => x.types.includes(type)); return (short ? item?.shortText : item?.longText) || ''; };
  if (part('country', true).toUpperCase() !== 'AU') return null;
  const suburb = part('locality') || part('postal_town') || part('sublocality');
  const state = part('administrative_area_level_1', true).toUpperCase();
  const postcode = part('postal_code');
  const street = [part('subpremise'), part('street_number'), part('route')].filter(Boolean).join(' ').trim();
  const route = part('route');
  const routeParts = route.trim().split(/\s+/).filter(Boolean);
  const address = String(place.formattedAddress || '').trim() || [street, `${suburb} ${state} ${postcode}`, 'Australia'].filter(Boolean).join(', ');
  const latitude = Number(place.location?.lat());
  const longitude = Number(place.location?.lng());
  if (!address || !suburb || !['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'].includes(state) || !/^\d{4}$/.test(postcode) || !Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude === 0 || longitude === 0) return null;
  return { address: address.slice(0, 255), suburb: suburb.slice(0, 45), state, postcode, latitude, longitude,
    flatNumber: part('subpremise', true), streetNumber: part('street_number'), streetName: routeParts.length >= 2 ? routeParts.slice(0, -1).join(' ') : route,
    streetType: routeParts.length >= 2 ? routeParts.at(-1) || '' : '', country: 'AU', addresstype: 'default' };
}

async function loadPlaces(): Promise<PlacesLibrary> {
  const current = mapsWindow().google?.maps;
  if (current?.importLibrary) return current.importLibrary('places');
  if (loading) return loading;
  loading = (async () => {
    const { key } = await spacesApi.mapConfig();
    if (!key) throw new Error('Google address search is not configured for this admin.');
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.id = 'sniff-admin-google-places';
      let settled = false;
      const finish = (error?: Error) => { if (settled) return; settled = true; window.clearTimeout(timer); if (error) { script.remove(); reject(error); } else resolve(); };
      const timer = window.setTimeout(() => finish(new Error('Google address search timed out.')), 8000);
      mapsWindow().__sniffAdminMapsReady = () => finish();
      script.async = true;
      script.defer = true;
      script.onerror = () => finish(new Error('Google address search could not load.'));
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&loading=async&callback=__sniffAdminMapsReady`;
      document.head.appendChild(script);
    });
    const maps = mapsWindow().google?.maps;
    if (!maps?.importLibrary) throw new Error('Google address search is unavailable.');
    return maps.importLibrary('places');
  })();
  try { return await loading; } catch (error) { loading = null; throw error; }
}

let session: unknown = null;
export async function suggestAddresses(input: string): Promise<Prediction[]> {
  const places = await loadPlaces();
  if (!session) session = new places.AutocompleteSessionToken();
  const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: input.trim(), includedRegionCodes: ['au'], region: 'au', language: 'en-AU', sessionToken: session });
  return suggestions.flatMap((item) => item.placePrediction ? [{ text: item.placePrediction.text.toString(), toPlace: () => item.placePrediction!.toPlace() }] : []).slice(0, 6);
}
export async function chooseAddress(prediction: Prediction): Promise<PickedAddress | null> {
  const place = prediction.toPlace();
  await place.fetchFields({ fields: ['addressComponents', 'formattedAddress', 'location'] });
  session = null;
  return parseAustralianAddress(place);
}

export async function geocodeManualAddress(address: string, suburb: string, state: string, postcode: string): Promise<{ latitude: number; longitude: number } | null> {
  try {
    await loadPlaces();
    const maps = mapsWindow().google?.maps;
    if (!maps) return null;
    const library = await maps.importLibrary('geocoding') as unknown as { Geocoder: new () => { geocode: (request: Record<string, unknown>) => Promise<{ results: { address_components: { types: string[]; short_name: string; long_name: string }[]; geometry: { location: { lat: () => number; lng: () => number } } }[] }> } };
    const { results } = await new library.Geocoder().geocode({ address, region: 'AU', componentRestrictions: { country: 'AU', postalCode: postcode } });
    const result = results[0];
    if (!result) return null;
    const component = (type: string, short = false) => { const item = result.address_components.find((part) => part.types.includes(type)); return short ? item?.short_name : item?.long_name; };
    if (component('country', true) !== 'AU' || component('postal_code') !== postcode || component('administrative_area_level_1', true) !== state || String(component('locality') || '').toLowerCase() !== suburb.toLowerCase()) return null;
    const latitude = Number(result.geometry.location.lat());
    const longitude = Number(result.geometry.location.lng());
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
  } catch { return null; }
}
