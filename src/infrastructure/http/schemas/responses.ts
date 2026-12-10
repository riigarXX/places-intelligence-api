import { CATEGORY_IDS } from '../../../domain/category.js';
import { ERROR_CATALOG, type ErrorCode } from '../error-catalog.js';
import { z } from './zod.js';

const nullableString = () => z.string().nullable();

const coordinatesSchema = z.object({ lat: z.number(), lng: z.number() }).openapi('Coordinates');

export const businessSchema = z
  .object({
    id: z.string().openapi({ example: 'osm:node/123456789' }),
    name: z.string(),
    category: z.enum([...CATEGORY_IDS, 'other']),
    distanceMeters: z.number().int(),
    coordinates: coordinatesSchema,
    address: nullableString(),
    phone: nullableString(),
    email: nullableString(),
    website: z.object({
      available: z.boolean().openapi({ description: '`false` significa que no consta en la fuente.' }),
      url: nullableString(),
    }),
    employees: z
      .object({
        known: z.boolean(),
        count: z.number().int().nullable(),
        scope: z.enum(['location', 'organization']).nullable().openapi({
          description: '`location`: ese local. `organization`: toda la empresa o cadena.',
        }),
        source: z.enum(['openstreetmap', 'wikidata']).nullable(),
      })
      .openapi({ description: 'Solo datos publicados; nunca estimaciones.' }),
    openingHours: nullableString(),
    rating: z
      .object({ score: z.number(), reviews: z.number().int() })
      .nullable()
      .openapi({ description: 'Solo con Google Places.' }),
    socialMedia: z
      .object({
        facebook: nullableString(),
        instagram: nullableString(),
        twitter: nullableString(),
        tiktok: nullableString(),
        youtube: nullableString(),
        linkedin: nullableString(),
      })
      .nullable(),
    wheelchairAccessible: z.boolean().nullable(),
    brand: nullableString(),
    mapUrl: z.string(),
  })
  .openapi('Business');

export const nearbyResponseSchema = z
  .object({
    meta: z.object({
      center: coordinatesSchema,
      resolvedAddress: nullableString().openapi({
        description: 'Dirección que ha interpretado el geocodificador; `null` si se enviaron coordenadas.',
      }),
      radius: z.number().int(),
      total: z.number().int().openapi({ description: 'Negocios que cumplen los filtros, antes de `limit`.' }),
      returned: z.number().int(),
      provider: z.enum(['osm', 'google', 'geoapify']),
      attribution: z.string(),
    }),
    data: z.array(businessSchema),
  })
  .openapi('NearbyBusinessesResponse');

export const categoriesResponseSchema = z
  .object({ data: z.array(z.object({ id: z.enum(CATEGORY_IDS), name: z.string() })) })
  .openapi('CategoriesResponse');

export const healthResponseSchema = z
  .object({
    status: z.literal('ok'),
    provider: z.enum(['osm', 'google', 'geoapify']),
    uptimeSeconds: z.number().int(),
  })
  .openapi('HealthResponse');

export const problemSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.number().int(),
    code: z.enum(Object.keys(ERROR_CATALOG) as [ErrorCode, ...ErrorCode[]]),
    detail: z.string(),
    instance: z.string(),
    requestId: z.string(),
    errors: z
      .array(z.object({ field: z.string(), message: z.string() }))
      .optional()
      .openapi({ description: 'Solo en `VALIDATION_FAILED`.' }),
  })
  .openapi('Problem', { description: 'Problem Details (RFC 9457).' });
