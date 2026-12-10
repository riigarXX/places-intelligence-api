import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ListCategories } from '../src/application/use-cases/list-categories.js';
import {
  BusinessProviderUnavailableError,
  GeocodingProviderUnavailableError,
  ProviderTimeoutError,
} from '../src/domain/errors.js';
import { createApp } from '../src/infrastructure/http/app.js';
import { ERROR_CATALOG } from '../src/infrastructure/http/error-catalog.js';
import { nearbyResponseSchema, problemSchema } from '../src/infrastructure/http/schemas/responses.js';
import { createLogger } from '../src/infrastructure/logging/logger.js';
import { candidate, CENTER, fakes, withWebsite } from './helpers.js';

function setup({ maxRequests = 1000 } = {}) {
  const doubles = fakes([candidate('with', 100, withWebsite), candidate('without', 50)]);
  const app = createApp({
    useCases: { findNearbyBusinesses: doubles.useCase, listCategories: new ListCategories() },
    providerName: 'osm',
    logger: createLogger('silent'),
    corsOrigin: '*',
    rateLimit: { windowMs: 60_000, max: maxRequests },
    trustProxyHops: 0,
  });
  return { app, ...doubles };
}

const NEARBY = '/api/v1/businesses/nearby';
const COORDS = `lat=${CENTER.lat}&lng=${CENTER.lng}`;

function expectProblem(response: request.Response, code: keyof typeof ERROR_CATALOG) {
  expect(response.status).toBe(ERROR_CATALOG[code].status);
  expect(response.headers['content-type']).toContain('application/problem+json');
  const problem = problemSchema.parse(response.body);
  expect(problem.code).toBe(code);
  expect(problem.requestId).toBe(response.headers['x-request-id']);
  return problem;
}

describe(`GET ${NEARBY}`, () => {
  it('devuelve los negocios ordenados con sus metadatos', async () => {
    const { app, search } = setup();

    const response = await request(app).get(`${NEARBY}?${COORDS}`);

    expect(response.status).toBe(200);
    const body = nearbyResponseSchema.strict().parse(response.body);
    expect(body.data.map((business) => business.name)).toEqual(['Negocio without', 'Negocio with']);
    expect(body.meta).toMatchObject({ location: null, center: CENTER, radius: 500, total: 2, returned: 2, provider: 'osm' });
    expect(search).toHaveBeenCalledWith({ center: CENTER, radiusMeters: 500, category: undefined, hasWebsite: undefined, limit: 20 });
  });

  it('devuelve solo los campos útiles, con la web sin parámetros de seguimiento', async () => {
    const { app, search, findEmployeeCounts } = setup();
    search.mockResolvedValue([
      candidate('full', 0, {
        address: 'Calle Mayor, 1, Madrid',
        phone: '+34910000000',
        email: 'hola@example.com',
        website: {
          available: true,
          url: 'https://example.com/tienda?utm_source=gmb&id=7&fbclid=a&q=caf%C3%A9+solo&gclid=b&igshid=c&utm_medium=x#mapa',
        },
        brand: 'Cadena',
        organizationIds: ['Q42'],
      }),
    ]);
    findEmployeeCounts.mockResolvedValue(new Map([['Q42', 6000]]));

    const response = await request(app).get(`${NEARBY}?${COORDS}`);

    expect(response.body).toStrictEqual({
      meta: {
        location: null,
        center: CENTER,
        radius: 500,
        total: 1,
        returned: 1,
        provider: 'osm',
        attribution: '© OpenStreetMap',
      },
      data: [
        {
          name: 'Negocio full',
          category: 'cafe',
          address: 'Calle Mayor, 1, Madrid',
          coordinates: CENTER,
          distanceMeters: 0,
          phone: '+34910000000',
          email: 'hola@example.com',
          website: 'https://example.com/tienda?id=7&q=caf%C3%A9+solo#mapa',
          employees: 6000,
          mapUrl: 'https://www.openstreetmap.org/node/full',
        },
      ],
    });
  });

  it.each([
    ['https://example.com/?utm_source=gmb', 'https://example.com/'],
    ['https://example.com/?ref=utm_source&gclsrc=aw', 'https://example.com/?ref=utm_source&gclsrc=aw'],
  ])('limpia la web %s', async (url, expected) => {
    const { app, search } = setup();
    search.mockResolvedValue([candidate('web', 0, { website: { available: true, url } })]);

    const response = await request(app).get(`${NEARBY}?${COORDS}`);

    expect(response.body.data[0].website).toBe(expected);
  });

  it('devuelve null en la web y los empleados desconocidos', async () => {
    const response = await request(setup().app).get(`${NEARBY}?${COORDS}&hasWebsite=false`);

    expect(response.body.data[0]).toMatchObject({ website: null, employees: null });
  });

  it('acepta una dirección', async () => {
    const { app, geocode } = setup();
    const geocoded = { lat: 40.42, lng: -3.705 };
    geocode.mockResolvedValue({ coordinates: geocoded, displayName: 'Puerta del Sol, Madrid' });

    const response = await request(app).get(NEARBY).query({ address: 'Gran Vía 1, Madrid' });

    expect(response.status).toBe(200);
    expect(response.body.meta.location).toBe('Puerta del Sol, Madrid');
    expect(response.body.meta.center).toEqual(geocoded);
    expect(geocode).toHaveBeenCalledWith('Gran Vía 1, Madrid');
  });

  it.each([
    ['true', ['Negocio with']],
    ['false', ['Negocio without']],
  ])('interpreta hasWebsite=%s de forma estricta', async (value, expected) => {
    const response = await request(setup().app).get(`${NEARBY}?${COORDS}&hasWebsite=${value}`);

    expect(response.body.data.map((business: { name: string }) => business.name)).toEqual(expected);
  });

  it.each([
    ['solo lat', 'lat=40.4', 'lng'],
    ['solo lng', 'lng=-3.7', 'lat'],
    ['coordenadas y dirección a la vez', `${COORDS}&address=Madrid`, 'address'],
    ['lat fuera de rango', 'lat=91&lng=0', 'lat'],
    ['lat vacía', 'lat=&lng=0', 'lat'],
    ['lng no numérica', 'lat=0&lng=abc', 'lng'],
    ['lat repetida', 'lat=1&lat=2&lng=0', 'lat'],
    ['radio excesivo', `${COORDS}&radius=5001`, 'radius'],
    ['radio decimal', `${COORDS}&radius=1.5`, 'radius'],
    ['límite excesivo', `${COORDS}&limit=51`, 'limit'],
    ['límite cero', `${COORDS}&limit=0`, 'limit'],
    ['categoría desconocida', `${COORDS}&category=spaceship`, 'category'],
    ['hasWebsite ambiguo', `${COORDS}&hasWebsite=yes`, 'hasWebsite'],
    ['parámetro desconocido', `${COORDS}&radio=100`, 'radio'],
  ])('VALIDATION_FAILED: %s', async (_label, query, field) => {
    const { app, search } = setup();

    const response = await request(app).get(`${NEARBY}?${query}`);

    const problem = expectProblem(response, 'VALIDATION_FAILED');
    expect(problem.errors?.map((error) => error.field)).toContain(field);
    expect(search).not.toHaveBeenCalled();
  });

  it('LOCATION_REQUIRED sin ubicación', async () => {
    expectProblem(await request(setup().app).get(NEARBY), 'LOCATION_REQUIRED');
  });

  it('ADDRESS_NOT_FOUND si la dirección no existe', async () => {
    const { app, geocode } = setup();
    geocode.mockResolvedValue(null);

    expectProblem(await request(app).get(`${NEARBY}?address=zzzzzz`), 'ADDRESS_NOT_FOUND');
  });

  it('GEOCODING_PROVIDER_UNAVAILABLE si falla el geocodificador', async () => {
    const { app, geocode } = setup();
    geocode.mockRejectedValue(new GeocodingProviderUnavailableError());

    expectProblem(await request(app).get(`${NEARBY}?address=Madrid`), 'GEOCODING_PROVIDER_UNAVAILABLE');
  });

  it('BUSINESS_PROVIDER_UNAVAILABLE sin filtrar la causa', async () => {
    const { app, search } = setup();
    search.mockRejectedValue(new BusinessProviderUnavailableError({ cause: new Error('upstream secret') }));

    const response = await request(app).get(`${NEARBY}?${COORDS}`);

    expectProblem(response, 'BUSINESS_PROVIDER_UNAVAILABLE');
    expect(response.text).not.toContain('upstream secret');
  });

  it('PROVIDER_TIMEOUT si el proveedor tarda demasiado', async () => {
    const { app, search } = setup();
    search.mockRejectedValue(new ProviderTimeoutError());

    expectProblem(await request(app).get(`${NEARBY}?${COORDS}`), 'PROVIDER_TIMEOUT');
  });

  it('INTERNAL_ERROR sin filtrar detalles ni la traza', async () => {
    const { app, search } = setup();
    search.mockRejectedValue(new Error('password=hunter2'));

    const response = await request(app).get(`${NEARBY}?${COORDS}`);

    expectProblem(response, 'INTERNAL_ERROR');
    expect(response.text).not.toContain('hunter2');
    expect(response.text).not.toContain('at ');
  });

  it('RATE_LIMIT_EXCEEDED al superar el límite, sin afectar a /health', async () => {
    const { app } = setup({ maxRequests: 1 });

    await request(app).get(`${NEARBY}?${COORDS}`).expect(200);
    expectProblem(await request(app).get(`${NEARBY}?${COORDS}`), 'RATE_LIMIT_EXCEEDED');
    await request(app).get('/health').expect(200);
  });
});

describe('otras rutas', () => {
  it('ROUTE_NOT_FOUND', async () => {
    const problem = expectProblem(await request(setup().app).get('/nope?x=1'), 'ROUTE_NOT_FOUND');

    expect(problem.instance).toBe('/nope');
  });

  it('respeta un X-Request-Id entrante válido', async () => {
    const response = await request(setup().app).get('/nope').set('X-Request-Id', 'abc-123');

    expect(response.body.requestId).toBe('abc-123');
  });

  it('GET /api/v1/categories', async () => {
    const response = await request(setup().app).get('/api/v1/categories');

    expect(response.status).toBe(200);
    expect(response.body.data).toContainEqual({ id: 'cafe', name: 'Cafeterías' });
  });

  it('GET /health', async () => {
    const response = await request(setup().app).get('/health');

    expect(response.body).toMatchObject({ status: 'ok', provider: 'osm' });
  });

  it('GET /openapi.json documenta las rutas, los parámetros y todos los errores', async () => {
    const response = await request(setup().app).get('/openapi.json');

    expect(response.status).toBe(200);
    expect(Object.keys(response.body.paths)).toEqual(['/api/v1/businesses/nearby', '/api/v1/categories', '/health']);
    const parameters = response.body.paths['/api/v1/businesses/nearby'].get.parameters;
    expect(parameters.map((parameter: { name: string }) => parameter.name)).toEqual([
      'lat', 'lng', 'address', 'radius', 'category', 'hasWebsite', 'limit',
    ]);
    expect(parameters.every((parameter: { required: boolean }) => !parameter.required)).toBe(true);
    const documented = JSON.stringify(response.body);
    for (const code of Object.keys(ERROR_CATALOG)) expect(documented).toContain(code);
  });

  it('GET /docs sirve Scalar con una CSP que permite cargarlo, solo en esa ruta', async () => {
    const { app } = setup();

    const docs = await request(app).get('/docs/');
    const health = await request(app).get('/health');

    expect(docs.status).toBe(200);
    expect(docs.text).toContain('/openapi.json');
    expect(docs.headers['content-security-policy']).toContain('https://cdn.jsdelivr.net');
    expect(health.headers['content-security-policy']).not.toContain('cdn.jsdelivr.net');
  });
});
