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

  it('sin API_KEYS, o vacía, no hay claves', () => {
    expect(loadEnv({}).API_KEYS).toEqual([]);
    expect(loadEnv({ API_KEYS: '  ' }).API_KEYS).toEqual([]);
  });

  it('separa API_KEYS por comas e ignora los huecos', () => {
    expect(loadEnv({ API_KEYS: ' primera-clave-123456 , segunda+clave/12345=,' }).API_KEYS).toEqual([
      'primera-clave-123456',
      'segunda+clave/12345=',
    ]);
  });

  it.each([
    ['corta', 'secreta'],
    ['con espacios', 'secreta con espacios dentro'],
    ['con caracteres no ASCII', 'secreta-con-eñe-0123456789'],
    ['una válida y otra corta', 'clave-valida-0123456789,secreta'],
  ])('rechaza una API_KEYS %s sin mostrarla', (_label, value) => {
    const load = () => loadEnv({ API_KEYS: value });

    expect(load).toThrow(/API_KEYS/);
    expect(load).not.toThrow(/secreta/);
  });

  it('rechaza una API_KEYS sin ninguna clave en vez de desactivar la autenticación', () => {
    expect(() => loadEnv({ API_KEYS: ' , ' })).toThrow(/API_KEYS/);
  });

  it('valida el formato de DUCKDB_MEMORY_LIMIT', () => {
    expect(loadEnv({ DUCKDB_MEMORY_LIMIT: '256MB' }).DUCKDB_MEMORY_LIMIT).toBe('256MB');
    expect(() => loadEnv({ DUCKDB_MEMORY_LIMIT: '256' })).toThrow(/DUCKDB_MEMORY_LIMIT/);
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
