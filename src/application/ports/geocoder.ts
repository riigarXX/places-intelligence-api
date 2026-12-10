import type { Coordinates } from '../../domain/coordinates.js';

export interface GeocodedLocation {
  coordinates: Coordinates;
  displayName: string;
}

export interface Geocoder {
  /** Devuelve `null` si la dirección no existe. */
  geocode(address: string): Promise<GeocodedLocation | null>;
}
