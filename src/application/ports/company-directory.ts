import type { CategoryId } from '../../domain/category.js';
import type { Company } from '../../domain/company.js';

/** Máximo de empresas que se pueden pedir de una vez. */
export const MAX_COMPANIES = 300;

export interface CompanyQuery {
  category?: CategoryId | undefined;
  /** Hasta `MAX_COMPANIES`. */
  limit: number;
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
