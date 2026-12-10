import { OpenApiGeneratorV31, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { buildProblem, ERROR_CATALOG, type ErrorCode } from '../error-catalog.js';
import { API_KEY_HEADER } from '../middlewares/api-key.js';
import { nearbyQuerySchema } from '../schemas/nearby-query.js';
import {
  categoriesResponseSchema,
  healthResponseSchema,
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
      ...problemResponses(
        [
          'VALIDATION_FAILED',
          'LOCATION_REQUIRED',
          ...authErrors,
          'ADDRESS_NOT_FOUND',
          'RATE_LIMIT_EXCEEDED',
          'INTERNAL_ERROR',
          'BUSINESS_PROVIDER_UNAVAILABLE',
          'GEOCODING_PROVIDER_UNAVAILABLE',
          'PROVIDER_TIMEOUT',
        ],
        '/api/v1/businesses/nearby',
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
