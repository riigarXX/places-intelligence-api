import { describe, expect, it } from 'vitest';
import { InMemoryCache } from '../src/infrastructure/cache/in-memory-cache.js';
import { WikidataEmployeeDataProvider } from '../src/infrastructure/providers/wikidata/wikidata-employee-data-provider.js';
import { mockFetch } from './helpers.js';

const createProvider = () =>
  new WikidataEmployeeDataProvider(
    { url: 'https://wikidata.test/sparql', userAgent: 'test-agent', timeoutMs: 5000, cacheTtlMs: 60_000 },
    new InMemoryCache(500),
  );

function binding(id: string, count: number, rank: 'Normal' | 'Preferred', date?: string) {
  return {
    item: { value: `http://www.wikidata.org/entity/${id}` },
    count: { value: String(count) },
    rank: { value: `http://wikiba.se/ontology#${rank}Rank` },
    ...(date ? { date: { value: date } } : {}),
  };
}

describe('WikidataEmployeeDataProvider', () => {
  it('prefiere el rango "preferred" y, a igual rango, el dato más reciente', async () => {
    mockFetch({
      results: {
        bindings: [
          binding('Q1', 100, 'Normal', '2024-01-01T00:00:00Z'),
          binding('Q1', 80, 'Preferred', '2020-01-01T00:00:00Z'),
          binding('Q2', 10, 'Normal'),
          binding('Q2', 30, 'Normal', '2023-01-01T00:00:00Z'),
          binding('Q2', 20, 'Normal', '2021-01-01T00:00:00Z'),
        ],
      },
    });

    const counts = await createProvider().findEmployeeCounts(['Q1', 'Q2', 'Q3']);

    expect(counts).toEqual(new Map([['Q1', 80], ['Q2', 30]]));
  });

  it('agrupa en lotes de 50, ignora identificadores no válidos y cachea también las ausencias', async () => {
    const fetchMock = mockFetch({ results: { bindings: [] } });
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ results: { bindings: [] } })));
    const provider = createProvider();
    const ids = Array.from({ length: 60 }, (_, index) => `Q${index + 1}`);

    await provider.findEmployeeCounts([...ids, 'Q1} DROP', 'not-an-id']);
    await provider.findEmployeeCounts(ids);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(String(fetchMock.mock.calls[0]![0]))).not.toContain('DROP');
  });

  it('propaga el fallo para que el caso de uso decida', async () => {
    mockFetch({}, 500);

    await expect(createProvider().findEmployeeCounts(['Q1'])).rejects.toThrow();
  });
});
