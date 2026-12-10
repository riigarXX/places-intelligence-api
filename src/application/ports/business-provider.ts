import type { Business } from '../../domain/business.js';
import type { CategoryId } from '../../domain/category.js';
import type { Coordinates } from '../../domain/coordinates.js';

export type ProviderName = 'osm' | 'google' | 'geoapify' | 'overture';

export interface BusinessSearchQuery {
  center: Coordinates;
  radiusMeters: number;
  category?: CategoryId | undefined;
  /** Filtro y límite que un proveedor puede aplicar en origen; el caso de uso los garantiza igualmente. */
  hasWebsite?: boolean | undefined;
  limit?: number | undefined;
}

/** Negocio tal como lo entrega un proveedor, antes de calcular distancia y resolver empleados. */
export interface BusinessCandidate extends Omit<Business, 'distanceMeters' | 'employees'> {
  employeesAtLocation: number | null;
  /** Identificadores de la organización en Wikidata, por orden de preferencia. */
  organizationIds: string[];
}

export interface BusinessProvider {
  readonly name: ProviderName;
  readonly attribution: string;
  search(query: BusinessSearchQuery): Promise<BusinessCandidate[]>;
  /** Total de coincidencias; lo implementan los proveedores cuyo `search` ya aplica `limit`. */
  count?(query: BusinessSearchQuery): Promise<number>;
  /** Lo implementan los proveedores compuestos: indica cuál atenderá realmente la consulta. */
  providerFor?(query: BusinessSearchQuery): BusinessProvider;
}
