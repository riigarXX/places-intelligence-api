import { z } from 'zod';
import type { Cache } from '../../../application/ports/cache.js';
import type { EmployeeDataProvider } from '../../../application/ports/employee-data-provider.js';
import { BusinessProviderUnavailableError } from '../../../domain/errors.js';
import { fetchJson } from '../shared/fetch-json.js';

export interface WikidataOptions {
  url: string;
  userAgent: string;
  timeoutMs: number;
  cacheTtlMs: number;
}

const BATCH_SIZE = 50;
const ENTITY_PREFIX = 'http://www.wikidata.org/entity/';
const PREFERRED_RANK = 'http://wikiba.se/ontology#PreferredRank';

const value = z.object({ value: z.string() });
const responseSchema = z.object({
  results: z.object({
    bindings: z.array(z.object({ item: value, count: value, rank: value, date: value.optional() })),
  }),
});

interface Statement {
  count: number;
  preferred: boolean;
  /** Fecha ISO del dato (P585); vacía si no consta. */
  date: string;
}

/** Consulta la propiedad P1128 (número de empleados) mediante el servicio SPARQL de Wikidata. */
export class WikidataEmployeeDataProvider implements EmployeeDataProvider {
  constructor(
    private readonly options: WikidataOptions,
    private readonly cache: Cache,
  ) {}

  async findEmployeeCounts(organizationIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    const missing: string[] = [];

    for (const id of new Set(organizationIds)) {
      // Se validan porque se interpolan en la consulta SPARQL.
      if (!/^Q\d+$/.test(id)) continue;
      const cached = this.cache.get<number | null>(`wikidata:${id}`);
      if (cached === undefined) missing.push(id);
      else if (cached !== null) counts.set(id, cached);
    }

    for (let start = 0; start < missing.length; start += BATCH_SIZE) {
      const batch = missing.slice(start, start + BATCH_SIZE);
      const found = await this.queryBatch(batch);
      for (const id of batch) {
        const count = found.get(id) ?? null;
        this.cache.set(`wikidata:${id}`, count, this.options.cacheTtlMs);
        if (count !== null) counts.set(id, count);
      }
    }

    return counts;
  }

  private async queryBatch(ids: string[]): Promise<Map<string, number>> {
    const query = `SELECT ?item ?count ?rank ?date WHERE {
  VALUES ?item { ${ids.map((id) => `wd:${id}`).join(' ')} }
  ?item p:P1128 ?statement.
  ?statement ps:P1128 ?count; wikibase:rank ?rank.
  FILTER(?rank != wikibase:DeprecatedRank)
  OPTIONAL { ?statement pq:P585 ?date. }
}`;
    const params = new URLSearchParams({ query, format: 'json' });

    const payload = await fetchJson(`${this.options.url}?${params}`, {
      service: 'Wikidata',
      headers: { Accept: 'application/sparql-results+json' },
      timeoutMs: this.options.timeoutMs,
      userAgent: this.options.userAgent,
      // El caso de uso absorbe este error: la búsqueda continúa sin datos de empleados.
      unavailable: (options) => new BusinessProviderUnavailableError(options),
    });

    const best = new Map<string, Statement>();
    for (const binding of responseSchema.parse(payload).results.bindings) {
      const id = binding.item.value.replace(ENTITY_PREFIX, '');
      const statement: Statement = {
        count: Number(binding.count.value),
        preferred: binding.rank.value === PREFERRED_RANK,
        date: binding.date?.value ?? '',
      };
      if (!Number.isInteger(statement.count) || statement.count < 0) continue;
      const current = best.get(id);
      if (!current || isBetter(statement, current)) best.set(id, statement);
    }

    return new Map([...best].map(([id, statement]) => [id, statement.count]));
  }
}

/** Manda el rango "preferred"; a igual rango, el dato más reciente. */
function isBetter(candidate: Statement, current: Statement): boolean {
  if (candidate.preferred !== current.preferred) return candidate.preferred;
  return candidate.date > current.date;
}
