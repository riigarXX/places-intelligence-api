import { UNKNOWN_EMPLOYEES, type Business, type Employees } from '../../domain/business.js';
import type { CategoryId } from '../../domain/category.js';
import { distanceInMeters, type Coordinates } from '../../domain/coordinates.js';
import { AddressNotFoundError, LocationRequiredError } from '../../domain/errors.js';
import type { BusinessCandidate, BusinessProvider, ProviderName } from '../ports/business-provider.js';
import type { EmployeeDataProvider } from '../ports/employee-data-provider.js';
import type { Geocoder } from '../ports/geocoder.js';

export type LocationInput = { coordinates: Coordinates } | { address: string };

export interface FindNearbyBusinessesInput {
  location?: LocationInput | undefined;
  radiusMeters: number;
  category?: CategoryId | undefined;
  hasWebsite?: boolean | undefined;
  limit: number;
}

export interface FindNearbyBusinessesResult {
  center: Coordinates;
  resolvedAddress: string | null;
  radiusMeters: number;
  /** Negocios que cumplen los filtros, antes de aplicar `limit`. */
  total: number;
  provider: ProviderName;
  attribution: string;
  businesses: Business[];
}

export interface FindNearbyBusinessesDependencies {
  businessProvider: BusinessProvider;
  geocoder: Geocoder;
  employeeDataProvider: EmployeeDataProvider;
  onEmployeeLookupError?: (error: unknown) => void;
}

type LocatedCandidate = BusinessCandidate & { distanceMeters: number };

export class FindNearbyBusinesses {
  constructor(private readonly deps: FindNearbyBusinessesDependencies) {}

  async execute(input: FindNearbyBusinessesInput): Promise<FindNearbyBusinessesResult> {
    const { center, resolvedAddress } = await this.resolveLocation(input.location);
    const query = {
      center,
      radiusMeters: input.radiusMeters,
      category: input.category,
      hasWebsite: input.hasWebsite,
      limit: input.limit,
    };
    const provider = this.deps.businessProvider.providerFor?.(query) ?? this.deps.businessProvider;

    const [candidates, providerTotal] = await Promise.all([provider.search(query), provider.count?.(query)]);

    const matches = candidates
      .map((candidate) => ({
        ...candidate,
        distanceMeters: distanceInMeters(center, candidate.coordinates),
      }))
      .filter((candidate) => candidate.distanceMeters <= input.radiusMeters)
      .filter(
        (candidate) => input.hasWebsite === undefined || candidate.website.available === input.hasWebsite,
      )
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    return {
      center,
      resolvedAddress,
      radiusMeters: input.radiusMeters,
      total: providerTotal ?? matches.length,
      provider: provider.name,
      attribution: provider.attribution,
      businesses: await this.withEmployees(matches.slice(0, input.limit)),
    };
  }

  private async resolveLocation(location: LocationInput | undefined) {
    if (!location) throw new LocationRequiredError();
    if ('coordinates' in location) return { center: location.coordinates, resolvedAddress: null };

    const geocoded = await this.deps.geocoder.geocode(location.address);
    if (!geocoded) throw new AddressNotFoundError();
    return { center: geocoded.coordinates, resolvedAddress: geocoded.displayName };
  }

  private async withEmployees(candidates: LocatedCandidate[]): Promise<Business[]> {
    const pendingIds = new Set(
      candidates
        .filter((candidate) => candidate.employeesAtLocation === null)
        .flatMap((candidate) => candidate.organizationIds),
    );
    const organizationCounts = await this.lookUpOrganizations([...pendingIds]);

    return candidates.map(({ employeesAtLocation, organizationIds, ...business }) => ({
      ...business,
      employees: resolveEmployees(employeesAtLocation, organizationIds, organizationCounts),
    }));
  }

  /** El dato de empleados es complementario: si su fuente falla, la búsqueda sigue adelante. */
  private async lookUpOrganizations(ids: string[]): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    try {
      return await this.deps.employeeDataProvider.findEmployeeCounts(ids);
    } catch (error) {
      this.deps.onEmployeeLookupError?.(error);
      return new Map();
    }
  }
}

function resolveEmployees(
  atLocation: number | null,
  organizationIds: string[],
  organizationCounts: Map<string, number>,
): Employees {
  if (atLocation !== null) {
    return { known: true, count: atLocation, scope: 'location', source: 'openstreetmap' };
  }
  for (const id of organizationIds) {
    const count = organizationCounts.get(id);
    if (count !== undefined) {
      return { known: true, count, scope: 'organization', source: 'wikidata' };
    }
  }
  return UNKNOWN_EMPLOYEES;
}
