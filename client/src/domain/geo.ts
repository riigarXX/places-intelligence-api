import type { Coordinates } from './business';

const EARTH_RADIUS_METERS = 6_371_008.8;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

function destination(origin: Coordinates, distanceMeters: number, bearingRadians: number): [number, number] {
  const angular = distanceMeters / EARTH_RADIUS_METERS;
  const lat1 = toRadians(origin.lat);
  const lng1 = toRadians(origin.lng);
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearingRadians),
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearingRadians) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );
  return [toDegrees(lng2), toDegrees(lat2)];
}

/** Anillo cerrado `[lng, lat]` que aproxima un círculo, en el orden que usa GeoJSON. */
export function circleRing(center: Coordinates, radiusMeters: number, steps = 96): [number, number][] {
  const ring = Array.from({ length: steps }, (_, step) =>
    destination(center, radiusMeters, (2 * Math.PI * step) / steps),
  );
  ring.push(ring[0]!);
  return ring;
}

/** `[[oeste, sur], [este, norte]]` que contiene el círculo. */
export function searchBounds(center: Coordinates, radiusMeters: number): [[number, number], [number, number]] {
  const ring = circleRing(center, radiusMeters, 4);
  const lngs = ring.map(([lng]) => lng);
  const lats = ring.map(([, lat]) => lat);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}
