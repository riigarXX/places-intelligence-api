import { z } from 'zod';
import type {
  BusinessCandidate,
  BusinessProvider,
  BusinessSearchQuery,
} from '../../../application/ports/business-provider.js';
import type { Cache } from '../../../application/ports/cache.js';
import { BusinessProviderUnavailableError } from '../../../domain/errors.js';
import { fetchJson } from '../shared/fetch-json.js';
import { geoapifyCategoriesFor } from './geoapify-categories.js';
import { featureSchema, toGeoapifyCandidate } from './geoapify-mapper.js';

export interface GeoapifyOptions {
  apiKey: string;
  url: string;
  userAgent: string;
  timeoutMs: number;
  cacheTtlMs: number;
  /** Lugares pedidos por búsqueda. Geoapify cobra 1 crédito por cada 20 devueltos. */
  maxResults: number;
}

const responseSchema = z.object({ features: z.array(featureSchema) });

export class GeoapifyBusinessProvider implements BusinessProvider {
  readonly name = 'geoapify';
  readonly attribution =
    'Powered by Geoapify (https://www.geoapify.com/). Datos © colaboradores de OpenStreetMap, licencia ODbL (https://www.openstreetmap.org/copyright). Datos de empleados: OpenStreetMap y Wikidata (CC0).';

  constructor(
    private readonly options: GeoapifyOptions,
    private readonly cache: Cache,
  ) {}

  async search({ center, radiusMeters, category }: BusinessSearchQuery): Promise<BusinessCandidate[]> {
    const cacheKey = `geoapify:${center.lat.toFixed(5)},${center.lng.toFixed(5)}:${radiusMeters}:${category ?? 'all'}`;
    const cached = this.cache.get<BusinessCandidate[]>(cacheKey);
    if (cached) return cached;

    const point = `${center.lng},${center.lat}`;
    const url = new URL(this.options.url);
    url.search = new URLSearchParams({
      categories: geoapifyCategoriesFor(category).join(','),
      conditions: 'named',
      filter: `circle:${point},${radiusMeters}`,
      bias: `proximity:${point}`,
      limit: String(this.options.maxResults),
    }).toString();

    const payload = await fetchJson(url.href, {
      service: 'Geoapify',
      // La clave va en una cabecera para que no aparezca en URLs ni en logs.
      headers: { 'x-api-key': this.options.apiKey },
      timeoutMs: this.options.timeoutMs,
      userAgent: this.options.userAgent,
      unavailable: (options) => new BusinessProviderUnavailableError(options),
    });

    const parsed = responseSchema.safeParse(payload);
    if (!parsed.success) throw new BusinessProviderUnavailableError({ cause: parsed.error });

    const candidates = parsed.data.features
      .map((feature) => toGeoapifyCandidate(feature.properties, category))
      .filter((candidate) => candidate !== null)
      .filter((candidate) => candidate.category !== 'other');

    this.cache.set(cacheKey, candidates, this.options.cacheTtlMs);
    return candidates;
  }
}
