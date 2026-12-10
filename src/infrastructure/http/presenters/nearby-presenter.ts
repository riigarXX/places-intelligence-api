import type { FindNearbyBusinessesResult } from '../../../application/use-cases/find-nearby-businesses.js';
import type { NearbyResponse } from '../schemas/responses.js';

const TRACKING_PARAM = /^(utm_[^=]*|fbclid|gclid|igshid)(=|$)/i;

/** Filtra la query como texto: `URLSearchParams` recodificaría los parámetros que se conservan. */
export function withoutTracking(url: string): string {
  const parsed = new URL(url);
  parsed.search = parsed.search
    .slice(1)
    .split('&')
    .filter((param) => !TRACKING_PARAM.test(param))
    .join('&');
  return parsed.href;
}

/** Expone solo los datos del negocio que un cliente necesita. */
export function presentNearby(result: FindNearbyBusinessesResult): NearbyResponse {
  return {
    meta: {
      location: result.resolvedAddress,
      center: { lat: result.center.lat, lng: result.center.lng },
      radius: result.radiusMeters,
      total: result.total,
      returned: result.businesses.length,
      provider: result.provider,
      attribution: result.attribution,
    },
    data: result.businesses.map((business) => ({
      name: business.name,
      category: business.category,
      address: business.address,
      coordinates: { lat: business.coordinates.lat, lng: business.coordinates.lng },
      distanceMeters: business.distanceMeters,
      phone: business.phone,
      email: business.email,
      website: business.website.url === null ? null : withoutTracking(business.website.url),
      employees: business.employees.count,
      mapUrl: business.mapUrl,
    })),
  };
}
