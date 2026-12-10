import { z } from 'zod';

const url = (fallback: string) => z.url({ protocol: /^https?$/, error: 'debe ser una URL http(s)' }).default(fallback);

const integer = (fallback: number, min: number, max = Number.MAX_SAFE_INTEGER) =>
  z.coerce
    .number({ error: 'debe ser un número' })
    .int('debe ser un número entero')
    .min(min, `debe ser como mínimo ${min}`)
    .max(max, `debe ser como máximo ${max}`)
    .default(fallback);

function defaultProvider(keys: { GOOGLE_PLACES_API_KEY?: string | undefined; GEOAPIFY_API_KEY?: string | undefined }) {
  if (keys.GOOGLE_PLACES_API_KEY) return 'google';
  return keys.GEOAPIFY_API_KEY ? 'geoapify' : 'osm';
}

const envSchema = z
  .object({
    PORT: integer(3000, 0, 65535),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    BUSINESS_PROVIDER: z
      .enum(['osm', 'google', 'geoapify'], { error: 'debe ser "osm", "google" o "geoapify"' })
      .optional(),
    // Se restringe a ASCII visible: un carácter inválido haría que `fetch` incluyera la clave en su error.
    GEOAPIFY_API_KEY: z.string().regex(/^[\x21-\x7e]+$/, 'contiene caracteres no válidos').optional(),
    GEOAPIFY_URL: url('https://api.geoapify.com/v2/places'),
    GEOAPIFY_MAX_RESULTS: integer(100, 50, 500),
    GOOGLE_PLACES_API_KEY: z.string().optional(),
    GOOGLE_PLACES_URL: url('https://places.googleapis.com/v1/places:searchNearby'),
    OVERPASS_URL: url('https://overpass-api.de/api/interpreter'),
    NOMINATIM_URL: url('https://nominatim.openstreetmap.org'),
    WIKIDATA_SPARQL_URL: url('https://query.wikidata.org/sparql'),
    USER_AGENT: z.string().default('nearby-business-api/1.0'),
    REQUEST_TIMEOUT_MS: integer(10_000, 100),
    OVERPASS_TIMEOUT_MS: integer(30_000, 1000),
    CACHE_TTL_SECONDS: integer(300, 0),
    CACHE_MAX_ENTRIES: integer(500, 0),
    RATE_LIMIT_WINDOW_MS: integer(60_000, 1000),
    RATE_LIMIT_MAX: integer(60, 1),
    CORS_ORIGIN: z.string().default('*'),
    TRUST_PROXY_HOPS: integer(0, 0, 10),
  })
  .superRefine((env, context) => {
    if (env.BUSINESS_PROVIDER === 'google' && !env.GOOGLE_PLACES_API_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['GOOGLE_PLACES_API_KEY'],
        message:
          'es obligatoria con BUSINESS_PROVIDER=google. Define la clave o usa BUSINESS_PROVIDER=osm (no requiere registro)',
      });
    }
    if (env.BUSINESS_PROVIDER === 'geoapify' && !env.GEOAPIFY_API_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['GEOAPIFY_API_KEY'],
        message:
          'es obligatoria con BUSINESS_PROVIDER=geoapify. Consigue una clave gratuita en https://myprojects.geoapify.com/ o usa BUSINESS_PROVIDER=osm',
      });
    }
  })
  .transform((env) => ({
    ...env,
    BUSINESS_PROVIDER: env.BUSINESS_PROVIDER ?? defaultProvider(env),
  }));

export type Env = z.infer<typeof envSchema>;

export class ConfigurationError extends Error {
  override name = 'ConfigurationError';
}

export function loadEnv(source: Record<string, string | undefined>): Env {
  // Una variable vacía (`CLAVE=` en .env) equivale a no definida.
  const defined = Object.fromEntries(
    Object.entries(source)
      .map(([key, value]) => [key, value?.trim()] as const)
      .filter(([, value]) => value),
  );
  const parsed = envSchema.safeParse(defined);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
    throw new ConfigurationError(`Configuración no válida:\n${problems.join('\n')}`);
  }
  return parsed.data;
}
