import type { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { z } from 'zod';
import type {
  BusinessCandidate,
  BusinessProvider,
  BusinessSearchQuery,
} from '../../../application/ports/business-provider.js';
import type { SocialMedia } from '../../../domain/business.js';
import { BusinessProviderUnavailableError } from '../../../domain/errors.js';
import { toWebUrl } from '../shared/normalize.js';
import { toCategory } from './overture-categories.js';
import { boundingBoxAround, contains, type Dataset } from './overture-dataset.js';

const text = z.string().nullable();

const rowSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  lat: z.number(),
  lng: z.number(),
  website: text,
  social_urls: z.array(text).nullable(),
  phone: text,
  email: text,
  street: text,
  postcode: text,
  locality: text,
  brand: text,
  brand_wikidata: text,
});

type Row = z.infer<typeof rowSchema>;

const DISTANCE_SQL = `2 * 6371000 * asin(least(1, sqrt(
  pow(sin(radians(lat - $lat) / 2), 2) +
  cos(radians($lat)) * cos(radians(lat)) * pow(sin(radians(lng - $lng) / 2), 2)
)))`;

/** Consulta con DuckDB los datos de Overture Maps descargados previamente. */
export class OvertureBusinessProvider implements BusinessProvider {
  readonly name = 'overture';
  readonly attribution =
    'Datos de Overture Maps Foundation (overturemaps.org), bajo CDLA-Permissive-2.0, Apache-2.0 y CC0, con datos de Meta, Microsoft, Foursquare (Copyright 2024 Foursquare Labs, Inc.), AllThePlaces y otras fuentes. Empleados: Wikidata (CC0). Geocodificación © colaboradores de OpenStreetMap (ODbL).';

  constructor(
    private readonly database: DuckDBInstance,
    private readonly datasets: Dataset[],
    private readonly minConfidence: number,
  ) {}

  covers(query: BusinessSearchQuery): boolean {
    return this.datasetFor(query) !== undefined;
  }

  async search(query: BusinessSearchQuery): Promise<BusinessCandidate[]> {
    const limit = query.limit === undefined ? '' : 'LIMIT $limit';
    const rows = await this.query(
      query,
      (matches) => `SELECT * EXCLUDE (distance, confidence) FROM (${matches}) ORDER BY distance, id ${limit}`,
      query.limit === undefined ? {} : { limit: query.limit },
    );
    const parsed = z.array(rowSchema).safeParse(rows);
    if (!parsed.success) throw new BusinessProviderUnavailableError({ cause: parsed.error });
    return parsed.data.map(toCandidate);
  }

  async count(query: BusinessSearchQuery): Promise<number> {
    const rows = await this.query(query, (matches) => `SELECT count(*) AS total FROM (${matches})`, {});
    return Number(rows[0]?.['total'] ?? 0);
  }

  private datasetFor({ center, radiusMeters }: BusinessSearchQuery): Dataset | undefined {
    const area = boundingBoxAround(center, radiusMeters);
    return this.datasets.find((dataset) => contains(dataset.bbox, area));
  }

  /** Todos los valores de la petición viajan como parámetros: el SQL solo combina fragmentos fijos. */
  private async query(
    query: BusinessSearchQuery,
    wrap: (matches: string) => string,
    extra: Record<string, number>,
  ) {
    const dataset = this.datasetFor(query);
    if (!dataset) {
      throw new BusinessProviderUnavailableError({ cause: new Error('Zona sin datos de Overture descargados') });
    }

    const { center, radiusMeters, category, hasWebsite } = query;
    const filters = [
      'lat BETWEEN $minLat AND $maxLat',
      'lng BETWEEN $minLng AND $maxLng',
      'confidence >= $minConfidence',
      ...(category ? ['category = $category'] : []),
      ...(hasWebsite === undefined ? [] : [hasWebsite ? 'website IS NOT NULL' : 'website IS NULL']),
    ];
    const matches = `SELECT * FROM (
      SELECT *, ${DISTANCE_SQL} AS distance
      FROM read_parquet($file)
      WHERE ${filters.join(' AND ')}
    ) WHERE round(distance) <= $radius`;

    let connection: DuckDBConnection | undefined;
    try {
      connection = await this.database.connect();
      const reader = await connection.runAndReadAll(wrap(matches), {
        file: dataset.file,
        lat: center.lat,
        lng: center.lng,
        radius: radiusMeters,
        minConfidence: this.minConfidence,
        ...boundingBoxAround(center, radiusMeters),
        ...(category ? { category } : {}),
        ...extra,
      });
      return reader.getRowObjectsJson();
    } catch (error) {
      throw new BusinessProviderUnavailableError({ cause: error });
    } finally {
      connection?.closeSync();
    }
  }
}

function toCandidate(row: Row): BusinessCandidate {
  const website = toWebUrl(row.website ?? undefined);
  const city = [row.postcode, row.locality].filter(Boolean).join(' ');

  return {
    id: `overture:${row.id}`,
    name: row.name,
    category: toCategory(row.category),
    coordinates: { lat: row.lat, lng: row.lng },
    address: row.street ? [row.street, city].filter(Boolean).join(', ') : null,
    phone: row.phone,
    email: row.email,
    website: { available: website !== null, url: website },
    openingHours: null,
    rating: null,
    socialMedia: toSocialMedia(row.social_urls ?? []),
    wheelchairAccessible: null,
    brand: row.brand,
    mapUrl: `https://www.openstreetmap.org/?mlat=${row.lat}&mlon=${row.lng}#map=19/${row.lat}/${row.lng}`,
    employeesAtLocation: null,
    organizationIds: row.brand_wikidata && /^Q\d+$/.test(row.brand_wikidata) ? [row.brand_wikidata] : [],
  };
}

const SOCIAL_DOMAINS: Record<keyof SocialMedia, string[]> = {
  facebook: ['facebook.com', 'fb.com', 'fb.me'],
  instagram: ['instagram.com'],
  twitter: ['twitter.com', 'x.com'],
  tiktok: ['tiktok.com'],
  youtube: ['youtube.com', 'youtu.be'],
  linkedin: ['linkedin.com'],
};

function toSocialMedia(urls: (string | null)[]): SocialMedia | null {
  const profiles = urls.map((url) => toWebUrl(url ?? undefined)).filter((url) => url !== null);
  const profile = (network: keyof SocialMedia) =>
    profiles.find((url) => {
      const { hostname } = new URL(url);
      return SOCIAL_DOMAINS[network].some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
    }) ?? null;

  const socialMedia: SocialMedia = {
    facebook: profile('facebook'),
    instagram: profile('instagram'),
    twitter: profile('twitter'),
    tiktok: profile('tiktok'),
    youtube: profile('youtube'),
    linkedin: profile('linkedin'),
  };
  return Object.values(socialMedia).some(Boolean) ? socialMedia : null;
}
