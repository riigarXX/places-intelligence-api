import { describe, expect, it, vi } from 'vitest';
import { FindNearbyBusinesses } from '../src/application/use-cases/find-nearby-businesses.js';
import { BusinessProviderUnavailableError, ProviderTimeoutError } from '../src/domain/errors.js';
import { InMemoryCache } from '../src/infrastructure/cache/in-memory-cache.js';
import { GeoapifyBusinessProvider } from '../src/infrastructure/providers/geoapify/geoapify-business-provider.js';
import {
  categoryFromGeoapify,
  geoapifyCategoriesFor,
} from '../src/infrastructure/providers/geoapify/geoapify-categories.js';
import { CENTER, mockFetch } from './helpers.js';

const createProvider = () =>
  new GeoapifyBusinessProvider(
    {
      apiKey: 'secret-key',
      url: 'https://geoapify.test/v2/places',
      userAgent: 'test-agent',
      timeoutMs: 5000,
      cacheTtlMs: 60_000,
      maxResults: 100,
    },
    new InMemoryCache(10),
  );

const query = { center: CENTER, radiusMeters: 300 };

/** Forma tomada del ejemplo de respuesta de la especificación oficial de Places API. */
const store = {
  type: 'Feature',
  properties: {
    name: 'Dollar General',
    lat: 40.417,
    lon: -3.704,
    street: 'Summer Avenue',
    address_line2: '4111 Summer Avenue, Memphis, TN 38122, United States of America',
    categories: ['commercial', 'commercial.discount_store'],
    datasource: {
      sourcename: 'openstreetmap',
      raw: {
        name: 'Dollar General',
        shop: 'variety_store',
        osm_id: 4944605516,
        osm_type: 'n',
        'addr:postcode': 38122,
        employees: 12,
        email: 'store@example.com',
        wheelchair: 'yes',
        'contact:facebook': 'dollargeneral',
      },
    },
    website: 'https://www.dollargeneral.com/',
    opening_hours: 'Mo-Su 8:00-22:00',
    brand: 'Dollar General',
    brand_details: { wikidata: 'Q145168' },
    contact: { phone: '+1-901-452-1618' },
    place_id: '51d229d9',
  },
};

const bare = {
  type: 'Feature',
  properties: { name: 'Sin datos', lat: 40.417, lon: -3.704, categories: ['catering', 'catering.cafe'], place_id: 'abc' },
};

describe('GeoapifyBusinessProvider', () => {
  it('traduce un lugar combinando los campos normalizados y las etiquetas de OSM', async () => {
    mockFetch({ type: 'FeatureCollection', features: [store] });

    const [business] = await createProvider().search(query);

    expect(business).toEqual({
      id: 'geoapify:51d229d9',
      name: 'Dollar General',
      category: 'shop',
      coordinates: { lat: 40.417, lng: -3.704 },
      address: '4111 Summer Avenue, Memphis, TN 38122, United States of America',
      phone: '+1-901-452-1618',
      email: 'store@example.com',
      website: { available: true, url: 'https://www.dollargeneral.com/' },
      openingHours: 'Mo-Su 8:00-22:00',
      rating: null,
      socialMedia: {
        facebook: 'https://www.facebook.com/dollargeneral',
        instagram: null,
        twitter: null,
        tiktok: null,
        youtube: null,
        linkedin: null,
      },
      wheelchairAccessible: true,
      brand: 'Dollar General',
      mapUrl: 'https://www.openstreetmap.org/node/4944605516',
      employeesAtLocation: 12,
      organizationIds: ['Q145168'],
    });
  });

  it('deja en null lo desconocido y descarta los lugares sin nombre', async () => {
    mockFetch({ features: [bare, { ...bare, properties: { ...bare.properties, name: undefined, place_id: 'x' } }] });

    const businesses = await createProvider().search(query);

    expect(businesses).toHaveLength(1);
    expect(businesses[0]).toMatchObject({
      id: 'geoapify:abc',
      category: 'cafe',
      address: null,
      phone: null,
      email: null,
      website: { available: false, url: null },
      organizationIds: [],
      mapUrl: 'https://www.openstreetmap.org/?mlat=40.417&mlon=-3.704#map=19/40.417/-3.704',
    });
  });

  it('pide por cercanía dentro del radio, con la clave solo en una cabecera, y cachea', async () => {
    const fetchMock = mockFetch({ features: [] });
    const provider = createProvider();

    await provider.search({ ...query, category: 'pharmacy' });
    await provider.search({ ...query, category: 'pharmacy' });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [requested, init] = fetchMock.mock.calls[0]!;
    const url = new URL(String(requested));
    expect(url.href).not.toContain('secret-key');
    expect(init?.headers).toMatchObject({ 'x-api-key': 'secret-key', 'User-Agent': 'test-agent' });
    expect(Object.fromEntries(url.searchParams)).toEqual({
      categories: 'healthcare.pharmacy,commercial.health_and_beauty.pharmacy,commercial.chemist',
      conditions: 'named',
      filter: 'circle:-3.7038,40.4168,300',
      bias: 'proximity:-3.7038,40.4168',
      limit: '100',
    });
  });

  it('permite filtrar por web antes de aplicar el límite', async () => {
    const withoutWebsite = (index: number) => ({
      ...bare,
      properties: { ...bare.properties, place_id: `no-${index}` },
    });
    mockFetch({ features: [...Array.from({ length: 30 }, (_, index) => withoutWebsite(index)), store] });
    const useCase = new FindNearbyBusinesses({
      businessProvider: createProvider(),
      geocoder: { geocode: vi.fn() },
      employeeDataProvider: { findEmployeeCounts: async () => new Map() },
    });

    const result = await useCase.execute({
      location: { coordinates: CENTER },
      radiusMeters: 300,
      hasWebsite: true,
      limit: 1,
    });

    expect(result.businesses.map((business) => business.id)).toEqual(['geoapify:51d229d9']);
    expect(result.provider).toBe('geoapify');
  });

  it.each([
    [400, BusinessProviderUnavailableError],
    [401, BusinessProviderUnavailableError],
    [403, BusinessProviderUnavailableError],
    [429, BusinessProviderUnavailableError],
    [500, BusinessProviderUnavailableError],
    [503, BusinessProviderUnavailableError],
    [504, ProviderTimeoutError],
  ])('convierte el HTTP %i sin filtrar la clave', async (status, errorClass) => {
    mockFetch({ message: 'Invalid apiKey secret-key' }, status);

    const error = await createProvider()
      .search(query)
      .catch((caught: unknown) => caught as Error);

    expect(error).toBeInstanceOf(errorClass);
    const { message, stack, cause } = error as Error;
    expect(`${message} ${stack} ${String(cause)} ${JSON.stringify(cause)}`).not.toContain('secret-key');
  });

  it('convierte un timeout en ProviderTimeoutError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('timeout', 'TimeoutError')));

    await expect(createProvider().search(query)).rejects.toBeInstanceOf(ProviderTimeoutError);
  });

  it('rechaza una respuesta con formato inesperado', async () => {
    mockFetch({ unexpected: true });

    await expect(createProvider().search(query)).rejects.toBeInstanceOf(BusinessProviderUnavailableError);
  });
});

describe('categorías de Geoapify', () => {
  it.each([
    [['catering', 'catering.restaurant', 'catering.restaurant.pizza'], 'restaurant'],
    [['building', 'commercial', 'commercial.food_and_drink', 'commercial.food_and_drink.bakery'], 'bakery'],
    [['commercial', 'commercial.supermarket'], 'supermarket'],
    [['commercial', 'commercial.erotic'], 'shop'],
    [['office', 'office.lawyer'], 'office'],
    [['building'], 'other'],
  ])('clasifica %j como %s', (categories, expected) => {
    expect(categoryFromGeoapify(categories)).toBe(expected);
  });

  it('no supera las 100 categorías por petición que admite la API', () => {
    expect(geoapifyCategoriesFor().length).toBeLessThanOrEqual(100);
  });
});
