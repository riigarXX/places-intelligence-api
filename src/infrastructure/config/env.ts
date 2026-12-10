import { z } from 'zod';

const url = (fallback: string) => z.url({ protocol: /^https?$/, error: 'debe ser una URL http(s)' }).default(fallback);

const integer = (fallback: number, min: number, max = Number.MAX_SAFE_INTEGER) =>
  z.coerce
    .number({ error: 'debe ser un número' })
    .int('debe ser un número entero')
    .min(min, `debe ser como mínimo ${min}`)
    .max(max, `debe ser como máximo ${max}`)
    .default(fallback);

const apiKeys = z
  .string()
  .transform((value) => value.split(',').map((key) => key.trim()).filter(Boolean))
  .pipe(
    z
      .array(z.string().regex(/^[\x21-\x7e]{16,}$/, 'cada clave debe tener al menos 16 caracteres, sin espacios'))
      .min(1, 'no contiene ninguna clave'),
  )
  .default([]);

const overtureSettings = {
  OVERTURE_DATA_DIR: z.string().default('data/overture'),
  OVERTURE_RELEASE: z.string().default('2026-11-18.0'),
};

const envSchema = z
  .object({
    ...overtureSettings,
    OVERTURE_MIN_CONFIDENCE: z.coerce
      .number({ error: 'debe ser un número entre 0 y 1' })
      .min(0, 'debe ser un número entre 0 y 1')
      .max(1, 'debe ser un número entre 0 y 1')
      .default(0.7),
    DUCKDB_MEMORY_LIMIT: z
      .string()
      .regex(/^\d+(\.\d+)?\s?(KB|MB|GB|KiB|MiB|GiB)$/i, 'debe ser un tamaño con unidad, por ejemplo "256MB"')
      .optional(),
    API_KEYS: apiKeys,
    PORT: integer(3000, 0, 65535),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    BUSINESS_PROVIDER: z
      .enum(['osm', 'google', 'geoapify', 'overture'], { error: 'debe ser "osm", "google", "geoapify" u "overture"' })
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
  });

type ParsedEnv = z.infer<typeof envSchema>;

export type Env = Omit<ParsedEnv, 'BUSINESS_PROVIDER'> & {
  BUSINESS_PROVIDER: NonNullable<ParsedEnv['BUSINESS_PROVIDER']>;
};

function defaultProvider(env: ParsedEnv, hasOvertureData: (directory: string) => boolean) {
  if (env.GOOGLE_PLACES_API_KEY) return 'google';
  if (hasOvertureData(env.OVERTURE_DATA_DIR)) return 'overture';
  return env.GEOAPIFY_API_KEY ? 'geoapify' : 'osm';
}

export class ConfigurationError extends Error {
  override name = 'ConfigurationError';
}

/** Una variable vacía (`CLAVE=` en .env) equivale a no definida. */
function definedOnly(source: Record<string, string | undefined>) {
  return Object.fromEntries(
    Object.entries(source)
      .map(([key, value]) => [key, value?.trim()] as const)
      .filter(([, value]) => value),
  );
}

/** Variables que necesita el comando de descarga, sin exigir el resto de la configuración. */
export function loadOvertureSettings(source: Record<string, string | undefined>) {
  return z.object(overtureSettings).parse(definedOnly(source));
}

export function loadEnv(
  source: Record<string, string | undefined>,
  hasOvertureData: (directory: string) => boolean = () => false,
): Env {
  const parsed = envSchema.safeParse(definedOnly(source));
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
    throw new ConfigurationError(`Configuración no válida:\n${problems.join('\n')}`);
  }
  const env = parsed.data;
  return { ...env, BUSINESS_PROVIDER: env.BUSINESS_PROVIDER ?? defaultProvider(env, hasOvertureData) };
}
