import { OpenApiGeneratorV31, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { buildProblem, ERROR_CATALOG, type ErrorCode } from '../error-catalog.js';
import { API_KEY_HEADER } from '../middlewares/api-key.js';
import { leadsQuerySchema, nationalQuerySchema, nearbyQuerySchema } from '../schemas/nearby-query.js';
import {
  categoriesResponseSchema,
  healthResponseSchema,
  leadsResponseSchema,
  nationalResponseSchema,
  nearbyResponseSchema,
  problemSchema,
} from '../schemas/responses.js';

const ERROR_CODES = Object.keys(ERROR_CATALOG) as ErrorCode[];

const EXAMPLE_REQUEST_ID = '3f2b8c1e-9a4d-4f6b-8e21-7c5d0a9b1f34';

function problemExample(code: ErrorCode, instance: string) {
  return { value: buildProblem(code, { instance, requestId: EXAMPLE_REQUEST_ID }) };
}

/** Agrupa por estado HTTP: OpenAPI solo admite una respuesta por estado. */
function problemResponses(codes: ErrorCode[], instance: string) {
  const statuses = [...new Set(codes.map((code) => ERROR_CATALOG[code].status))];

  return Object.fromEntries(
    statuses.map((status) => {
      const matching = codes.filter((code) => ERROR_CATALOG[code].status === status);
      return [
        status,
        {
          description: matching.map((code) => `\`${code}\`: ${ERROR_CATALOG[code].title}`).join('. '),
          content: {
            'application/problem+json': {
              schema: problemSchema,
              examples: Object.fromEntries(matching.map((code) => [code, problemExample(code, instance)])),
            },
          },
        },
      ];
    }),
  );
}

const jsonContent = <T>(schema: T) => ({ 'application/json': { schema } });

const errorTable = [
  '| Código | HTTP | Significado |',
  '|---|---|---|',
  ...ERROR_CODES.map((code) => `| \`${code}\` | ${ERROR_CATALOG[code].status} | ${ERROR_CATALOG[code].title} |`),
].join('\n');

export function buildOpenApiDocument({ requiresApiKey = false } = {}) {
  const registry = new OpenAPIRegistry();
  const authErrors: ErrorCode[] = requiresApiKey ? ['UNAUTHORIZED'] : [];
  const security = requiresApiKey ? { security: [{ ApiKey: [] }] } : {};
  const searchErrors: ErrorCode[] = [
    'VALIDATION_FAILED',
    'LOCATION_REQUIRED',
    ...authErrors,
    'ADDRESS_NOT_FOUND',
    'RATE_LIMIT_EXCEEDED',
    'INTERNAL_ERROR',
    'BUSINESS_PROVIDER_UNAVAILABLE',
    'GEOCODING_PROVIDER_UNAVAILABLE',
    'PROVIDER_TIMEOUT',
  ];

  if (requiresApiKey) {
    registry.registerComponent('securitySchemes', 'ApiKey', { type: 'apiKey', in: 'header', name: API_KEY_HEADER });
  }

  registry.registerPath({
    method: 'get',
    path: '/api/v1/businesses/nearby',
    tags: ['Negocios'],
    summary: 'Negocios cercanos a una ubicación',
    description:
      'Envía `lat` y `lng`, o bien `address`. Los resultados se filtran y ordenan por distancia antes de aplicar `limit`. Con Google Places la búsqueda devuelve como máximo los 20 negocios más cercanos, y `hasWebsite` filtra sobre esos 20. Con Geoapify se consideran los 100 más cercanos (configurable). Con Overture se consultan los datos descargados y, fuera de esa zona, responde un proveedor de respaldo indicado en `meta.provider`.',
    request: { query: nearbyQuerySchema },
    ...security,
    responses: {
      200: { description: 'Negocios ordenados de más cercano a más lejano.', content: jsonContent(nearbyResponseSchema) },
      ...problemResponses(searchErrors, '/api/v1/businesses/nearby'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/leads',
    tags: ['Negocios'],
    summary: 'Ranking de clientes potenciales',
    description:
      'Puntúa de 0 a 100 los negocios de la zona como posibles clientes de páginas web y presencia digital, y los ordena por puntuación (a igualdad, por distancia). Se puntúan todos los del radio antes de aplicar `limit`; con Geoapify solo los 100 más cercanos (configurable) y con Google los 20 más cercanos. Se unen las fichas con el mismo nombre y teléfono y se descartan las que tienen un código postal de otra provincia.',
    request: { query: leadsQuerySchema },
    ...security,
    responses: {
      200: { description: 'Clientes potenciales, del mejor al peor.', content: jsonContent(leadsResponseSchema) },
      ...problemResponses(searchErrors, '/api/v1/leads'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/national',
    tags: ['Negocios'],
    summary: 'Empresas de España con la ficha completa',
    description:
      'Sin parámetros de zona devuelve las de todo el país. Para limitarlas a una zona, envía `bbox`, o bien un punto (`lat` y `lng`, o `address`) con un `radius` opcional. Empresas de toda España que tienen nombre, categoría, dirección (calle, código postal y localidad), teléfono, email, web propia y al menos una red social. Se ordenan por la confianza de Overture en que existen, de mayor a menor, y hay una sola por dominio web. No requiere ubicación y usa los datos nacionales descargados, sea cual sea el proveedor de búsqueda. Cada empresa incluye su provincia y los servicios de ciberseguridad que se deducen de consultas DNS públicas sobre su dominio; la primera petición, y la de cada zona nueva, puede tardar unos segundos.',
    request: { query: nationalQuerySchema },
    ...security,
    responses: {
      200: { description: 'Empresas, de más a menos fiable.', content: jsonContent(nationalResponseSchema) },
      ...problemResponses(
        [
          'VALIDATION_FAILED',
          ...authErrors,
          'ADDRESS_NOT_FOUND',
          'RATE_LIMIT_EXCEEDED',
          'INTERNAL_ERROR',
          'BUSINESS_PROVIDER_UNAVAILABLE',
          'GEOCODING_PROVIDER_UNAVAILABLE',
          'NATIONAL_DATA_UNAVAILABLE',
          'PROVIDER_TIMEOUT',
        ],
        '/api/v1/national',
      ),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/categories',
    tags: ['Negocios'],
    summary: 'Categorías disponibles',
    ...security,
    responses: {
      200: { description: 'Categorías admitidas en el filtro `category`.', content: jsonContent(categoriesResponseSchema) },
      ...problemResponses([...authErrors, 'RATE_LIMIT_EXCEEDED', 'INTERNAL_ERROR'], '/api/v1/categories'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/health',
    tags: ['Estado'],
    summary: 'Comprobación de estado',
    responses: {
      200: { description: 'El servicio está en marcha.', content: jsonContent(healthResponseSchema) },
      ...problemResponses(['INTERNAL_ERROR'], '/health'),
    },
  });

  // No pertenece a ninguna operación: es la respuesta de cualquier ruta no definida.
  registry.registerComponent('responses', 'RouteNotFound', {
    description: `\`ROUTE_NOT_FOUND\`: ${ERROR_CATALOG.ROUTE_NOT_FOUND.title}`,
    content: {
      'application/problem+json': {
        schema: { $ref: '#/components/schemas/Problem' },
        examples: { ROUTE_NOT_FOUND: problemExample('ROUTE_NOT_FOUND', '/ruta-inexistente') },
      },
    },
  });

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Places Intelligence API',
      version: '1.0.0',
      description: [
        'Negocios cercanos a una ubicación, con datos de Overture Maps, OpenStreetMap (directamente o a través de Geoapify) o Google Places, según la configuración.',
        '## Errores',
        'Todos los errores usan `application/problem+json` (RFC 9457) con un `code` estable y un `requestId`.',
        errorTable,
      ].join('\n\n'),
    },
    servers: [{ url: '/' }],
    tags: [{ name: 'Negocios' }, { name: 'Estado' }],
  });
}
