import type { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { z } from 'zod';
import {
  MAX_COMPANIES,
  type CompanyDirectory,
  type CompanyPage,
  type CompanyQuery,
} from '../../../application/ports/company-directory.js';
import type { CategoryId } from '../../../domain/category.js';
import type { Company } from '../../../domain/company.js';
import { BusinessProviderUnavailableError, NationalDataUnavailableError } from '../../../domain/errors.js';
import { rowSchema, toCandidate } from './overture-business-provider.js';
import type { Dataset } from './overture-dataset.js';

/** Consulta el fichero nacional, que ya solo contiene fichas completas y una por empresa. */
export class OvertureCompanyDirectory implements CompanyDirectory {
  readonly attribution =
    'Datos de Overture Maps Foundation (overturemaps.org), bajo CDLA-Permissive-2.0, Apache-2.0 y CC0, con datos de Meta, Microsoft, Foursquare (Copyright 2024 Foursquare Labs, Inc.), AllThePlaces y otras fuentes.';

  /** El fichero no cambia mientras el servidor está en marcha: cada categoría se consulta una vez. */
  private readonly pages = new Map<CategoryId | undefined, Promise<CompanyPage>>();
  /** Las consultas van de una en una: varias a la vez agotan un límite de memoria como el de Render. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly database: DuckDBInstance,
    /** `undefined` si no se han descargado los datos nacionales. */
    private readonly dataset: Dataset | undefined,
    private readonly minConfidence: number,
  ) {}

  async find({ category, limit }: CompanyQuery): Promise<CompanyPage> {
    const { dataset } = this;
    if (!dataset) throw new NationalDataUnavailableError();

    let page = this.pages.get(category);
    if (!page) {
      page = this.queue.then(() => this.read(dataset.file, category));
      this.pages.set(category, page);
      // Un fallo no se guarda: la siguiente petición vuelve a intentarlo.
      this.queue = page.catch(() => this.pages.delete(category));
    }
    const { total, companies } = await page;
    return { total, companies: companies.slice(0, limit) };
  }

  private async read(file: string, category: CategoryId | undefined): Promise<CompanyPage> {
    const matches = `FROM read_parquet($file)
      WHERE confidence >= $minConfidence ${category ? 'AND category = $category' : ''}`;
    const values = {
      file,
      minConfidence: this.minConfidence,
      ...(category ? { category } : {}),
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

function toCompany(row: z.infer<typeof rowSchema>): Company {
  const { name, category, address, phone, email, website, socialMedia, coordinates, mapUrl } = toCandidate(row);
  // La descarga ya garantiza la ficha completa: si falta algo, el fichero no es válido.
  if (!address || !phone || !email || !website.url || !socialMedia) {
    throw new Error(`Ficha incompleta en los datos nacionales: ${row.id}`);
  }
  return { name, category, address, phone, email, website: website.url, socialMedia, coordinates, mapUrl };
}
