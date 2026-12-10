import type { Business } from '../../domain/business.js';
import type { CategoryId } from '../../domain/category.js';
import type { Coordinates } from '../../domain/coordinates.js';

export type ProviderName = 'osm' | 'google' | 'geoapify';

export interface BusinessSearchQuery {
  center: Coordinates;
  radiusMeters: number;
  category?: CategoryId | undefined;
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
}
