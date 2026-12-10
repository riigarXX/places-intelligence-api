import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BusinessProvider } from '../src/application/ports/business-provider.js';
import { FindNearbyBusinesses } from '../src/application/use-cases/find-nearby-businesses.js';
import { createContainer } from '../src/container.js';
import { ConfigurationError, loadEnv } from '../src/infrastructure/config/env.js';
import { createLogger } from '../src/infrastructure/logging/logger.js';
import { CoverageFallbackProvider } from '../src/infrastructure/providers/coverage-fallback-provider.js';
import { OvertureBusinessProvider } from '../src/infrastructure/providers/overture/overture-business-provider.js';
import { hasOvertureData, loadDatasets } from '../src/infrastructure/providers/overture/overture-dataset.js';
import { downloadArea } from '../src/infrastructure/providers/overture/overture-downloader.js';
import { candidate, CENTER } from './helpers.js';

const BBOX = { minLng: -3.8, minLat: 40.3, maxLng: -3.6, maxLat: 40.5 };

interface PlaceFixture {
  id: string;
  metersNorth: number;
  name?: string;
  hierarchy?: string[] | null;
  basicCategory?: string;
  confidence?: number;
  status?: string;
  websites?: string[];
  socials?: string[];
  phones?: string[];
  emails?: string[];
  address?: { freeform: string; locality: string; postcode: string };
  brand?: { name: string; wikidata: string };
}

const CAFE = ['food_and_drink', 'non_alcoholic_beverage_venue', 'coffee_shop'];

const PLACES: PlaceFixture[] = [
  {
    id: 'full',
    metersNorth: 100,
    name: "O'Brien Café",
    hierarchy: CAFE,
    websites: ['https://instagram.com/obrien', 'www.obrien.example.com'],
    socials: ['https://www.facebook.com/123'],
    phones: ['+34910000000'],
    emails: ['hola@obrien.example.com'],
    address: { freeform: 'Calle Mayor, 1', locality: 'Madrid', postcode: '28013' },
    brand: { name: "O'Brien", wikidata: 'Q42' },
  },
  { id: 'social-only', metersNorth: 20, hierarchy: CAFE, websites: ['https://www.instagram.com/solo'] },
  {
    id: 'bakery',
    metersNorth: 50,
    hierarchy: ['food_and_drink', 'casual_eatery', 'bakery'],
    websites: ['https://pan.example.com/'],
  },
  { id: 'far-web', metersNorth: 400, hierarchy: CAFE, websites: ['https://far.example.com/'] },
  { id: 'basic-only', metersNorth: 60, hierarchy: null, basicCategory: 'bakery' },
  { id: 'low-confidence', metersNorth: 10, hierarchy: CAFE, confidence: 0.4 },
  { id: 'closed', metersNorth: 11, hierarchy: CAFE, status: 'permanently_closed' },
  { id: 'paused', metersNorth: 12, hierarchy: CAFE, status: 'temporarily_closed' },
  { id: 'not-a-business', metersNorth: 13, hierarchy: ['cultural_and_historic', 'memorial_site'] },
  { id: 'atm', metersNorth: 14, hierarchy: ['services_and_business', 'financial_service', 'atm'] },
  { id: 'unnamed', metersNorth: 15, name: '', hierarchy: CAFE },
  { id: 'outside-area', metersNorth: 40_000, hierarchy: CAFE },
  // Direcciones sin geocodificar, apiladas en el centro de la ciudad.
  ...Array.from({ length: 5 }, (_, index) => ({
    id: `centroid-${index}`,
    metersNorth: 1,
    hierarchy: CAFE,
    address: { freeform: `Calle ${index}`, locality: 'Madrid', postcode: `2800${index}` },
  })),
  // Locales de un centro comercial: comparten coordenada y código postal.
  ...Array.from({ length: 5 }, (_, index) => ({
    id: `mall-${index}`,
    metersNorth: 450,
    hierarchy: ['shopping', 'shopping_mall'],
    address: { freeform: 'Centro Comercial', locality: 'Madrid', postcode: '28001' },
  })),
];

function toRaw(place: PlaceFixture) {
  const lat = CENTER.lat + place.metersNorth / 111_195;
  return {
    id: place.id,
    names: { primary: place.name ?? `Negocio ${place.id}` },
    taxonomy: place.hierarchy ? { primary: place.hierarchy.at(-1), hierarchy: place.hierarchy } : null,
    basic_category: place.basicCategory ?? null,
    confidence: place.confidence ?? 0.9,
    operating_status: place.status ?? null,
    websites: place.websites ?? null,
    socials: place.socials ?? null,
    phones: place.phones ?? null,
    emails: place.emails ?? null,
    addresses: place.address ? [place.address] : null,
    brand: place.brand ? { wikidata: place.brand.wikidata, names: { primary: place.brand.name } } : null,
    bbox: { xmin: CENTER.lng, xmax: CENTER.lng, ymin: lat, ymax: lat },
  };
}

/** Genera un parquet con el mismo esquema que Overture Places. */
async function writeSource(file: string): Promise<void> {
  const json = `${file}.json`;
  await writeFile(json, PLACES.map((place) => JSON.stringify(toRaw(place))).join('\n'));
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  const path = (value: string) => value.replaceAll('\\', '/');
  await connection.run(`COPY (
    SELECT * FROM read_json('${path(json)}', format = 'newline_delimited', columns = {
      id: 'VARCHAR',
      names: 'STRUCT("primary" VARCHAR)',
      taxonomy: 'STRUCT("primary" VARCHAR, hierarchy VARCHAR[])',
      basic_category: 'VARCHAR',
      confidence: 'DOUBLE',
      operating_status: 'VARCHAR',
      websites: 'VARCHAR[]',
      socials: 'VARCHAR[]',
      phones: 'VARCHAR[]',
      emails: 'VARCHAR[]',
      addresses: 'STRUCT(freeform VARCHAR, locality VARCHAR, postcode VARCHAR)[]',
      brand: 'STRUCT(wikidata VARCHAR, names STRUCT("primary" VARCHAR))',
      bbox: 'STRUCT(xmin DOUBLE, xmax DOUBLE, ymin DOUBLE, ymax DOUBLE)'
    })
  ) TO '${path(file)}' (FORMAT parquet)`);
  connection.closeSync();
  instance.closeSync();
}

let workspace: string;
let source: string;
let directory: string;
let database: DuckDBInstance;
let provider: OvertureBusinessProvider;

const download = (overrides: Partial<Parameters<typeof downloadArea>[0]> = {}) =>
  downloadArea({ area: 'test', bbox: BBOX, release: '2026-11-18.0', directory, source, ...overrides });

beforeAll(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'overture-test-'));
  source = join(workspace, 'source.parquet');
  directory = join(workspace, 'data');
  await writeSource(source);
  await download();

  database = await DuckDBInstance.create(':memory:');
  const connection = await database.connect();
  const datasets = await loadDatasets(connection, directory);
  connection.closeSync();
  provider = new OvertureBusinessProvider(database, datasets, 0.7);
});

afterAll(async () => {
  database.closeSync();
  await rm(workspace, { recursive: true, force: true });
});

const query = { center: CENTER, radiusMeters: 500 };
const ids = (businesses: { id: string }[]) => businesses.map((business) => business.id.replace('overture:', ''));

describe('descarga de Overture', () => {
  it('guarda un único fichero con la cobertura dentro y sin restos temporales', async () => {
    const connection = await database.connect();
    const [dataset] = await loadDatasets(connection, directory);
    connection.closeSync();

    expect(await readdir(directory)).toEqual(['test.parquet']);
    expect(dataset).toMatchObject({ area: 'test', release: '2026-11-18.0', bbox: BBOX });
    expect(hasOvertureData(directory)).toBe(true);
    expect(hasOvertureData(join(workspace, 'nada'))).toBe(false);
  });

  it('si falla, conserva los datos anteriores y no deja ficheros a medias', async () => {
    await expect(download({ source: join(workspace, 'no-existe.parquet') })).rejects.toThrow();
    await expect(download({ bbox: { minLng: 10, minLat: 10, maxLng: 11, maxLat: 11 } })).rejects.toThrow(
      /ningún negocio/,
    );

    expect(await readdir(directory)).toEqual(['test.parquet']);
    expect(await provider.count(query)).toBeGreaterThan(0);
  });

  it('rechaza nombres de zona que no sirven como nombre de fichero', async () => {
    await expect(download({ area: '../fuera' })).rejects.toThrow(/no válido/);
  });
});

describe('OvertureBusinessProvider', () => {
  it('ordena por distancia y excluye cerrados, poco fiables, sin nombre y lo que no es un negocio', async () => {
    expect(ids(await provider.search({ ...query, radiusMeters: 420 }))).toEqual([
      'social-only',
      'bakery',
      'basic-only',
      'full',
      'far-web',
    ]);
    expect(await provider.count({ ...query, radiusMeters: 420 })).toBe(5);
  });

  it('descarta las coordenadas de relleno, pero no los locales de un centro comercial', async () => {
    const found = ids(await provider.search(query));

    expect(found.filter((id) => id.startsWith('centroid'))).toEqual([]);
    expect(found.filter((id) => id.startsWith('mall'))).toHaveLength(5);
  });

  it('respeta el radio real', async () => {
    expect(ids(await provider.search({ ...query, radiusMeters: 55 }))).toEqual(['social-only', 'bakery']);
  });

  it('mapea todos los campos', async () => {
    const businesses = await provider.search({ ...query, category: 'cafe', hasWebsite: true, limit: 1 });

    expect(businesses).toEqual([
      {
        id: 'overture:full',
        name: "O'Brien Café",
        category: 'cafe',
        coordinates: { lat: expect.closeTo(CENTER.lat + 100 / 111_195, 6), lng: CENTER.lng },
        address: 'Calle Mayor, 1, 28013 Madrid',
        phone: '+34910000000',
        email: 'hola@obrien.example.com',
        website: { available: true, url: 'https://www.obrien.example.com/' },
        openingHours: null,
        rating: null,
        socialMedia: {
          facebook: 'https://www.facebook.com/123',
          instagram: 'https://instagram.com/obrien',
          twitter: null,
          tiktok: null,
          youtube: null,
          linkedin: null,
        },
        wheelchairAccessible: null,
        brand: "O'Brien",
        mapUrl: expect.stringMatching(/^https:\/\/www\.openstreetmap\.org\/\?mlat=40\.41\d+&mlon=-3\.7038#map=19/),
        employeesAtLocation: null,
        organizationIds: ['Q42'],
      },
    ]);
  });

  it('un perfil de red social no cuenta como página web', async () => {
    const [business] = await provider.search({ ...query, hasWebsite: false, limit: 1 });

    expect(business).toMatchObject({
      id: 'overture:social-only',
      website: { available: false, url: null },
      socialMedia: { instagram: 'https://www.instagram.com/solo' },
    });
  });

  it('filtra por web antes de aplicar el límite', async () => {
    const filtered = { ...query, hasWebsite: true };

    expect(ids(await provider.search({ ...filtered, limit: 2 }))).toEqual(['bakery', 'full']);
    expect(await provider.count({ ...filtered, limit: 2 })).toBe(3);
  });

  it('filtra por categoría, usando basic_category si no hay taxonomía', async () => {
    expect(ids(await provider.search({ ...query, category: 'bakery' }))).toEqual(['bakery', 'basic-only']);
  });

  it('aplica la confianza mínima configurada', async () => {
    const connection = await database.connect();
    const lenient = new OvertureBusinessProvider(database, await loadDatasets(connection, directory), 0.3);
    connection.closeSync();

    expect(ids(await lenient.search({ ...query, limit: 1 }))).toEqual(['low-confidence']);
  });

  it('solo cubre búsquedas cuyo círculo cabe entero en la zona descargada', () => {
    expect(provider.covers(query)).toBe(true);
    expect(provider.covers({ center: { lat: 41.38, lng: 2.17 }, radiusMeters: 100 })).toBe(false);
    expect(provider.covers({ center: { lat: BBOX.maxLat - 0.001, lng: -3.7 }, radiusMeters: 500 })).toBe(false);
  });
});

describe('proveedor de respaldo', () => {
  const fallback: BusinessProvider = {
    name: 'osm',
    attribution: 'respaldo',
    search: async () => [candidate('remote', 0, { coordinates: { lat: 41.38, lng: 2.17 } })],
  };

  const useCase = () =>
    new FindNearbyBusinesses({
      businessProvider: new CoverageFallbackProvider(provider, fallback),
      geocoder: { geocode: vi.fn() },
      employeeDataProvider: { findEmployeeCounts: async () => new Map([['Q42', 900]]) },
    });

  it('dentro de la zona responde Overture, con el total real y los empleados de la marca', async () => {
    const result = await useCase().execute({ location: { coordinates: CENTER }, radiusMeters: 500, limit: 4 });

    expect(result).toMatchObject({ provider: 'overture', total: 10 });
    expect(result.attribution).toContain('Overture Maps Foundation');
    expect(result.businesses).toHaveLength(4);
    expect(result.businesses[3]?.employees).toEqual({
      known: true,
      count: 900,
      scope: 'organization',
      source: 'wikidata',
    });
  });

  it('fuera de la zona responde el respaldo y meta lo refleja', async () => {
    const result = await useCase().execute({
      location: { coordinates: { lat: 41.38, lng: 2.17 } },
      radiusMeters: 500,
      limit: 4,
    });

    expect(result).toMatchObject({ provider: 'osm', attribution: 'respaldo', total: 1 });
  });
});

describe('selección del proveedor Overture', () => {
  it('se elige automáticamente si hay datos, salvo que haya clave de Google', () => {
    const withData = () => true;

    expect(loadEnv({}, withData).BUSINESS_PROVIDER).toBe('overture');
    expect(loadEnv({ GEOAPIFY_API_KEY: 'g' }, withData).BUSINESS_PROVIDER).toBe('overture');
    expect(loadEnv({ GOOGLE_PLACES_API_KEY: 'k' }, withData).BUSINESS_PROVIDER).toBe('google');
    expect(loadEnv({ BUSINESS_PROVIDER: 'osm' }, withData).BUSINESS_PROVIDER).toBe('osm');
  });

  it('arranca con los datos descargados', async () => {
    const env = loadEnv({ OVERTURE_DATA_DIR: directory }, hasOvertureData);

    await expect(createContainer(env, createLogger('silent'))).resolves.toMatchObject({ providerName: 'overture' });
  });

  it('sin datos falla indicando el comando de descarga', async () => {
    const env = loadEnv({ BUSINESS_PROVIDER: 'overture', OVERTURE_DATA_DIR: join(workspace, 'vacio') });
    const start = createContainer(env, createLogger('silent'));

    await expect(start).rejects.toBeInstanceOf(ConfigurationError);
    await expect(start).rejects.toThrow(/npm run data:download -- madrid/);
  });
});
