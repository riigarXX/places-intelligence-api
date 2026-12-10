import type { ListNationalCompaniesResult } from '../../../application/use-cases/list-national-companies.js';
import type { NationalResponse } from '../schemas/responses.js';
import { withoutTracking } from './nearby-presenter.js';

export function presentNational(result: ListNationalCompaniesResult): NationalResponse {
  return {
    meta: {
      total: result.total,
      returned: result.companies.length,
      attribution: result.attribution,
      location: result.location && {
        center: { lat: result.location.center.lat, lng: result.location.center.lng },
        radius: result.location.radiusMeters,
        address: result.location.resolvedAddress,
      },
    },
    data: result.companies.map((company) => ({
      rank: company.rank,
      name: company.name,
      category: company.category,
      address: company.address,
      province: company.province,
      phone: company.phone,
      email: company.email,
      website: withoutTracking(company.website),
      socialMedia: Object.fromEntries(Object.entries(company.socialMedia).filter(([, url]) => url !== null)),
      coordinates: { lat: company.coordinates.lat, lng: company.coordinates.lng },
      cybersecurity: company.cybersecurity,
    })),
  };
}
