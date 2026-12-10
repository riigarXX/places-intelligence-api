import type { Coordinates } from '../../domain/coordinates.js';
import { AddressNotFoundError, LocationRequiredError } from '../../domain/errors.js';
import type { Geocoder } from '../ports/geocoder.js';

export type LocationInput = { coordinates: Coordinates } | { address: string };

export async function resolveLocation(geocoder: Geocoder, location: LocationInput | undefined) {
  if (!location) throw new LocationRequiredError();
  if ('coordinates' in location) return { center: location.coordinates, resolvedAddress: null };

  const geocoded = await geocoder.geocode(location.address);
  if (!geocoded) throw new AddressNotFoundError();
  return { center: geocoded.coordinates, resolvedAddress: geocoded.displayName };
}
