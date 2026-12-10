import type { Coordinates } from '../domain/business';
import type { Company } from '../domain/company';

/** Punto alrededor del que se ha buscado. */
export interface SearchedPoint {
  center: Coordinates;
  radius: number;
  /** `null` si se enviaron coordenadas. */
  address: string | null;
}

export interface NationalMeta {
  total: number;
  returned: number;
  attribution: string;
  /** Solo al buscar alrededor de un punto. */
  location: SearchedPoint | null;
}

export interface NationalResponse {
  meta: NationalMeta;
  data: Company[];
}

export interface Category {
  id: string;
  name: string;
}

export interface Health {
  status: string;
  provider: string;
}
