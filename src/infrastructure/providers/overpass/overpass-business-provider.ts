import { z } from 'zod';
import type {
  BusinessCandidate,
  BusinessProvider,
  BusinessSearchQuery,
} from '../../../application/ports/business-provider.js';
import type { Cache } from '../../../application/ports/cache.js';
import { BusinessProviderUnavailableError, ProviderTimeoutError } from '../../../domain/errors.js';
import { fetchJson } from '../shared/fetch-json.js';
import { overpassFilters } from './osm-categories.js';
import { toBusinessCandidate } from './osm-mapper.js';
import { withRetry } from './with-retry.js';

export interface OverpassOptions {
  url: string;
  userAgent: string;
  /** Tiempo máximo total de una búsqueda, incluidos los reintentos y sus esperas. */
  timeoutMs: number;
  cacheTtlMs: number;
  /** Sustituible en los tests para no esperar de verdad. */
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const responseSchema = z.object({
  remark: z.string().optional(),
  elements: z.array(
    z.object({
      type: z.enum(['node', 'way', 'relation']),
      id: z.number(),
      lat: z.number().optional(),
      lon: z.number().optional(),
      center: z.object({ lat: z.number(), lon: z.number() }).optional(),
      tags: z.record(z.string(), z.string()).optional(),
    }),
  ),
});

export class OverpassBusinessProvider implements BusinessProvider {
  readonly name = 'osm';
  readonly attribution =
    'Datos © colaboradores de OpenStreetMap, licencia ODbL (https://www.openstreetmap.org/copyright). Datos de empleados: OpenStreetMap y Wikidata (CC0).';

  constructor(
    private readonly options: OverpassOptions,
    private readonly cache: Cache,
  ) {}

  async search(query: BusinessSearchQuery): Promise<BusinessCandidate[]> {
    const { center, radiusMeters, category } = query;
    const cacheKey = `overpass:${center.lat.toFixed(5)},${center.lng.toFixed(5)}:${radiusMeters}:${category ?? 'all'}`;
    const cached = this.cache.get<BusinessCandidate[]>(cacheKey);
    if (cached) return cached;

    const body = new URLSearchParams({ data: this.buildQuery(query) }).toString();
    const payload = await withRetry(
      (timeoutMs) =>
        fetchJson(this.options.url, {
          service: 'Overpass',
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
          timeoutMs,
          userAgent: this.options.userAgent,
          unavailable: (options) => new BusinessProviderUnavailableError(options),
        }),
      { budgetMs: this.options.timeoutMs, sleep: this.options.sleep ?? wait },
    );

    const parsed = responseSchema.safeParse(payload);
    if (!parsed.success) throw new BusinessProviderUnavailableError({ cause: parsed.error });

    // Overpass responde 200 con resultados parciales cuando la consulta falla a medias.
    const { remark, elements } = parsed.data;
    if (remark && /runtime error/i.test(remark)) {
      const cause = new Error(`Overpass: ${remark}`);
      if (/timed out/i.test(remark)) throw new ProviderTimeoutError({ cause });
      throw new BusinessProviderUnavailableError({ cause });
    }

    const candidates = elements
      .map(toBusinessCandidate)
      .filter((candidate) => candidate !== null)
      .filter((candidate) => candidate.category !== 'other')
      // La consulta puede traer elementos que, por sus otras etiquetas, pertenecen a otra categoría.
      .filter((candidate) => !category || candidate.category === category);

    this.cache.set(cacheKey, candidates, this.options.cacheTtlMs);
    return candidates;
  }

  private buildQuery({ center, radiusMeters, category }: BusinessSearchQuery): string {
    const serverTimeout = Math.max(1, Math.floor(this.options.timeoutMs / 1000) - 2);
    const around = `(around:${radiusMeters},${center.lat},${center.lng})`;
    const statements = overpassFilters(category)
      .map((filter) => `  nwr${filter}["name"]${around};`)
      .join('\n');
    return `[out:json][timeout:${serverTimeout}];\n(\n${statements}\n);\nout center;`;
  }
}
