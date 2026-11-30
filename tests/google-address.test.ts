import { afterEach, expect, test, vi } from 'vitest';
import { chooseAddress, suggestAddresses } from '@/modules/spaces/googleAddress';

afterEach(() => vi.unstubAllGlobals());

test('choosing a suggestion keeps the Google prediction as the toPlace receiver', async () => {
  const place = {
    formattedAddress: '12 King Street, Sydney NSW 2000, Australia',
    addressComponents: [
      { types: ['country'], shortText: 'AU' },
      { types: ['street_number'], longText: '12' },
      { types: ['route'], longText: 'King Street' },
      { types: ['locality'], longText: 'Sydney' },
      { types: ['administrative_area_level_1'], shortText: 'NSW' },
      { types: ['postal_code'], longText: '2000' },
    ],
    location: { lat: () => -33.8688, lng: () => 151.2093 },
    fetchFields: vi.fn(async () => undefined),
  };
  const source = { text: { toString: () => '12 King Street, Sydney NSW 2000' }, toPlace() {
    if (this !== source) throw new Error('Google prediction context was lost');
    return place;
  } };
  vi.stubGlobal('window', { google: { maps: { importLibrary: async () => ({ AutocompleteSessionToken: class {}, AutocompleteSuggestion: { fetchAutocompleteSuggestions: async () => ({ suggestions: [{ placePrediction: source }] }) } }) } } });
  const [suggestion] = await suggestAddresses('12 King Street');
  expect(suggestion).toBeDefined();
  expect(await chooseAddress(suggestion!)).toEqual({ address: '12 King Street, Sydney NSW 2000, Australia', suburb: 'Sydney', state: 'NSW', postcode: '2000', latitude: -33.8688, longitude: 151.2093, flatNumber: '', streetNumber: '12', streetName: 'King', streetType: 'Street', country: 'AU', addresstype: 'default' });
});
