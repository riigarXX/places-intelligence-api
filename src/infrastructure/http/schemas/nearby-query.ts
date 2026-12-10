import { CATEGORY_IDS } from '../../../domain/category.js';
import type { FindNearbyBusinessesInput, LocationInput } from '../../../application/use-cases/find-nearby-businesses.js';
import type { FieldError } from '../error-catalog.js';
import { HttpError } from '../http-errors.js';
import { z } from './zod.js';

export const RADIUS = { default: 500, min: 1, max: 5000 } as const;
export const LIMIT = { default: 20, min: 1, max: 50 } as const;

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

export const nearbyQuerySchema = z
  .strictObject({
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
    hasWebsite: z
      .enum(['true', 'false'], { error: 'Debe ser "true" o "false".' })
      .transform((value) => value === 'true')
      .optional()
      .openapi({
        type: 'boolean',
        description: '`true`: solo negocios con web publicada. `false`: solo sin web publicada en la fuente.',
      }),
    limit: numeric(integerBetween(LIMIT.min, LIMIT.max))
      .default(LIMIT.default)
      .openapi({
        type: 'integer',
        minimum: LIMIT.min,
        maximum: LIMIT.max,
        default: LIMIT.default,
        description: 'Número máximo de resultados. Con Google nunca se superan 20.',
      }),
  })
  .superRefine((query, context) => {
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
  });

export function parseNearbyQuery(query: unknown): FindNearbyBusinessesInput {
  const parsed = nearbyQuerySchema.safeParse(query);
  if (!parsed.success) {
    const fieldErrors = parsed.error.issues.flatMap((issue): FieldError[] =>
      issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => ({ field: key, message: 'Parámetro no reconocido.' }))
        : [{ field: issue.path.join('.'), message: issue.message }],
    );
    throw new HttpError('VALIDATION_FAILED', fieldErrors);
  }

  const { lat, lng, address, radius, category, hasWebsite, limit } = parsed.data;
  let location: LocationInput | undefined;
  if (lat !== undefined && lng !== undefined) location = { coordinates: { lat, lng } };
  else if (address !== undefined) location = { address };

  return { location, radiusMeters: radius, category, hasWebsite, limit };
}
