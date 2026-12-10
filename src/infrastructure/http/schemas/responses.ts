import { CATEGORY_IDS } from '../../../domain/category.js';
import { ERROR_CATALOG, type ErrorCode } from '../error-catalog.js';
import { z } from './zod.js';

const nullableString = () => z.string().nullable();

const coordinatesSchema = (description: string) =>
  z
    .object({
      lat: z.number().openapi({ description: 'Latitud en grados decimales (WGS 84).', example: 40.4168 }),
      lng: z.number().openapi({ description: 'Longitud en grados decimales (WGS 84).', example: -3.7038 }),
    })
    .openapi({ description });

export const businessSchema = z
  .object({
    name: z.string(),
    category: z.enum([...CATEGORY_IDS, 'other']),
    address: nullableString(),
    coordinates: coordinatesSchema('Posición del negocio.'),
    distanceMeters: z.number().int(),
    phone: nullableString(),
    email: nullableString(),
    website: nullableString().openapi({
      description: 'Sin parámetros de seguimiento. `null` significa que no consta en la fuente.',
      example: 'https://www.example.com/',
    }),
    employees: z.number().int().nullable().openapi({
      description:
        'Número de empleados publicado, nunca estimado. En cadenas es el total de la empresa, no el de ese local. `null` si no se conoce.',
    }),
    mapUrl: z.string(),
  })
  .openapi('Business');

export const nearbyResponseSchema = z
  .object({
    meta: z.object({
      location: nullableString().openapi({
        description: 'Dirección que ha interpretado el geocodificador; `null` si se enviaron coordenadas.',
      }),
      center: coordinatesSchema(
        'Punto desde el que se ha buscado: las coordenadas enviadas o, con `address`, las que ha devuelto el geocodificador.',
      ),
      radius: z.number().int(),
      total: z.number().int().openapi({ description: 'Negocios que cumplen los filtros, antes de `limit`.' }),
      returned: z.number().int(),
      provider: z.enum(['osm', 'google', 'geoapify', 'overture']).openapi({
        description: 'Proveedor que ha respondido. Fuera de la zona descargada de Overture es el de respaldo.',
      }),
      attribution: z.string(),
    }),
    data: z.array(businessSchema),
  })
  .openapi('NearbyBusinessesResponse');

export type NearbyResponse = z.infer<typeof nearbyResponseSchema>;

export const categoriesResponseSchema = z
  .object({ data: z.array(z.object({ id: z.enum(CATEGORY_IDS), name: z.string() })) })
  .openapi('CategoriesResponse');

export const healthResponseSchema = z
  .object({
    status: z.literal('ok'),
    provider: z.enum(['osm', 'google', 'geoapify', 'overture']),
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
