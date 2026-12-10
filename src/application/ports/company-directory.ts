import type { CategoryId } from '../../domain/category.js';
import type { Company } from '../../domain/company.js';
import type { BoundingBox, Coordinates } from '../../domain/coordinates.js';

/** Máximo de empresas que se pueden pedir de una vez. */
export const MAX_COMPANIES = 300;

/** Un rectángulo o un círculo. */
export type CompanyArea = { bbox: BoundingBox } | { center: Coordinates; radiusMeters: number };

export interface CompanyQuery {
  category?: CategoryId | undefined;
  /** Hasta `MAX_COMPANIES`. */
  limit: number;
  /** Sin zona, toda España. */
  area?: CompanyArea | undefined;
}

export interface CompanyPage {
  /** Total de coincidencias, antes de aplicar `limit`. */
  total: number;
  /** Las más fiables primero, una sola ficha por empresa. */
  companies: Company[];
}

export interface CompanyDirectory {
  readonly attribution: string;
  find(query: CompanyQuery): Promise<CompanyPage>;
}
