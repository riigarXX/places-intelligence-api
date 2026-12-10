import type { BusinessProvider } from './application/ports/business-provider.js';
import type { Cache } from './application/ports/cache.js';
import { FindNearbyBusinesses } from './application/use-cases/find-nearby-businesses.js';
import { ListCategories } from './application/use-cases/list-categories.js';
import { InMemoryCache } from './infrastructure/cache/in-memory-cache.js';
import type { Env } from './infrastructure/config/env.js';
import type { Logger } from './infrastructure/logging/logger.js';
import { GeoapifyBusinessProvider } from './infrastructure/providers/geoapify/geoapify-business-provider.js';
import { GooglePlacesBusinessProvider } from './infrastructure/providers/google-places/google-places-business-provider.js';
import { NominatimGeocoder } from './infrastructure/providers/nominatim/nominatim-geocoder.js';
import { OverpassBusinessProvider } from './infrastructure/providers/overpass/overpass-business-provider.js';
import { WikidataEmployeeDataProvider } from './infrastructure/providers/wikidata/wikidata-employee-data-provider.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function createBusinessProvider(env: Env, cache: Cache): BusinessProvider {
  // `loadEnv` garantiza que hay clave cuando se elige Google o Geoapify.
  if (env.BUSINESS_PROVIDER === 'google' && env.GOOGLE_PLACES_API_KEY) {
    return new GooglePlacesBusinessProvider({
      apiKey: env.GOOGLE_PLACES_API_KEY,
      url: env.GOOGLE_PLACES_URL,
      userAgent: env.USER_AGENT,
      timeoutMs: env.REQUEST_TIMEOUT_MS,
    });
  }
  if (env.BUSINESS_PROVIDER === 'geoapify' && env.GEOAPIFY_API_KEY) {
    return new GeoapifyBusinessProvider(
      {
        apiKey: env.GEOAPIFY_API_KEY,
        url: env.GEOAPIFY_URL,
        userAgent: env.USER_AGENT,
        timeoutMs: env.REQUEST_TIMEOUT_MS,
        cacheTtlMs: env.CACHE_TTL_SECONDS * 1000,
        maxResults: env.GEOAPIFY_MAX_RESULTS,
      },
      cache,
    );
  }
  return new OverpassBusinessProvider(
    {
      url: env.OVERPASS_URL,
      userAgent: env.USER_AGENT,
      timeoutMs: env.OVERPASS_TIMEOUT_MS,
      cacheTtlMs: env.CACHE_TTL_SECONDS * 1000,
    },
    cache,
  );
}

export function createContainer(env: Env, logger: Logger) {
  const cache = new InMemoryCache(env.CACHE_MAX_ENTRIES);
  // Direcciones y plantillas cambian muy poco: se guardan un día, salvo que la caché esté desactivada.
  const longTtlMs = env.CACHE_TTL_SECONDS === 0 ? 0 : DAY_MS;
  const businessProvider = createBusinessProvider(env, cache);

  const geocoder = new NominatimGeocoder(
    {
      url: env.NOMINATIM_URL,
      userAgent: env.USER_AGENT,
      timeoutMs: env.REQUEST_TIMEOUT_MS,
      cacheTtlMs: longTtlMs,
      minIntervalMs: 1100,
    },
    cache,
  );

  const employeeDataProvider = new WikidataEmployeeDataProvider(
    {
      url: env.WIKIDATA_SPARQL_URL,
      userAgent: env.USER_AGENT,
      timeoutMs: env.REQUEST_TIMEOUT_MS,
      cacheTtlMs: longTtlMs,
    },
    cache,
  );

  return {
    providerName: businessProvider.name,
    useCases: {
      findNearbyBusinesses: new FindNearbyBusinesses({
        businessProvider,
        geocoder,
        employeeDataProvider,
        onEmployeeLookupError: (error) => logger.warn({ err: error }, 'No se pudieron consultar los empleados'),
      }),
      listCategories: new ListCategories(),
    },
  };
}
