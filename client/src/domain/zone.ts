import type { Coordinates } from './business';
import { formatDistance } from './format';

export interface BoundingBox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export type PointLocation = Coordinates | { address: string };

/** Parte de España cuyas empresas se piden. */
export type Zone =
  | { kind: 'spain' }
  | { kind: 'viewport'; bbox: BoundingBox }
  | { kind: 'point'; location: PointLocation; radius: number };

export const SPAIN: Zone = { kind: 'spain' };

/** `[[oeste, sur], [este, norte]]` de la península y Baleares. Incluir Canarias obligaría a alejar demasiado. */
export const SPAIN_BOUNDS: [[number, number], [number, number]] = [
  [-9.35, 35.95],
  [4.35, 43.8],
];

const clamp = (value: number, limit: number) => Math.min(Math.max(value, -limit), limit);
/** Con más decimales sobra precisión, y un número diminuto se escribiría en notación científica. */
const round = (value: number) => Number(value.toFixed(5));

/**
 * Convierte los límites visibles del mapa en un rectángulo que la API admite: MapLibre puede dar
 * longitudes fuera de ±180 (copias del mundo) o abarcar más de una vuelta.
 */
export function toBoundingBox(west: number, south: number, east: number, north: number): BoundingBox | null {
  if (![west, south, east, north].every(Number.isFinite)) return null;
  const turn = Math.round((west + east) / 720) * 360;
  const wholeWorld = east - west >= 360;
  const bbox = {
    minLng: wholeWorld ? -180 : round(clamp(west - turn, 180)),
    minLat: round(clamp(south, 90)),
    maxLng: wholeWorld ? 180 : round(clamp(east - turn, 180)),
    maxLat: round(clamp(north, 90)),
  };
  return bbox.minLng < bbox.maxLng && bbox.minLat < bbox.maxLat ? bbox : null;
}

export function coversSpain({ minLng, minLat, maxLng, maxLat }: BoundingBox): boolean {
  const [[west, south], [east, north]] = SPAIN_BOUNDS;
  return minLng <= west && minLat <= south && maxLng >= east && maxLat >= north;
}

/** Zona que corresponde a lo que se ve en el mapa: si cabe toda España, el listado nacional. */
export function zoneForViewport(west: number, south: number, east: number, north: number): Zone | null {
  const bbox = toBoundingBox(west, south, east, north);
  if (!bbox) return null;
  return coversSpain(bbox) ? SPAIN : { kind: 'viewport', bbox };
}

/** Complemento de «X de Y empresas». `address` es la dirección que ha resuelto la API. */
export function describeZone(zone: Zone, address: string | null = null): string {
  if (zone.kind === 'spain') return 'en España';
  if (zone.kind === 'viewport') return 'en la zona visible';
  const place = address ?? ('address' in zone.location ? zone.location.address : null);
  return `a menos de ${formatDistance(zone.radius)} ${place ? `de ${place}` : 'del punto elegido'}`;
}
