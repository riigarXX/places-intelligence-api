import { CATEGORY_IDS } from '../../../domain/category.js';
import type { FindLeadsInput } from '../../../application/use-cases/find-leads.js';
import type { FindNearbyBusinessesInput } from '../../../application/use-cases/find-nearby-businesses.js';
import type { ListNationalCompaniesInput } from '../../../application/use-cases/list-national-companies.js';
import { MAX_COMPANIES } from '../../../application/ports/company-directory.js';
import type { LocationInput } from '../../../application/use-cases/resolve-location.js';
import type { FieldError } from '../error-catalog.js';
import { HttpError } from '../http-errors.js';
import { z } from './zod.js';

export const RADIUS = { default: 500, min: 1, max: 5000 } as const;
export const LIMIT = { default: 20, min: 1, max: 50 } as const;
export const NATIONAL_LIMIT = { default: MAX_COMPANIES, min: 1, max: MAX_COMPANIES } as const;

const DECIMAL = /^-?\d+(\.\d+)?$/;

/** `z.coerce.number()` convertiría "" en 0: aquí solo se convierten textos que son un número. */
function numeric(schema: z.ZodNumber) {
  return z.preprocess(
    (value) => (typeof value === 'string' && DECIMAL.test(value.trim()) ? Number(value) : value),
    schema,
  );
}

function between(min: number, max: number) {
  const message = `Debe ser un número entre ${min} y ${max}.`;
  return z.number({ error: message }).min(min, message).max(max, message);
}

function integerBetween(min: number, max: number) {
  const message = `Debe ser un número entero entre ${min} y ${max}.`;
  return z.number({ error: message }).int(message).min(min, message).max(max, message);
}

const searchFields = {
  lat: numeric(between(-90, 90))
    .optional()
    .openapi({ type: 'number', minimum: -90, maximum: 90, example: 40.4168, description: 'Latitud. Requiere `lng`.' }),
  lng: numeric(between(-180, 180))
    .optional()
    .openapi({ type: 'number', minimum: -180, maximum: 180, example: -3.7038, description: 'Longitud. Requiere `lat`.' }),
  address: z
    .string({ error: 'Debe ser un único texto.' })
    .trim()
    .min(3, 'Debe tener al menos 3 caracteres.')
    .max(200, 'Debe tener como máximo 200 caracteres.')
    .optional()
    .openapi({ description: 'Dirección a buscar. Alternativa a `lat` y `lng`.' }),
  radius: numeric(integerBetween(RADIUS.min, RADIUS.max))
    .default(RADIUS.default)
    .openapi({
      type: 'integer',
      minimum: RADIUS.min,
      maximum: RADIUS.max,
      default: RADIUS.default,
      description: 'Radio de búsqueda en metros.',
    }),
  category: z
    .enum(CATEGORY_IDS, { error: `Categoría desconocida. Valores admitidos: ${CATEGORY_IDS.join(', ')}.` })
    .optional()
    .openapi({ description: 'Filtra por categoría (ver `/api/v1/categories`).' }),
};

const limitField = numeric(integerBetween(LIMIT.min, LIMIT.max))
  .default(LIMIT.default)
  .openapi({
    type: 'integer',
    minimum: LIMIT.min,
    maximum: LIMIT.max,
    default: LIMIT.default,
    description: 'Número máximo de resultados. Con Google nunca se superan 20.',
  });

interface LocationQuery {
  lat?: number | undefined;
  lng?: number | undefined;
  address?: string | undefined;
}

function checkLocation(query: LocationQuery, context: z.RefinementCtx) {
  const hasLat = query.lat !== undefined;
  const hasLng = query.lng !== undefined;
  if (hasLat !== hasLng) {
    context.addIssue({
      code: 'custom',
      path: [hasLat ? 'lng' : 'lat'],
      message: '"lat" y "lng" deben enviarse juntos.',
    });
  }
  if (query.address !== undefined && (hasLat || hasLng)) {
    context.addIssue({
      code: 'custom',
      path: ['address'],
      message: 'Usa "address" o bien "lat" y "lng", pero no ambos.',
    });
  }
}

export const nearbyQuerySchema = z
  .strictObject({
    ...searchFields,
    hasWebsite: z
      .enum(['true', 'false'], { error: 'Debe ser "true" o "false".' })
      .transform((value) => value === 'true')
      .optional()
      .openapi({
        type: 'boolean',
        description: '`true`: solo negocios con web publicada. `false`: solo sin web publicada en la fuente.',
      }),
    limit: limitField,
  })
  .superRefine(checkLocation);

export const leadsQuerySchema = z
  .strictObject({
    ...searchFields,
    limit: limitField,
    minScore: numeric(integerBetween(0, 100))
      .default(0)
      .openapi({
        type: 'integer',
        minimum: 0,
        maximum: 100,
        default: 0,
        description: 'Puntuación mínima de los clientes potenciales.',
      }),
  })
  .superRefine(checkLocation);

const BBOX_MESSAGE =
  'Debe ser "minLng,minLat,maxLng,maxLat", con longitudes entre -180 y 180, latitudes entre -90 y 90 y cada mínimo menor que su máximo.';

const bboxField = z
  .string({ error: BBOX_MESSAGE })
  .transform((value, context) => {
    const parts = value.split(',').map((part) => part.trim());
    const [minLng = NaN, minLat = NaN, maxLng = NaN, maxLat = NaN] = parts.map(Number);
    const valid =
      parts.length === 4 &&
      parts.every((part) => DECIMAL.test(part)) &&
      minLng >= -180 && minLng < maxLng && maxLng <= 180 &&
      minLat >= -90 && minLat < maxLat && maxLat <= 90;
    if (!valid) {
      context.addIssue({ code: 'custom', message: BBOX_MESSAGE });
      return z.NEVER;
    }
    return { minLng, minLat, maxLng, maxLat };
  })
  .optional()
  .openapi({
    type: 'string',
    example: '-3.72,40.41,-3.69,40.43',
    description:
      'Rectángulo `minLng,minLat,maxLng,maxLat`, por ejemplo la parte visible de un mapa. No se combina con `lat`, `lng`, `address` ni `radius`.',
  });

export const nationalQuerySchema = z
  .strictObject({
    bbox: bboxField,
    lat: searchFields.lat,
    lng: searchFields.lng,
    address: searchFields.address,
    // Sin `.default()`: hay que distinguir si se ha enviado.
    radius: numeric(integerBetween(RADIUS.min, RADIUS.max))
      .optional()
      .openapi({
        type: 'integer',
        minimum: RADIUS.min,
        maximum: RADIUS.max,
        default: RADIUS.default,
        description: 'Radio en metros alrededor de `lat` y `lng`, o de `address`.',
      }),
    category: searchFields.category,
    limit: numeric(integerBetween(NATIONAL_LIMIT.min, NATIONAL_LIMIT.max))
      .default(NATIONAL_LIMIT.default)
      .openapi({
        type: 'integer',
        minimum: NATIONAL_LIMIT.min,
        maximum: NATIONAL_LIMIT.max,
        default: NATIONAL_LIMIT.default,
        description: 'Número máximo de empresas.',
      }),
  })
  .superRefine((query, context) => {
    checkLocation(query, context);
    const hasPoint = query.lat !== undefined || query.lng !== undefined || query.address !== undefined;
    if (query.bbox && (hasPoint || query.radius !== undefined)) {
      context.addIssue({
        code: 'custom',
        path: ['bbox'],
        message: 'Usa "bbox" o bien un punto ("lat" y "lng", o "address") con "radius", pero no ambos.',
      });
    } else if (query.radius !== undefined && !hasPoint) {
      context.addIssue({ code: 'custom', path: ['radius'], message: 'Requiere "lat" y "lng", o bien "address".' });
    }
  });

function parse<T>(schema: z.ZodType<T>, query: unknown): T {
  const parsed = schema.safeParse(query);
  if (!parsed.success) {
    const fieldErrors = parsed.error.issues.flatMap((issue): FieldError[] =>
      issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => ({ field: key, message: 'Parámetro no reconocido.' }))
        : [{ field: issue.path.join('.'), message: issue.message }],
    );
    throw new HttpError('VALIDATION_FAILED', fieldErrors);
  }
  return parsed.data;
}

function toLocation({ lat, lng, address }: LocationQuery): LocationInput | undefined {
  if (lat !== undefined && lng !== undefined) return { coordinates: { lat, lng } };
  return address === undefined ? undefined : { address };
}

export function parseNearbyQuery(query: unknown): FindNearbyBusinessesInput {
  const data = parse(nearbyQuerySchema, query);
  const { radius, category, hasWebsite, limit } = data;
  return { location: toLocation(data), radiusMeters: radius, category, hasWebsite, limit };
}

export function parseLeadsQuery(query: unknown): FindLeadsInput {
  const data = parse(leadsQuerySchema, query);
  const { radius, category, minScore, limit } = data;
  return { location: toLocation(data), radiusMeters: radius, category, minScore, limit };
}

export function parseNationalQuery(query: unknown): ListNationalCompaniesInput {
  const data = parse(nationalQuerySchema, query);
  const { bbox, radius = RADIUS.default, category, limit } = data;
  const location = toLocation(data);
  const zone = bbox ? { bbox } : location && { location, radiusMeters: radius };
  return { category, limit, zone };
}
