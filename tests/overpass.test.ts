import { afterEach, describe, expect, it, vi } from 'vitest';
import { BusinessProviderUnavailableError, ProviderTimeoutError } from '../src/domain/errors.js';
import { InMemoryCache } from '../src/infrastructure/cache/in-memory-cache.js';
import { OverpassBusinessProvider } from '../src/infrastructure/providers/overpass/overpass-business-provider.js';
import { CENTER, mockFetch } from './helpers.js';

const createProvider = ({ timeoutMs = 30_000, sleep = async (_ms: number) => {} } = {}) =>
  new OverpassBusinessProvider(
    { url: 'https://overpass.test/api', userAgent: 'test-agent', timeoutMs, cacheTtlMs: 60_000, sleep },
    new InMemoryCache(10),
  );

const query = { center: CENTER, radiusMeters: 300 };

describe('OverpassBusinessProvider', () => {
  it('traduce las etiquetas de OSM a un negocio', async () => {
    mockFetch({
      elements: [
        {
          type: 'node',
          id: 1,
          lat: 40.417,
          lon: -3.704,
          tags: {
            name: 'Café Central',
            amenity: 'cafe',
            'addr:street': 'Calle Mayor',
            'addr:housenumber': '1',
            'addr:postcode': '28013',
            'addr:city': 'Madrid',
            'contact:phone': '+34 910 000 000',
            'contact:email': 'info@example.com',
            'contact:website': 'www.example.com',
            'contact:instagram': '@cafecentral',
            opening_hours: 'Mo-Su 08:00-22:00',
            wheelchair: 'yes',
            brand: 'Central',
            'brand:wikidata': 'Q42',
            employees: '7',
          },
        },
      ],
    });

    const [business] = await createProvider().search(query);

    expect(business).toEqual({
      id: 'osm:node/1',
      name: 'Café Central',
      category: 'cafe',
      coordinates: { lat: 40.417, lng: -3.704 },
      address: 'Calle Mayor 1, 28013 Madrid',
      phone: '+34 910 000 000',
      email: 'info@example.com',
      website: { available: true, url: 'https://www.example.com/' },
      openingHours: 'Mo-Su 08:00-22:00',
      rating: null,
      socialMedia: {
        facebook: null,
        instagram: 'https://www.instagram.com/cafecentral',
        twitter: null,
        tiktok: null,
        youtube: null,
        linkedin: null,
      },
      wheelchairAccessible: true,
      brand: 'Central',
      mapUrl: 'https://www.openstreetmap.org/node/1',
      employeesAtLocation: 7,
      organizationIds: ['Q42'],
    });
  });

  it('usa el centro de los polígonos, deja en null lo desconocido y descarta lo que no sirve', async () => {
    mockFetch({
      elements: [
        {
          type: 'way',
          id: 2,
          center: { lat: 40.417, lon: -3.704 },
          tags: { name: 'Súper', shop: 'supermarket', employees: '10-20', website: 'javascript:alert(1)' },
        },
        { type: 'node', id: 3, lat: 40.417, lon: -3.704, tags: { shop: 'bakery' } },
        { type: 'node', id: 4, lat: 40.417, lon: -3.704, tags: { name: 'Local vacío', shop: 'vacant' } },
      ],
    });

    const businesses = await createProvider().search(query);

    expect(businesses).toHaveLength(1);
    expect(businesses[0]).toMatchObject({
      id: 'osm:way/2',
      category: 'supermarket',
      address: null,
      phone: null,
      website: { available: false, url: null },
      socialMedia: null,
      wheelchairAccessible: null,
      employeesAtLocation: null,
      organizationIds: [],
    });
  });

  it('envía User-Agent y una consulta acotada a la categoría, y cachea el resultado', async () => {
    const fetchMock = mockFetch({ elements: [] });
    const provider = createProvider();

    await provider.search({ ...query, category: 'pharmacy' });
    await provider.search({ ...query, category: 'pharmacy' });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init?.headers).toMatchObject({ 'User-Agent': 'test-agent' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const sent = new URLSearchParams(String(init?.body)).get('data');
    expect(sent).toContain('nwr["amenity"~"^(pharmacy)$"]["name"](around:300,40.4168,-3.7038);');
    expect(sent).not.toContain('["office"]');
  });

  it.each([
    [429, BusinessProviderUnavailableError],
    [500, BusinessProviderUnavailableError],
    [504, ProviderTimeoutError],
  ])('convierte el HTTP %i en el error adecuado', async (status, errorClass) => {
    mockFetch({}, status);

    await expect(createProvider().search(query)).rejects.toBeInstanceOf(errorClass);
  });

  it.each([
    ['runtime error: Query timed out in "query" at line 3', ProviderTimeoutError],
    ['runtime error: Query run out of memory', BusinessProviderUnavailableError],
  ])('trata como fallo una respuesta 200 con remark "%s"', async (remark, errorClass) => {
    mockFetch({ elements: [], remark });

    await expect(createProvider().search(query)).rejects.toBeInstanceOf(errorClass);
  });

  it('convierte un timeout de red en ProviderTimeoutError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('timeout', 'TimeoutError')));

    await expect(createProvider().search(query)).rejects.toBeInstanceOf(ProviderTimeoutError);
  });

  it.each([
    ['un fallo de red', () => vi.fn().mockRejectedValue(new TypeError('fetch failed'))],
    ['una respuesta que no es JSON', () => vi.fn(async () => new Response('<html>busy</html>'))],
  ])('convierte %s en BusinessProviderUnavailableError', async (_label, createFetch) => {
    vi.stubGlobal('fetch', createFetch());

    await expect(createProvider().search(query)).rejects.toBeInstanceOf(BusinessProviderUnavailableError);
  });
});

describe('OverpassBusinessProvider: reintentos', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const ok = () => new Response(JSON.stringify({ elements: [] }));
  const failure = (status: number, headers: Record<string, string> = {}) => () =>
    new Response('busy', { status, headers });

  /** Responde en orden con cada respuesta y repite la última. */
  function respondInOrder(...responses: (() => Response)[]) {
    let call = 0;
    const mock = vi.fn<typeof fetch>(async () => responses[Math.min(call++, responses.length - 1)]!());
    vi.stubGlobal('fetch', mock);
    return mock;
  }

  /** Reloj simulado: cada espera lo adelanta sin consumir tiempo real. */
  function fakeSleep() {
    vi.useFakeTimers({ toFake: ['Date'] });
    return vi.fn(async (ms: number) => {
      vi.setSystemTime(Date.now() + ms);
    });
  }

  it.each([429, 502, 503, 504])('reintenta tras un HTTP %i y devuelve el resultado', async (status) => {
    const fetchMock = respondInOrder(failure(status), ok);
    const sleep = fakeSleep();

    await expect(createProvider({ sleep }).search(query)).resolves.toEqual([]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledExactlyOnceWith(1000);
  });

  it.each([
    [502, BusinessProviderUnavailableError],
    [504, ProviderTimeoutError],
  ])('se rinde tras 3 reintentos de HTTP %i y conserva el error', async (status, errorClass) => {
    const fetchMock = respondInOrder(failure(status));
    const sleep = fakeSleep();

    await expect(createProvider({ sleep }).search(query)).rejects.toBeInstanceOf(errorClass);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls).toEqual([[1000], [2000], [4000]]);
  });

  it.each([400, 403, 408, 500])('no reintenta un HTTP %i', async (status) => {
    const fetchMock = respondInOrder(failure(status));

    await expect(createProvider().search(query)).rejects.toThrow();

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([
    ['un timeout propio', new DOMException('timeout', 'TimeoutError')],
    ['un fallo de red', new TypeError('fetch failed')],
  ])('no reintenta %s', async (_label, error) => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(error);
    vi.stubGlobal('fetch', fetchMock);

    await expect(createProvider().search(query)).rejects.toThrow();

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('respeta un Retry-After razonable', async () => {
    respondInOrder(failure(429, { 'Retry-After': '5' }), ok);
    const sleep = fakeSleep();

    await createProvider({ sleep }).search(query);

    expect(sleep).toHaveBeenCalledExactlyOnceWith(5000);
  });

  it('no reintenta si Retry-After pide esperar demasiado', async () => {
    const fetchMock = respondInOrder(failure(429, { 'Retry-After': '120' }));

    await expect(createProvider().search(query)).rejects.toBeInstanceOf(BusinessProviderUnavailableError);

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('no supera el tiempo total configurado', async () => {
    const fetchMock = respondInOrder(failure(502));
    const sleep = fakeSleep();

    await expect(createProvider({ timeoutMs: 5000, sleep }).search(query)).rejects.toBeInstanceOf(
      BusinessProviderUnavailableError,
    );

    // Caben las esperas de 1 s y 2 s; la de 4 s excedería los 5 s.
    expect(sleep.mock.calls).toEqual([[1000], [2000]]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
