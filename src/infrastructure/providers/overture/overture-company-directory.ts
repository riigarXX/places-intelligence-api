import type { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { z } from 'zod';
import {
  MAX_COMPANIES,
  type CompanyArea,
  type CompanyDirectory,
  type CompanyPage,
  type CompanyQuery,
} from '../../../application/ports/company-directory.js';
import type { CategoryId } from '../../../domain/category.js';
import type { Company } from '../../../domain/company.js';
import { BusinessProviderUnavailableError, NationalDataUnavailableError } from '../../../domain/errors.js';
import { provinceOfPostcode } from '../../../domain/province.js';
import { DISTANCE_SQL, rowSchema, toCandidate } from './overture-business-provider.js';
import { boundingBoxAround, type Dataset } from './overture-dataset.js';

/** Cada movimiento del mapa es una zona distinta: solo se guardan las últimas. */
const MAX_CACHED_AREAS = 20;

/** Consulta el fichero nacional, que ya solo contiene fichas completas y una por empresa. */
export class OvertureCompanyDirectory implements CompanyDirectory {
  readonly attribution =
    'Datos de Overture Maps Foundation (overturemaps.org), bajo CDLA-Permissive-2.0, Apache-2.0 y CC0, con datos de Meta, Microsoft, Foursquare (Copyright 2024 Foursquare Labs, Inc.), AllThePlaces y otras fuentes.';

  /** El fichero no cambia mientras el servidor está en marcha: cada categoría se consulta una vez. */
  private readonly nationalPages = new Map<string, Promise<CompanyPage>>();
  /** De la menos usada a la más reciente. */
  private readonly areaPages = new Map<string, Promise<CompanyPage>>();
  /** Las consultas van de una en una: varias a la vez agotan un límite de memoria como el de Render. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly database: DuckDBInstance,
    /** `undefined` si no se han descargado los datos nacionales. */
    private readonly dataset: Dataset | undefined,
    private readonly minConfidence: number,
  ) {}

  async find({ category, limit, area }: CompanyQuery): Promise<CompanyPage> {
    const { dataset } = this;
    if (!dataset) throw new NationalDataUnavailableError();

    const pages = area ? this.areaPages : this.nationalPages;
    const key = JSON.stringify([category, area]);
    let page = pages.get(key);
    if (!page) {
      page = this.queue.then(() => this.read(dataset.file, category, area));
      // Un fallo no se guarda: la siguiente petición vuelve a intentarlo.
      this.queue = page.catch(() => pages.delete(key));
    }
    // Reinsertar mantiene el Map ordenado de menos a más usado.
    pages.delete(key);
    pages.set(key, page);
    if (this.areaPages.size > MAX_CACHED_AREAS) {
      this.areaPages.delete(this.areaPages.keys().next().value!);
    }
    const { total, companies } = await page;
    return { total, companies: companies.slice(0, limit) };
  }

  /** Todos los valores de la petición viajan como parámetros: el SQL solo combina fragmentos fijos. */
  private async read(
    file: string,
    category: CategoryId | undefined,
    area: CompanyArea | undefined,
  ): Promise<CompanyPage> {
    const zone = area ? areaFilter(area) : undefined;
    const filters = ['confidence >= $minConfidence', ...(category ? ['category = $category'] : []), ...(zone?.filters ?? [])];
    const matches = `FROM read_parquet($file) WHERE ${filters.join(' AND ')}`;
    const values = {
      file,
      minConfidence: this.minConfidence,
      ...(category ? { category } : {}),
      ...zone?.values,
    };

    let connection: DuckDBConnection | undefined;
    try {
      connection = await this.database.connect();
      const count = await connection.runAndReadAll(`SELECT count(*) AS total ${matches}`, values);
      const page = await connection.runAndReadAll(
        `SELECT * EXCLUDE (confidence) ${matches} ORDER BY confidence DESC, id LIMIT $limit`,
        { ...values, limit: MAX_COMPANIES },
      );
      return {
        total: Number(count.getRowObjectsJson()[0]?.['total'] ?? 0),
        companies: z.array(rowSchema).parse(page.getRowObjectsJson()).map(toCompany),
      };
    } catch (error) {
      throw new BusinessProviderUnavailableError({ cause: error });
    } finally {
      connection?.closeSync();
    }
  }
}

function areaFilter(area: CompanyArea): { filters: string[]; values: Record<string, number> } {
  const rectangle = ['lat BETWEEN $minLat AND $maxLat', 'lng BETWEEN $minLng AND $maxLng'];
  if ('bbox' in area) return { filters: rectangle, values: { ...area.bbox } };

  const { center, radiusMeters } = area;
  return {
    // El rectángulo descarta casi todo antes de calcular distancias.
    filters: [...rectangle, `round(${DISTANCE_SQL}) <= $radius`],
    values: { ...boundingBoxAround(center, radiusMeters), lat: center.lat, lng: center.lng, radius: radiusMeters },
  };
}

function toCompany(row: z.infer<typeof rowSchema>): Company {
  const { name, category, address, phone, email, website, socialMedia, coordinates } = toCandidate(row);
  // La descarga ya garantiza la ficha completa: si falta algo, el fichero no es válido.
  if (!address || !phone || !email || !website.url || !socialMedia) {
    throw new Error(`Ficha incompleta en los datos nacionales: ${row.id}`);
  }
  const province = provinceOfPostcode(row.postcode);
  return { name, category, address, province, phone, email, website: website.url, socialMedia, coordinates };
}
