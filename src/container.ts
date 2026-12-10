import { DuckDBInstance } from '@duckdb/node-api';
import type { BusinessProvider } from './application/ports/business-provider.js';
import type { Cache } from './application/ports/cache.js';
import { FindLeads } from './application/use-cases/find-leads.js';
import { FindNearbyBusinesses } from './application/use-cases/find-nearby-businesses.js';
import { ListCategories } from './application/use-cases/list-categories.js';
import { ListNationalCompanies } from './application/use-cases/list-national-companies.js';
import { InMemoryCache } from './infrastructure/cache/in-memory-cache.js';
import { ConfigurationError, type Env } from './infrastructure/config/env.js';
import { DnsCybersecurityInspector } from './infrastructure/dns/dns-cybersecurity-inspector.js';
import { createNodeDnsLookup, type DnsLookup } from './infrastructure/dns/node-dns-lookup.js';
import type { Logger } from './infrastructure/logging/logger.js';
import { CoverageFallbackProvider } from './infrastructure/providers/coverage-fallback-provider.js';
import { GeoapifyBusinessProvider } from './infrastructure/providers/geoapify/geoapify-business-provider.js';
import { GooglePlacesBusinessProvider } from './infrastructure/providers/google-places/google-places-business-provider.js';
import { NominatimGeocoder } from './infrastructure/providers/nominatim/nominatim-geocoder.js';
import { OverpassBusinessProvider } from './infrastructure/providers/overpass/overpass-business-provider.js';
import { OvertureBusinessProvider } from './infrastructure/providers/overture/overture-business-provider.js';
import { OvertureCompanyDirectory } from './infrastructure/providers/overture/overture-company-directory.js';
import { loadDatasets, NATIONAL_AREA, nationalDirectory } from './infrastructure/providers/overture/overture-dataset.js';
import { WikidataEmployeeDataProvider } from './infrastructure/providers/wikidata/wikidata-employee-data-provider.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const DNS_LIMITS = { concurrency: 40, queryTimeoutMs: 3000, deadlineMs: 12_000, interactiveDeadlineMs: 5000 };
const DNS_FAILURE_TTL_MS = 5 * 60 * 1000;
/** Caben las consultas de varios miles de empresas (unas seis por cada una). */
const DNS_CACHE_MAX_ENTRIES = 20_000;

async function readDatasets(database: DuckDBInstance, directory: string, logger: Logger) {
  const connection = await database.connect();
  const datasets = await loadDatasets(connection, directory, (file, error) =>
    logger.warn({ err: error, file }, 'Fichero de Overture no reconocido; descárgalo de nuevo'),
  );
  connection.closeSync();
  for (const { area, release, bbox } of datasets) logger.info({ area, release, bbox }, 'Datos de Overture cargados');
  return datasets;
}

async function createOvertureProvider(
  env: Env,
  database: DuckDBInstance,
  cache: Cache,
  logger: Logger,
): Promise<BusinessProvider> {
  const datasets = await readDatasets(database, env.OVERTURE_DATA_DIR, logger);

  if (datasets.length === 0) {
    throw new ConfigurationError(
      `No hay datos de Overture en "${env.OVERTURE_DATA_DIR}". Descárgalos con: npm run data:download -- madrid`,
    );
  }

  const fallbackName = env.GEOAPIFY_API_KEY ? 'geoapify' : 'osm';
  return new CoverageFallbackProvider(
    new OvertureBusinessProvider(database, datasets, env.OVERTURE_MIN_CONFIDENCE),
    createRemoteProvider(env, cache, fallbackName),
  );
}

function createRemoteProvider(env: Env, cache: Cache, name: 'osm' | 'google' | 'geoapify'): BusinessProvider {
  // `loadEnv` garantiza que hay clave cuando se elige Google o Geoapify.
  if (name === 'google' && env.GOOGLE_PLACES_API_KEY) {
    return new GooglePlacesBusinessProvider({
      apiKey: env.GOOGLE_PLACES_API_KEY,
      url: env.GOOGLE_PLACES_URL,
      userAgent: env.USER_AGENT,
      timeoutMs: env.REQUEST_TIMEOUT_MS,
    });
  }
  if (name === 'geoapify' && env.GEOAPIFY_API_KEY) {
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

export async function createContainer(
  env: Env,
  logger: Logger,
  // Sustituible para que los tests no usen la red.
  dnsLookup: DnsLookup = createNodeDnsLookup(DNS_LIMITS.queryTimeoutMs / 2),
) {
  const cache = new InMemoryCache(env.CACHE_MAX_ENTRIES);
  // Direcciones y plantillas cambian muy poco: se guardan un día, salvo que la caché esté desactivada.
  const longTtlMs = env.CACHE_TTL_SECONDS === 0 ? 0 : DAY_MS;
  // Compartida, para que el límite de memoria cubra todas las consultas.
  const database = await DuckDBInstance.create(
    ':memory:',
    env.DUCKDB_MEMORY_LIMIT ? { memory_limit: env.DUCKDB_MEMORY_LIMIT } : {},
  );
  const businessProvider =
    env.BUSINESS_PROVIDER === 'overture'
      ? await createOvertureProvider(env, database, cache, logger)
      : createRemoteProvider(env, cache, env.BUSINESS_PROVIDER);

  // Los datos nacionales son independientes del proveedor de búsqueda y opcionales.
  const nationalDatasets = await readDatasets(database, nationalDirectory(env.OVERTURE_DATA_DIR), logger);
  const companyDirectory = new OvertureCompanyDirectory(
    database,
    nationalDatasets.find((dataset) => dataset.area === NATIONAL_AREA),
    env.OVERTURE_MIN_CONFIDENCE,
  );

  // Con caché propia: una sola lista de empresas llenaría la compartida.
  const cybersecurityInspector = new DnsCybersecurityInspector(
    dnsLookup,
    new InMemoryCache(DNS_CACHE_MAX_ENTRIES),
    { ...DNS_LIMITS, cacheTtlMs: longTtlMs, failureCacheTtlMs: Math.min(longTtlMs, DNS_FAILURE_TTL_MS) },
  );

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
      findLeads: new FindLeads({ businessProvider, geocoder }),
      listNationalCompanies: new ListNationalCompanies({ companyDirectory, cybersecurityInspector, geocoder }),
      listCategories: new ListCategories(),
    },
  };
}
