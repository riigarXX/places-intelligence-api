import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../src/container.js';
import type { DnsLookup } from '../src/infrastructure/dns/node-dns-lookup.js';
import { loadEnv } from '../src/infrastructure/config/env.js';
import { createApp } from '../src/infrastructure/http/app.js';
import { nationalResponseSchema, problemSchema } from '../src/infrastructure/http/schemas/responses.js';
import { createLogger } from '../src/infrastructure/logging/logger.js';
import { hasOvertureData } from '../src/infrastructure/providers/overture/overture-dataset.js';
import { downloadNationalCompanies } from '../src/infrastructure/providers/overture/overture-national-downloader.js';
import { mockFetch } from './helpers.js';

const CAFE = ['food_and_drink', 'non_alcoholic_beverage_venue', 'coffee_shop'];
const BAKERY = ['food_and_drink', 'casual_eatery', 'bakery'];
const MADRID = { lat: 40.4168, lng: -3.7038 };
const ADDRESS = { freeform: 'Calle Mayor, 1', locality: 'Madrid', postcode: '28013', country: 'ES' };

/** Ficha completa; cada caso cambia lo que le interesa. */
function place(id: string, overrides: Record<string, unknown> = {}, position = MADRID) {
  return {
    id,
    names: { primary: `Empresa ${id}` },
    taxonomy: { primary: CAFE.at(-1), hierarchy: CAFE },
    basic_category: null,
    confidence: 0.9,
    operating_status: null,
    websites: [`https://${id}.example.com/`],
    socials: [`https://www.facebook.com/${id}`],
    phones: ['+34910000000'],
    emails: [`hola@${id}.example.com`],
    addresses: [ADDRESS],
    brand: null,
    bbox: { xmin: position.lng, xmax: position.lng, ymin: position.lat, ymax: position.lat },
    ...overrides,
  };
}

const PLACES = [
  place('full', {
    confidence: 0.99,
    websites: ['https://instagram.com/full', 'www.full.example.com/?utm_source=gmb'],
  }),
  place('canarias', { confidence: 0.98 }, { lat: 28.12, lng: -15.43 }),
  place('tie-b', { confidence: 0.95, taxonomy: { primary: 'bakery', hierarchy: BAKERY } }),
  place('tie-a', { confidence: 0.95 }),
  // La misma cadena escrita de varias formas.
  place('chain-1', { confidence: 0.8, websites: ['https://www.cadena.es/tiendas/1'] }),
  place('chain-2', { confidence: 0.94, websites: ['http://Cadena.es/tiendas/2'] }),
  place('chain-3', { confidence: 0.85, websites: ['cadena.es'] }),
  // Empresas distintas en dominios compartidos.
  place('google-a', { confidence: 0.93, websites: ['https://sites.google.com/view/panaderia-a/inicio'] }),
  place('google-b', { confidence: 0.92, websites: ['https://sites.google.com/view/panaderia-b'] }),
  place('google-a-bis', { confidence: 0.75, websites: ['https://sites.google.com/view/panaderia-a/contacto'] }),
  place('wix-a', { confidence: 0.91, websites: ['https://uno.wixsite.com/inicio'] }),
  place('wix-b', { confidence: 0.9, websites: ['https://dos.wixsite.com/inicio'] }),
  place('site-a', { confidence: 0.89, websites: ['https://uno.business.site/'] }),
  place('site-b', { confidence: 0.88, websites: ['https://dos.business.site/'] }),
  place('school-a', { confidence: 0.87, websites: ['https://agora.xtec.cat/escola-a/inici'] }),
  place('school-b', { confidence: 0.86, websites: ['https://agora.xtec.cat/escola-b'] }),
  place('unreliable', { confidence: 0.4 }),
  // Fichas a las que les falta algo.
  place('no-phone', { phones: null }),
  place('short-phone', { phones: ['012'] }),
  place('no-email', { emails: null }),
  place('bad-email', { emails: ['sin-arroba'] }),
  place('no-website', { websites: null }),
  place('social-website', { websites: ['https://www.facebook.com/solo'] }),
  place('whatsapp-website', { websites: ['https://wa.me/34600000000'] }),
  place('broken-website', { websites: ['https://a b.com'] }),
  place('no-social', { socials: null }),
  place('other-social', { socials: ['https://directorio.example.com/ficha'] }),
  place('no-address', { addresses: null }),
  place('no-street', { addresses: [{ ...ADDRESS, freeform: ' ' }] }),
  place('no-postcode', { addresses: [{ ...ADDRESS, postcode: null }] }),
  place('no-locality', { addresses: [{ ...ADDRESS, locality: null }] }),
  place('no-name', { names: { primary: ' ' } }),
  place('closed', { operating_status: 'permanently_closed' }),
  place('portugal', { addresses: [{ ...ADDRESS, country: 'PT' }] }, { lat: 38.72, lng: -9.14 }),
  place('outside-bbox', {}, { lat: 48.85, lng: 2.35 }),
];

const COMPLETE_IN_ORDER = [
  'full',
  'canarias',
  'tie-a',
  'tie-b',
  'chain-2',
  'google-a',
  'google-b',
  'wix-a',
  'wix-b',
  'site-a',
  'site-b',
  'school-a',
  'school-b',
];

async function writeSource(file: string): Promise<void> {
  const json = `${file}.json`;
  await writeFile(json, PLACES.map((item) => JSON.stringify(item)).join('\n'));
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
      addresses: 'STRUCT(freeform VARCHAR, locality VARCHAR, postcode VARCHAR, country VARCHAR)[]',
      brand: 'STRUCT(wikidata VARCHAR, names STRUCT("primary" VARCHAR))',
      bbox: 'STRUCT(xmin DOUBLE, xmax DOUBLE, ymin DOUBLE, ymax DOUBLE)'
    })
  ) TO '${path(file)}' (FORMAT parquet)`);
  connection.closeSync();
  instance.closeSync();
}

let workspace: string;
let directory: string;

beforeAll(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'national-test-'));
  directory = join(workspace, 'data');
  const source = join(workspace, 'source.parquet');
  await writeSource(source);
  await downloadNationalCompanies({ release: '2026-11-18.0', directory, source });
});

afterAll(async () => {
  // En Windows el motor puede tardar en soltar los ficheros.
  await rm(workspace, { recursive: true, force: true, maxRetries: 5 });
});

/** Solo `full` tiene un filtro de correo; el resto de dominios no tiene registros. */
const fakeDns: DnsLookup = async (name, type) =>
  name === 'example.com' && type === 'MX' ? ['mx1.example.pphosted.com'] : [];

async function startApp(dataDirectory: string, apiKeys: string[] = []) {
  const logger = createLogger('silent');
  const env = loadEnv({ BUSINESS_PROVIDER: 'osm', OVERTURE_DATA_DIR: dataDirectory });
  const { useCases, providerName } = await createContainer(env, logger, fakeDns);
  return createApp({
    useCases,
    providerName,
    logger,
    corsOrigin: '*',
    rateLimit: { windowMs: 60_000, max: 1000 },
    trustProxyHops: 0,
    apiKeys,
  });
}

const NATIONAL = '/api/v1/national';
const names = (body: { data: { name: string }[] }) =>
  body.data.map((company) => company.name.replace('Empresa ', ''));

describe('descarga nacional', () => {
  it('se guarda en una subcarpeta que la búsqueda por cercanía no lee', async () => {
    expect(await readdir(directory)).toEqual(['national']);
    expect(await readdir(join(directory, 'national'))).toEqual(['espana.parquet']);
    expect(hasOvertureData(directory)).toBe(false);
  });
});

describe(`GET ${NATIONAL}`, () => {
  it('devuelve solo fichas completas de España, una por web, de más a menos fiable', async () => {
    const response = await request(await startApp(directory)).get(NATIONAL);

    expect(response.status).toBe(200);
    const body = nationalResponseSchema.strict().parse(response.body);
    expect(names(body)).toEqual(COMPLETE_IN_ORDER);
    expect(body.data.map((company) => company.rank)).toEqual(COMPLETE_IN_ORDER.map((_, index) => index + 1));
    expect(body.meta).toMatchObject({ total: COMPLETE_IN_ORDER.length, returned: COMPLETE_IN_ORDER.length });
    expect(body.meta.attribution).toContain('Overture Maps Foundation');
  });

  it('devuelve todos los datos de cada empresa', async () => {
    const response = await request(await startApp(directory)).get(`${NATIONAL}?limit=1`);

    expect(response.body.data).toStrictEqual([
      {
        rank: 1,
        name: 'Empresa full',
        category: 'cafe',
        address: 'Calle Mayor, 1, 28013 Madrid',
        province: 'Madrid',
        phone: '+34910000000',
        email: 'hola@full.example.com',
        website: 'https://www.full.example.com/',
        socialMedia: { facebook: 'https://www.facebook.com/full', instagram: 'https://instagram.com/full' },
        coordinates: MADRID,
        cybersecurity: {
          status: 'detected',
          providers: [{ name: 'Proofpoint', type: 'email_security', evidence: 'MX mx1.example.pphosted.com' }],
        },
      },
    ]);
  });

  it('aplica categoría y límite, y el total cuenta todas las coincidencias', async () => {
    const app = await startApp(directory);

    const bakeries = await request(app).get(`${NATIONAL}?category=bakery`);
    const cafes = await request(app).get(`${NATIONAL}?category=cafe&limit=2`);

    expect(names(bakeries.body)).toEqual(['tie-b']);
    expect(bakeries.body.meta).toMatchObject({ total: 1, returned: 1 });
    expect(names(cafes.body)).toEqual(['full', 'canarias']);
    expect(cafes.body.meta).toMatchObject({ total: COMPLETE_IN_ORDER.length - 1, returned: 2 });
  });

  it('atiende peticiones simultáneas con filtros y límites distintos', async () => {
    const app = await startApp(directory);

    const responses = await Promise.all(
      ['', '?limit=1', '?category=bakery', '?limit=3', ''].map((query) => request(app).get(`${NATIONAL}${query}`)),
    );

    expect(responses.map((response) => response.body.meta.returned)).toEqual([
      COMPLETE_IN_ORDER.length,
      1,
      1,
      3,
      COMPLETE_IN_ORDER.length,
    ]);
  });

  it.each([
    ['limit=0', 'limit'],
    ['limit=301', 'limit'],
    ['category=nave', 'category'],
    ['lat=40.4', 'lng'],
    ['lng=-3.7', 'lat'],
    ['lat=91&lng=0', 'lat'],
    ['address=ab', 'address'],
    ['radius=500', 'radius'],
    ['lat=40.4&lng=-3.7&radius=5001', 'radius'],
    ['lat=40.4&lng=-3.7&radius=0', 'radius'],
    ['lat=40.4&lng=-3.7&address=Sol', 'address'],
    ['bbox=-4,40,-3,41&lat=40.4&lng=-3.7', 'bbox'],
    ['bbox=-4,40,-3,41&address=Sol', 'bbox'],
    ['bbox=-4,40,-3,41&radius=500', 'bbox'],
    ['bbox=', 'bbox'],
    ['bbox=-4,40,-3', 'bbox'],
    ['bbox=-4,40,-3,41,5', 'bbox'],
    ['bbox=-4,40,,41', 'bbox'],
    ['bbox=a,40,-3,41', 'bbox'],
    ['bbox=-3,40,-4,41', 'bbox'],
    ['bbox=-4,41,-3,40', 'bbox'],
    ['bbox=-181,40,-3,41', 'bbox'],
    ['bbox=-4,40,-3,91', 'bbox'],
    ['bbox=-4,40,-3,41&bbox=-4,40,-3,41', 'bbox'],
  ])('VALIDATION_FAILED con %s', async (query, field) => {
    const response = await request(await startApp(directory)).get(`${NATIONAL}?${query}`);

    expect(response.status).toBe(400);
    expect(problemSchema.parse(response.body).errors?.map((error) => error.field)).toContain(field);
  });

  it('sin zona, location es null', async () => {
    const response = await request(await startApp(directory)).get(NATIONAL);

    expect(response.body.meta.location).toBeNull();
  });

  it('exige la clave de API como el resto de /api', async () => {
    const key = 'clave-de-prueba-1234567890';
    const app = await startApp(directory, [key]);

    await request(app).get(NATIONAL).expect(401);
    await request(app).get(NATIONAL).set('X-API-Key', key).expect(200);
  });

  it('sin datos nacionales responde 503 con el comando de descarga y el resto sigue funcionando', async () => {
    const app = await startApp(join(workspace, 'vacio'));

    const response = await request(app).get(NATIONAL);

    expect(response.status).toBe(503);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const problem = problemSchema.parse(response.body);
    expect(problem.code).toBe('NATIONAL_DATA_UNAVAILABLE');
    expect(problem.detail).toContain('npm run data:download -- espana');
    await request(app).get('/api/v1/categories').expect(200);
  });
});

describe(`GET ${NATIONAL} con zona`, () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Todo menos Canarias está en este rectángulo. */
  const AROUND_MADRID = 'bbox=-3.8,40.3,-3.6,40.5';
  const IN_MADRID = COMPLETE_IN_ORDER.filter((name) => name !== 'canarias');
  /** A unos 330 m al norte de las empresas de Madrid. */
  const NEAR_MADRID = `lat=${MADRID.lat + 0.003}&lng=${MADRID.lng}`;

  async function get(query: string) {
    const response = await request(await startApp(directory)).get(`${NATIONAL}?${query}`);
    expect(response.status).toBe(200);
    return nationalResponseSchema.strict().parse(response.body);
  }

  it('con bbox devuelve solo las del rectángulo, en el mismo orden y con rank desde 1', async () => {
    const body = await get(AROUND_MADRID);

    expect(names(body)).toEqual(IN_MADRID);
    expect(body.data.map((company) => company.rank)).toEqual(IN_MADRID.map((_, index) => index + 1));
    expect(body.meta).toMatchObject({ total: IN_MADRID.length, returned: IN_MADRID.length, location: null });
  });

  it('admite un rectángulo del tamaño del mundo', async () => {
    expect(names(await get('bbox=-180,-90,180,90'))).toEqual(COMPLETE_IN_ORDER);
  });

  it('combina la zona con categoría y límite', async () => {
    const body = await get(`${AROUND_MADRID}&category=cafe&limit=2`);

    expect(names(body)).toEqual(['full', 'tie-a']);
    expect(body.data.map((company) => company.rank)).toEqual([1, 2]);
    expect(body.meta).toMatchObject({ total: IN_MADRID.length - 1, returned: 2 });
  });

  it('una zona sin empresas devuelve una lista vacía', async () => {
    const body = await get('bbox=-30,35,-29,36');

    expect(body.data).toEqual([]);
    expect(body.meta).toMatchObject({ total: 0, returned: 0, location: null });
  });

  it('con un punto devuelve las que están dentro del radio, 500 m por defecto', async () => {
    const body = await get(NEAR_MADRID);

    expect(names(body)).toEqual(IN_MADRID);
    expect(body.meta.location).toEqual({
      center: { lat: MADRID.lat + 0.003, lng: MADRID.lng },
      radius: 500,
      address: null,
    });
  });

  it('con un radio menor las deja fuera', async () => {
    const body = await get(`${NEAR_MADRID}&radius=300`);

    expect(body.meta).toMatchObject({ total: 0, returned: 0, location: { radius: 300 } });
  });

  it('con address busca alrededor de lo que devuelve el geocodificador', async () => {
    mockFetch([{ lat: '28.12', lon: '-15.43', display_name: 'Las Palmas de Gran Canaria' }]);

    const body = await get('address=Las%20Palmas&radius=1000');

    expect(names(body)).toEqual(['canarias']);
    expect(body.data[0]?.rank).toBe(1);
    expect(body.meta.location).toEqual({
      center: { lat: 28.12, lng: -15.43 },
      radius: 1000,
      address: 'Las Palmas de Gran Canaria',
    });
  });

  it('ADDRESS_NOT_FOUND si la dirección no existe', async () => {
    mockFetch([]);

    const response = await request(await startApp(directory)).get(`${NATIONAL}?address=Calle%20inventada`);

    expect(response.status).toBe(404);
    expect(problemSchema.parse(response.body).code).toBe('ADDRESS_NOT_FOUND');
  });

  it('no mezcla resultados de zonas distintas, aun simultáneas o tras vaciarse la caché', async () => {
    const app = await startApp(directory);
    const total = async (query: string) => (await request(app).get(`${NATIONAL}${query}`)).body.meta.total;
    const expected = [COMPLETE_IN_ORDER.length, IN_MADRID.length, 1];
    const queries = ['', `?${AROUND_MADRID}`, '?bbox=-16,28,-15,29'];

    expect(await Promise.all(queries.map(total))).toEqual(expected);
    // Más zonas de las que caben en la caché.
    await Promise.all(Array.from({ length: 25 }, (_, index) => total(`?bbox=${index},0,${index + 1},1`)));
    expect(await Promise.all(queries.map(total))).toEqual(expected);
  });
});
