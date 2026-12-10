import { describe, expect, it, vi } from 'vitest';
import { GeocodingProviderUnavailableError } from '../src/domain/errors.js';
import { InMemoryCache } from '../src/infrastructure/cache/in-memory-cache.js';
import { NominatimGeocoder } from '../src/infrastructure/providers/nominatim/nominatim-geocoder.js';

const createGeocoder = (minIntervalMs = 0) =>
  new NominatimGeocoder(
    { url: 'https://nominatim.test', userAgent: 'test-agent', timeoutMs: 5000, cacheTtlMs: 60_000, minIntervalMs },
    new InMemoryCache(100),
  );

const sol = [{ lat: '40.4169', lon: '-3.7035', display_name: 'Puerta del Sol, Madrid' }];
const respondWith = (body: unknown) => {
  const mock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body)));
  vi.stubGlobal('fetch', mock);
  return mock;
};

describe('NominatimGeocoder', () => {
  it('devuelve las coordenadas y reutiliza la caché', async () => {
    const fetchMock = respondWith(sol);
    const geocoder = createGeocoder();

    const first = await geocoder.geocode('Puerta del Sol');
    await geocoder.geocode('  puerta   del sol ');

    expect(first).toEqual({ coordinates: { lat: 40.4169, lng: -3.7035 }, displayName: 'Puerta del Sol, Madrid' });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]![0])).toContain('https://nominatim.test/search?q=Puerta+del+Sol');
  });

  it('devuelve null si no hay resultados', async () => {
    respondWith([]);

    expect(await createGeocoder().geocode('sitio inexistente')).toBeNull();
  });

  it('separa las peticiones al menos el intervalo configurado', async () => {
    const startedAt: number[] = [];
    vi.stubGlobal('fetch', vi.fn(async () => {
      startedAt.push(performance.now());
      return new Response('[]');
    }));
    const geocoder = createGeocoder(80);

    await Promise.all([geocoder.geocode('uno'), geocoder.geocode('dos'), geocoder.geocode('tres')]);

    expect(startedAt).toHaveLength(3);
    // Margen por la resolución de los temporizadores.
    expect(startedAt[1]! - startedAt[0]!).toBeGreaterThanOrEqual(70);
    expect(startedAt[2]! - startedAt[1]!).toBeGreaterThanOrEqual(70);
  });

  it('convierte un error del servicio en GeocodingProviderUnavailableError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));

    await expect(createGeocoder().geocode('Sol')).rejects.toBeInstanceOf(GeocodingProviderUnavailableError);
  });
});
