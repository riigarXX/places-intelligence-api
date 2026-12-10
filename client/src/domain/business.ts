import { isFiniteNumber, isRecord, textOrNull } from "./guards";

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface Business {
  name: string;
  category: string;
  address: string | null;
  /** `null` en las empresas; solo la tienen los leads guardados desde la antigua búsqueda cercana. */
  distanceMeters: number | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  employees: number | null;
  mapUrl: string | null;
  coordinates: Coordinates;
}

export function parseCoordinates(value: unknown): Coordinates | null {
  if (!isRecord(value)) return null;
  const { lat, lng } = value;
  if (!isFiniteNumber(lat) || !isFiniteNumber(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function parseWithDistance(value: unknown): Business | null {
  if (!isRecord(value) || !isFiniteNumber(value.distanceMeters)) return null;
  return parseFields(value, value.distanceMeters);
}

/** Valida datos no fiables. La distancia es un número, o `null` si el negocio no la tiene. */
export function parseStoredBusiness(value: unknown): Business | null {
  return isRecord(value) && value.distanceMeters === null
    ? parseFields(value, null)
    : parseWithDistance(value);
}

function parseFields(
  value: Record<string, unknown>,
  distanceMeters: number | null,
): Business | null {
  const coordinates = parseCoordinates(value.coordinates);
  const name = textOrNull(value.name);
  if (!coordinates || !name) return null;

  return {
    name,
    category: textOrNull(value.category) ?? "other",
    address: textOrNull(value.address),
    distanceMeters,
    phone: textOrNull(value.phone),
    email: textOrNull(value.email),
    website: textOrNull(value.website),
    employees: isFiniteNumber(value.employees) ? value.employees : null,
    mapUrl: textOrNull(value.mapUrl),
    coordinates,
  };
}

/**
 * La API no da identificadores: la clave combina nombre y coordenadas redondeadas
 * a 4 decimales (unos 11 m), para tolerar pequeños ajustes entre descargas de datos.
 */
export function businessKey(
  business: Pick<Business, "name" | "coordinates">,
): string {
  const name = business.name
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  const { lat, lng } = business.coordinates;
  return `${name}@${lat.toFixed(4)},${lng.toFixed(4)}`;
}
