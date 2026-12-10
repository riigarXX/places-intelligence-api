import type { Company } from '../../domain/company.js';
import type { BoundingBox, Coordinates } from '../../domain/coordinates.js';
import type { Cybersecurity } from '../../domain/cybersecurity.js';
import type { CompanyDirectory, CompanyQuery } from '../ports/company-directory.js';
import type { CybersecurityInspector } from '../ports/cybersecurity-inspector.js';
import type { Geocoder } from '../ports/geocoder.js';
import { resolveLocation, type LocationInput } from './resolve-location.js';

export type RankedCompany = Company & { rank: number; cybersecurity: Cybersecurity };

export interface ListNationalCompaniesInput extends Omit<CompanyQuery, 'area'> {
  /** Sin zona, toda España. */
  zone?: { bbox: BoundingBox } | { location: LocationInput; radiusMeters: number } | undefined;
}

export interface SearchedPoint {
  center: Coordinates;
  radiusMeters: number;
  /** `null` si se enviaron coordenadas. */
  resolvedAddress: string | null;
}

export interface ListNationalCompaniesResult {
  total: number;
  attribution: string;
  /** Solo cuando se busca alrededor de un punto. */
  location: SearchedPoint | null;
  companies: RankedCompany[];
}

export class ListNationalCompanies {
  constructor(
    private readonly deps: {
      companyDirectory: CompanyDirectory;
      cybersecurityInspector: CybersecurityInspector;
      geocoder: Geocoder;
    },
  ) {}

  async execute({ zone, ...query }: ListNationalCompaniesInput): Promise<ListNationalCompaniesResult> {
    let location: SearchedPoint | null = null;
    let area: CompanyQuery['area'];
    if (zone && 'location' in zone) {
      const { radiusMeters } = zone;
      const { center, resolvedAddress } = await resolveLocation(this.deps.geocoder, zone.location);
      location = { center, radiusMeters, resolvedAddress };
      area = { center, radiusMeters };
    } else {
      area = zone;
    }

    const { total, companies } = await this.deps.companyDirectory.find({ ...query, area });
    const inspections = await this.deps.cybersecurityInspector.inspect(companies, { interactive: zone !== undefined });
    return {
      total,
      attribution: this.deps.companyDirectory.attribution,
      location,
      companies: companies.map((company, index) => ({
        rank: index + 1,
        ...company,
        cybersecurity: inspections[index] ?? { status: 'unknown', providers: [] },
      })),
    };
  }
}
