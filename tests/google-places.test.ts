import { describe, expect, it } from 'vitest';
import { BusinessProviderUnavailableError } from '../src/domain/errors.js';
import { GooglePlacesBusinessProvider } from '../src/infrastructure/providers/google-places/google-places-business-provider.js';
import { googleTypesFor } from '../src/infrastructure/providers/google-places/google-categories.js';
import { CENTER, mockFetch } from './helpers.js';

const provider = new GooglePlacesBusinessProvider({
  apiKey: 'secret-key',
  url: 'https://places.test/v1/places:searchNearby',
  userAgent: 'test-agent',
  timeoutMs: 5000,
});

const query = { center: CENTER, radiusMeters: 300 };
const location = { latitude: 40.417, longitude: -3.704 };

describe('GooglePlacesBusinessProvider', () => {
  it('traduce un lugar de Google a un negocio', async () => {
    mockFetch({
      places: [
        {
          id: 'ChIJabc',
          displayName: { text: 'Bar Pepe' },
          formattedAddress: 'Calle Mayor, 1, Madrid',
          location,
          primaryType: 'bar',
          types: ['bar', 'restaurant'],
          websiteUri: 'https://barpepe.example.com/',
          internationalPhoneNumber: '+34 910 000 000',
          googleMapsUri: 'https://maps.google.com/?cid=1',
        },
        { id: 'closed', displayName: { text: 'Cerrado' }, location, businessStatus: 'CLOSED_PERMANENTLY' },
      ],
    });

    const businesses = await provider.search(query);

    expect(businesses).toEqual([
      {
        id: 'google:ChIJabc',
        name: 'Bar Pepe',
        category: 'bar',
        coordinates: { lat: 40.417, lng: -3.704 },
        address: 'Calle Mayor, 1, Madrid',
        phone: '+34 910 000 000',
        email: null,
        website: { available: true, url: 'https://barpepe.example.com/' },
        openingHours: null,
        rating: null,
        socialMedia: null,
        wheelchairAccessible: null,
        brand: null,
        mapUrl: 'https://maps.google.com/?cid=1',
        employeesAtLocation: null,
        organizationIds: [],
      },
    ]);
  });

  it('pide los 20 más cercanos con la clave en una cabecera, nunca en la URL, y no cachea', async () => {
    const fetchMock = mockFetch({});

    await provider.search({ ...query, category: 'pharmacy' });
    expect(await provider.search({ ...query, category: 'pharmacy' })).toEqual([]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).not.toContain('secret-key');
    expect(init?.headers).toMatchObject({ 'X-Goog-Api-Key': 'secret-key' });
    const fieldMask = new Headers(init?.headers).get('X-Goog-FieldMask');
    expect(fieldMask).toContain('places.websiteUri');
    expect(fieldMask).not.toMatch(/rating|OpeningHours|accessibility/i);
    expect(JSON.parse(String(init?.body))).toMatchObject({
      rankPreference: 'DISTANCE',
      maxResultCount: 20,
      includedTypes: ['pharmacy', 'drugstore'],
    });
  });

  it('no supera los 50 tipos que admite Google cuando no hay categoría', () => {
    expect(googleTypesFor().length).toBeLessThanOrEqual(50);
  });

  it('no filtra el cuerpo del error de Google ni la clave', async () => {
    mockFetch({ error: { message: 'API key secret-key not valid' } }, 403);

    const error = await provider.search(query).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(BusinessProviderUnavailableError);
    expect((error as Error).message).not.toContain('secret-key');
    expect(String((error as Error).cause)).not.toContain('secret-key');
  });
});
