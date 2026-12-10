import { describe, expect, it } from 'vitest';
import { InMemoryCache } from '../src/infrastructure/cache/in-memory-cache.js';
import { loadEnv } from '../src/infrastructure/config/env.js';

describe('loadEnv', () => {
  it('usa OpenStreetMap por defecto, también con variables vacías', () => {
    expect(loadEnv({}).BUSINESS_PROVIDER).toBe('osm');
    expect(loadEnv({ BUSINESS_PROVIDER: '', GOOGLE_PLACES_API_KEY: '' }).BUSINESS_PROVIDER).toBe('osm');
  });

  it('usa Google si hay clave, salvo que se fuerce OSM', () => {
    expect(loadEnv({ GOOGLE_PLACES_API_KEY: 'k' }).BUSINESS_PROVIDER).toBe('google');
    expect(loadEnv({ GOOGLE_PLACES_API_KEY: 'k', BUSINESS_PROVIDER: 'osm' }).BUSINESS_PROVIDER).toBe('osm');
  });

  it('elige Geoapify si solo está su clave, y Google tiene prioridad', () => {
    expect(loadEnv({ GEOAPIFY_API_KEY: 'g' }).BUSINESS_PROVIDER).toBe('geoapify');
    expect(loadEnv({ GEOAPIFY_API_KEY: 'g', GOOGLE_PLACES_API_KEY: 'k' }).BUSINESS_PROVIDER).toBe('google');
    expect(loadEnv({ GEOAPIFY_API_KEY: 'g', BUSINESS_PROVIDER: 'osm' }).BUSINESS_PROVIDER).toBe('osm');
  });

  it('falla con un mensaje claro si se pide Geoapify sin clave', () => {
    expect(() => loadEnv({ BUSINESS_PROVIDER: 'geoapify' })).toThrow(/GEOAPIFY_API_KEY.*obligatoria/);
  });

  it('rechaza una clave con caracteres no válidos sin mostrarla', () => {
    const load = () => loadEnv({ GEOAPIFY_API_KEY: 'secret\nkey' });

    expect(load).toThrow(/GEOAPIFY_API_KEY/);
    expect(load).not.toThrow(/secret/);
  });

  it('falla con un mensaje claro si se pide Google sin clave', () => {
    expect(() => loadEnv({ BUSINESS_PROVIDER: 'google' })).toThrow(/GOOGLE_PLACES_API_KEY.*obligatoria/);
  });

  it('rechaza valores no válidos', () => {
    expect(() => loadEnv({ PORT: 'abc' })).toThrow(/PORT/);
  });
});

describe('InMemoryCache', () => {
  it('caduca las entradas', () => {
    let now = 0;
    const cache = new InMemoryCache(10, () => now);
    cache.set('a', 1, 100);

    expect(cache.get('a')).toBe(1);
    now = 100;
    expect(cache.get('a')).toBeUndefined();
  });

  it('expulsa la entrada usada hace más tiempo al llenarse', () => {
    const cache = new InMemoryCache(2);
    cache.set('a', 1, 1000);
    cache.set('b', 2, 1000);
    cache.get('a');
    cache.set('c', 3, 1000);

    expect(cache.get('a')).toBe(1);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
  });
});
