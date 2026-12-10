import type { SocialMedia } from '../../domain/business.js';
import type { BusinessCategory, CategoryId } from '../../domain/category.js';
import { distanceInMeters } from '../../domain/coordinates.js';
import { scoreLead, type LeadScore } from '../../domain/lead-scoring.js';
import { chainDetector, discardMisplaced, mergeDuplicates } from '../../domain/lead-zone.js';
import { socialNetworkOf, toSocialMedia } from '../../domain/social-media.js';
import type { BusinessCandidate, BusinessProvider, ProviderName } from '../ports/business-provider.js';
import type { Geocoder } from '../ports/geocoder.js';
import { resolveLocation, type LocationInput } from './resolve-location.js';

export interface FindLeadsInput {
  location?: LocationInput | undefined;
  radiusMeters: number;
  category?: CategoryId | undefined;
  minScore: number;
  limit: number;
}

export interface Lead extends LeadScore {
  rank: number;
  name: string;
  category: BusinessCategory;
  address: string | null;
  distanceMeters: number;
  phone: string | null;
  email: string | null;
  /** Solo web propia. */
  website: string | null;
  socialMedia: SocialMedia | null;
  mapUrl: string;
}

export interface FindLeadsResult {
  resolvedAddress: string | null;
  radiusMeters: number;
  /** Clientes potenciales con la puntuación mínima, antes de aplicar `limit`. */
  total: number;
  provider: ProviderName;
  attribution: string;
  leads: Lead[];
}

type LocatedCandidate = BusinessCandidate & { distanceMeters: number };

export class FindLeads {
  constructor(private readonly deps: { businessProvider: BusinessProvider; geocoder: Geocoder }) {}

  async execute(input: FindLeadsInput): Promise<FindLeadsResult> {
    const { center, resolvedAddress } = await resolveLocation(this.deps.geocoder, input.location);
    // Sin `limit`: el mejor cliente puede ser el más lejano, así que se puntúan todos.
    const query = { center, radiusMeters: input.radiusMeters, category: input.category };
    const provider = this.deps.businessProvider.providerFor?.(query) ?? this.deps.businessProvider;

    const inRadius = (await provider.search(query))
      .map((candidate) => ({ ...candidate, distanceMeters: distanceInMeters(center, candidate.coordinates) }))
      .filter((candidate) => candidate.distanceMeters <= input.radiusMeters)
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    const zone = mergeDuplicates(discardMisplaced(inRadius));
    const isChain = chainDetector(zone);
    const ranked = zone
      .map((candidate) => toLead(candidate, isChain(candidate)))
      .filter((lead) => lead.score >= input.minScore)
      .sort((a, b) => b.score - a.score || a.distanceMeters - b.distanceMeters);

    return {
      resolvedAddress,
      radiusMeters: input.radiusMeters,
      total: ranked.length,
      provider: provider.name,
      attribution: provider.attribution,
      leads: ranked.slice(0, input.limit).map((lead, index) => ({ rank: index + 1, ...lead })),
    };
  }
}

function toLead(candidate: LocatedCandidate, isChain: boolean): Omit<Lead, 'rank'> {
  const { url } = candidate.website;
  // Algunas fuentes anotan un perfil de red social como página web.
  const isProfile = url !== null && socialNetworkOf(url) !== null;
  const website = isProfile ? null : url;
  const profiles = Object.values(candidate.socialMedia ?? {}).filter((profile) => profile !== null);
  const socialMedia = toSocialMedia(isProfile ? [...profiles, url] : profiles);

  return {
    ...scoreLead({
      category: candidate.category,
      phone: candidate.phone,
      email: candidate.email,
      hasOwnWebsite: website !== null,
      hasSocialMedia: socialMedia !== null,
      isChain,
    }),
    name: candidate.name,
    category: candidate.category,
    address: candidate.address,
    distanceMeters: candidate.distanceMeters,
    phone: candidate.phone,
    email: candidate.email,
    website,
    socialMedia,
    mapUrl: candidate.mapUrl,
  };
}
