import type { Business } from './business';
import { safeEmail, safePhone, safeWebUrl } from './links';

export type OpportunityTier = 'high' | 'medium' | 'low';

export interface ScoreReason {
  id: 'website' | 'phone' | 'email' | 'proximity';
  label: string;
  points: number;
  maxPoints: number;
}

export interface OpportunityScore {
  value: number;
  tier: OpportunityTier;
  reasons: ScoreReason[];
}

export const SCORE_WEIGHTS = { noWebsite: 50, phone: 20, email: 15, proximity: 15 } as const;
export const TIER_THRESHOLDS = { high: 70, medium: 40 } as const;

export function tierFor(value: number): OpportunityTier {
  if (value >= TIER_THRESHOLDS.high) return 'high';
  if (value >= TIER_THRESHOLDS.medium) return 'medium';
  return 'low';
}

function proximityReason(distanceMeters: number, radiusMeters: number): ScoreReason {
  const radius = Math.max(radiusMeters, 1);
  const closeness = 1 - Math.min(Math.max(distanceMeters, 0), radius) / radius;
  return {
    id: 'proximity',
    label: `A ${Math.round(distanceMeters)} m del punto de búsqueda`,
    points: Math.round(SCORE_WEIGHTS.proximity * closeness),
    maxPoints: SCORE_WEIGHTS.proximity,
  };
}

/**
 * Puntuación de oportunidad comercial (0-100). La cercanía es proporcional al radio
 * buscado: máxima en el centro y nula en el borde. Sin distancia no se puntúa.
 */
export function scoreBusiness(business: Business, radiusMeters: number): OpportunityScore {
  const hasWebsite = business.website !== null && business.website.trim() !== '';
  const hasPhone = safePhone(business.phone) !== null;
  const hasEmail = safeEmail(business.email) !== null;

  const reasons: ScoreReason[] = [
    {
      id: 'website',
      label: hasWebsite
        ? safeWebUrl(business.website)
          ? 'Ya tiene web publicada'
          : 'Tiene una web registrada'
        : 'Sin web registrada: oportunidad de venta digital',
      points: hasWebsite ? 0 : SCORE_WEIGHTS.noWebsite,
      maxPoints: SCORE_WEIGHTS.noWebsite,
    },
    {
      id: 'phone',
      label: hasPhone ? 'Contactable por teléfono' : 'Sin teléfono',
      points: hasPhone ? SCORE_WEIGHTS.phone : 0,
      maxPoints: SCORE_WEIGHTS.phone,
    },
    {
      id: 'email',
      label: hasEmail ? 'Contactable por email' : 'Sin email',
      points: hasEmail ? SCORE_WEIGHTS.email : 0,
      maxPoints: SCORE_WEIGHTS.email,
    },
  ];
  if (business.distanceMeters !== null) reasons.push(proximityReason(business.distanceMeters, radiusMeters));

  const value = reasons.reduce((sum, reason) => sum + reason.points, 0);
  return { value, tier: tierFor(value), reasons };
}
