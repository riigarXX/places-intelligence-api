import { CATEGORY_IDS } from '../../../domain/category.js';
import { PRIORITY_MIN_SCORE } from '../../../domain/lead-scoring.js';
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

const searchMetaSchema = z.object({
  location: nullableString().openapi({
    description: 'Dirección que ha interpretado el geocodificador; `null` si se enviaron coordenadas.',
  }),
  radius: z.number().int(),
  total: z.number().int().openapi({ description: 'Resultados que cumplen los filtros, antes de `limit`.' }),
  returned: z.number().int(),
  provider: z.enum(['osm', 'google', 'geoapify', 'overture']).openapi({
    description: 'Proveedor que ha respondido. Fuera de la zona descargada de Overture es el de respaldo.',
  }),
  attribution: z.string(),
});

export const nearbyResponseSchema = z
  .object({
    meta: searchMetaSchema.extend({
      center: coordinatesSchema(
        'Punto desde el que se ha buscado: las coordenadas enviadas o, con `address`, las que ha devuelto el geocodificador.',
      ),
    }),
    data: z.array(businessSchema),
  })
  .openapi('NearbyBusinessesResponse');

export type NearbyResponse = z.infer<typeof nearbyResponseSchema>;

const socialProfilesSchema = z.object({
  facebook: z.string().optional(),
  instagram: z.string().optional(),
  twitter: z.string().optional(),
  tiktok: z.string().optional(),
  youtube: z.string().optional(),
  linkedin: z.string().optional(),
});

export const leadSchema = z
  .object({
    rank: z.number().int().openapi({ description: 'Posición en el ranking, desde 1.' }),
    score: z.number().int().openapi({ description: 'De 0 a 100.', example: 95 }),
    priority: z.enum(['high', 'medium', 'low']).openapi({
      description: `\`high\`: ${PRIORITY_MIN_SCORE.high} o más. \`medium\`: ${PRIORITY_MIN_SCORE.medium} o más. \`low\`: el resto.`,
    }),
    reasons: z.array(z.string()).openapi({
      description: 'Qué ha sumado o restado puntos.',
      example: ['Sin página web (+40)', 'Tiene teléfono (+25)', 'Sector con mucho potencial (+20)'],
    }),
    name: z.string(),
    category: z.enum([...CATEGORY_IDS, 'other']),
    address: nullableString(),
    distanceMeters: z.number().int(),
    phone: nullableString(),
    email: nullableString(),
    website: nullableString().openapi({ description: 'Web propia; los perfiles de redes sociales no cuentan.' }),
    socialMedia: socialProfilesSchema
      .nullable()
      .openapi({ description: 'Solo cuando falta teléfono o email, como vía alternativa de contacto.' }),
    mapUrl: z.string(),
  })
  .openapi('Lead');

export const leadsResponseSchema = z
  .object({ meta: searchMetaSchema, data: z.array(leadSchema) })
  .openapi('LeadsResponse');

export type LeadsResponse = z.infer<typeof leadsResponseSchema>;

export const companySchema = z
  .object({
    rank: z.number().int().openapi({ description: 'Posición en la lista, desde 1.' }),
    name: z.string(),
    category: z.enum([...CATEGORY_IDS, 'other']),
    address: z.string().openapi({ example: 'Calle de Ejemplo, 1, 28004 Madrid' }),
    phone: z.string(),
    email: z.string(),
    website: z.string().openapi({
      description: 'Web propia, sin parámetros de seguimiento.',
      example: 'https://www.example.com/',
    }),
    socialMedia: socialProfilesSchema.openapi({ description: 'Al menos una red; solo aparecen las que constan.' }),
    coordinates: coordinatesSchema('Posición de la empresa.'),
    mapUrl: z.string(),
  })
  .openapi('Company');

export const nationalResponseSchema = z
  .object({
    meta: z.object({
      total: z.number().int().openapi({
        description: 'Empresas con la ficha completa que cumplen el filtro, antes de `limit`.',
      }),
      returned: z.number().int(),
      attribution: z.string(),
    }),
    data: z.array(companySchema),
  })
  .openapi('NationalCompaniesResponse');

export type NationalResponse = z.infer<typeof nationalResponseSchema>;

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
