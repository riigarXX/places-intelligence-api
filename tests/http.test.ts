import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { FindLeads } from '../src/application/use-cases/find-leads.js';
import { ListCategories } from '../src/application/use-cases/list-categories.js';
import { ListNationalCompanies } from '../src/application/use-cases/list-national-companies.js';
import {
  BusinessProviderUnavailableError,
  GeocodingProviderUnavailableError,
  ProviderTimeoutError,
} from '../src/domain/errors.js';
import { createApp } from '../src/infrastructure/http/app.js';
import { ERROR_CATALOG } from '../src/infrastructure/http/error-catalog.js';
import {
  leadsResponseSchema,
  nearbyResponseSchema,
  problemSchema,
} from '../src/infrastructure/http/schemas/responses.js';
import { createLogger } from '../src/infrastructure/logging/logger.js';
import { candidate, CENTER, fakes, withWebsite } from './helpers.js';

function setup({ maxRequests = 1000, apiKeys = [] as string[], logger = createLogger('silent') } = {}) {
  const doubles = fakes([candidate('with', 100, withWebsite), candidate('without', 50)]);
  const app = createApp({
    useCases: {
      findNearbyBusinesses: doubles.useCase,
      findLeads: new FindLeads({
        businessProvider: { name: 'osm', attribution: '© OpenStreetMap', search: doubles.search },
        geocoder: { geocode: doubles.geocode },
      }),
      listNationalCompanies: new ListNationalCompanies({
        companyDirectory: { attribution: 'Overture', find: async () => ({ total: 0, companies: [] }) },
        cybersecurityInspector: { inspect: async () => [] },
        geocoder: { geocode: doubles.geocode },
      }),
      listCategories: new ListCategories(),
    },
    providerName: 'osm',
    logger,
    corsOrigin: '*',
    rateLimit: { windowMs: 60_000, max: maxRequests },
    trustProxyHops: 0,
    apiKeys,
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

describe('autenticación con API_KEYS', () => {
  const KEY = 'clave-de-prueba-0123456789';
  const OTHER_KEY = 'otra-clave+/=-9876543210';
  const CATEGORIES = '/api/v1/categories';
  const secured = (options: Parameters<typeof setup>[0] = {}) => setup({ apiKeys: [KEY, OTHER_KEY], ...options });

  it('sin claves configuradas no exige cabecera', async () => {
    await request(setup().app).get(CATEGORIES).expect(200);
  });

  it.each([KEY, OTHER_KEY])('acepta cualquiera de las claves configuradas (%#)', async (key) => {
    await request(secured().app).get(`${NEARBY}?${COORDS}`).set('X-API-Key', key).expect(200);
  });

  it.each([
    ['sin cabecera', undefined],
    ['vacía', ''],
    ['incorrecta', 'clave-incorrecta-0123456789'],
    ['un prefijo de la clave', KEY.slice(0, -1)],
    ['la clave con texto añadido', `${KEY}x`],
    ['las dos claves juntas', `${KEY},${OTHER_KEY}`],
  ])('UNAUTHORIZED: %s', async (_label, key) => {
    const { app, search } = secured();
    const pending = request(app).get(`${NEARBY}?${COORDS}`);
    if (key !== undefined) pending.set('X-API-Key', key);

    const response = await pending;

    expectProblem(response, 'UNAUTHORIZED');
    expect(response.headers['www-authenticate']).toBe('ApiKey');
    expect(search).not.toHaveBeenCalled();
  });

  it.each(['/api/v1/categories', '/API/v1/categories', '/api/no-existe', '/api'])('protege %s', async (path) => {
    expectProblem(await request(secured().app).get(path), 'UNAUTHORIZED');
  });

  it.each(['/health', '/openapi.json', '/docs/'])('mantiene público %s', async (path) => {
    await request(secured().app).get(path).expect(200);
  });

  it('cuenta los intentos fallidos en el límite de peticiones', async () => {
    const { app } = secured({ maxRequests: 2 });

    await request(app).get(CATEGORIES).expect(401);
    await request(app).get(CATEGORIES).set('X-API-Key', 'incorrecta').expect(401);

    expectProblem(await request(app).get(CATEGORIES).set('X-API-Key', KEY), 'RATE_LIMIT_EXCEEDED');
  });

  it('responde al preflight de CORS sin clave y permite la cabecera', async () => {
    const response = await request(secured().app)
      .options(CATEGORIES)
      .set('Origin', 'https://mi-web.example')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'x-api-key');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-headers']).toContain('x-api-key');
  });

  it('incluye las cabeceras CORS en el 401, para que el navegador pueda leerlo', async () => {
    const response = await request(secured().app).get(CATEGORIES).set('Origin', 'https://mi-web.example');

    expect(response.headers['access-control-allow-origin']).toBe('*');
  });

  it('no registra las claves en los logs', async () => {
    const lines: string[] = [];
    const logger = pino({ level: 'trace' }, { write: (line: string) => void lines.push(line) });
    const { app, search } = secured({ logger });
    search.mockRejectedValue(new Error('fallo inesperado'));

    await request(app).get(CATEGORIES).set('X-API-Key', KEY).expect(200);
    await request(app).get(CATEGORIES).set('X-API-Key', 'intento-fallido-secreto').expect(401);
    await request(app).get(`${NEARBY}?${COORDS}`).set('X-API-Key', KEY).expect(500);

    const logs = lines.join('');
    expect(logs).toContain(CATEGORIES);
    expect(logs).not.toContain(KEY);
    expect(logs).not.toContain('intento-fallido-secreto');
  });

  it('declara el esquema de seguridad en OpenAPI solo en las rutas de /api', async () => {
    const { body } = await request(secured().app).get('/openapi.json');

    expect(body.components.securitySchemes.ApiKey).toEqual({ type: 'apiKey', in: 'header', name: 'X-API-Key' });
    for (const path of [NEARBY, '/api/v1/national', CATEGORIES]) {
      expect(body.paths[path].get.security).toEqual([{ ApiKey: [] }]);
      expect(body.paths[path].get.responses).toHaveProperty('401');
    }
    expect(body.paths['/health'].get.security).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain(KEY);
  });

  it('sin claves, OpenAPI no declara seguridad', async () => {
    const { body } = await request(setup().app).get('/openapi.json');

    expect(body.components.securitySchemes).toBeUndefined();
    expect(body.paths[CATEGORIES].get.security).toBeUndefined();
  });
});

describe('GET /api/v1/leads', () => {
  const LEADS = '/api/v1/leads';

  it('devuelve el ranking con su puntuación y los motivos', async () => {
    const { app, search } = setup();
    search.mockResolvedValue([
      candidate('con-web', 10, { ...withWebsite, phone: '+34910000001', email: 'a@example.com' }),
      candidate('sin-web', 200, {
        phone: '+34 600 000 002',
        website: { available: true, url: 'https://www.instagram.com/negocio' },
      }),
    ]);

    const response = await request(app).get(`${LEADS}?${COORDS}`);

    expect(response.status).toBe(200);
    leadsResponseSchema.parse(response.body);
    expect(response.body.meta).toStrictEqual({
      location: null,
      radius: 500,
      total: 2,
      returned: 2,
      provider: 'osm',
      attribution: '© OpenStreetMap',
    });
    expect(response.body.data[0]).toStrictEqual({
      rank: 1,
      score: 90,
      priority: 'high',
      reasons: [
        'Solo redes sociales, sin web propia (+40)',
        'Tiene teléfono (+25)',
        'Es un móvil, suele contestar el dueño (+5)',
        'Sector con mucho potencial (+20)',
      ],
      name: 'Negocio sin-web',
      category: 'cafe',
      address: null,
      distanceMeters: 200,
      phone: '+34 600 000 002',
      email: null,
      website: null,
      socialMedia: { instagram: 'https://www.instagram.com/negocio' },
      mapUrl: 'https://www.openstreetmap.org/node/sin-web',
    });
    expect(response.body.data[1]).toMatchObject({ rank: 2, score: 55, priority: 'medium', socialMedia: null });
  });

  it('puntúa todos los negocios antes de aplicar minScore y limit', async () => {
    const { app, search } = setup();
    search.mockResolvedValue([
      candidate('cercano', 10, withWebsite),
      candidate('lejano', 400, { phone: '+34910000001' }),
      candidate('medio', 300, { phone: '+34910000002' }),
    ]);

    const response = await request(app).get(`${LEADS}?${COORDS}&limit=1&minScore=50`);

    expect(search).toHaveBeenCalledWith({ center: CENTER, radiusMeters: 500, category: undefined });
    expect(response.body.meta).toMatchObject({ total: 2, returned: 1 });
    expect(response.body.data[0].name).toBe('Negocio medio');
  });

  it('acepta una dirección', async () => {
    const response = await request(setup().app).get(LEADS).query({ address: 'Calle Fuencarral, Madrid' });

    expect(response.body.meta.location).toBe('Puerta del Sol, Madrid');
  });

  it.each([
    ['minScore excesivo', `${COORDS}&minScore=101`, 'minScore'],
    ['minScore decimal', `${COORDS}&minScore=1.5`, 'minScore'],
    ['hasWebsite no admitido', `${COORDS}&hasWebsite=false`, 'hasWebsite'],
    ['solo lat', 'lat=40.4', 'lng'],
  ])('VALIDATION_FAILED: %s', async (_label, query, field) => {
    const response = await request(setup().app).get(`${LEADS}?${query}`);

    const problem = expectProblem(response, 'VALIDATION_FAILED');
    expect(problem.errors?.map((error) => error.field)).toContain(field);
  });

  it('LOCATION_REQUIRED sin ubicación', async () => {
    expectProblem(await request(setup().app).get(LEADS), 'LOCATION_REQUIRED');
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
    expect(Object.keys(response.body.paths)).toEqual([
      '/api/v1/businesses/nearby',
      '/api/v1/leads',
      '/api/v1/national',
      '/api/v1/categories',
      '/health',
    ]);
    expect(
      response.body.paths['/api/v1/leads'].get.parameters.map((parameter: { name: string }) => parameter.name),
    ).toEqual(['lat', 'lng', 'address', 'radius', 'category', 'limit', 'minScore']);
    expect(
      response.body.paths['/api/v1/national'].get.parameters.map((parameter: { name: string }) => parameter.name),
    ).toEqual(['bbox', 'lat', 'lng', 'address', 'radius', 'category', 'limit']);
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
