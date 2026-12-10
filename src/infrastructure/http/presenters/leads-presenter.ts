import type { FindLeadsResult, Lead } from '../../../application/use-cases/find-leads.js';
import type { LeadsResponse } from '../schemas/responses.js';
import { withoutTracking } from './nearby-presenter.js';

/** Las redes sociales solo interesan como vía de contacto cuando falta el teléfono o el email. */
function contactProfiles({ phone, email, socialMedia }: Lead) {
  if (!socialMedia || (phone && email)) return null;
  return Object.fromEntries(Object.entries(socialMedia).filter(([, url]) => url !== null));
}

export function presentLeads(result: FindLeadsResult): LeadsResponse {
  return {
    meta: {
      location: result.resolvedAddress,
      radius: result.radiusMeters,
      total: result.total,
      returned: result.leads.length,
      provider: result.provider,
      attribution: result.attribution,
    },
    data: result.leads.map((lead) => ({
      rank: lead.rank,
      score: lead.score,
      priority: lead.priority,
      reasons: lead.reasons,
      name: lead.name,
      category: lead.category,
      address: lead.address,
      distanceMeters: lead.distanceMeters,
      phone: lead.phone,
      email: lead.email,
      website: lead.website === null ? null : withoutTracking(lead.website),
      socialMedia: contactProfiles(lead),
      mapUrl: lead.mapUrl,
    })),
  };
}
