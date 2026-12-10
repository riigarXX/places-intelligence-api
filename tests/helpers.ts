import { vi } from 'vitest';
import type { BusinessCandidate, BusinessProvider } from '../src/application/ports/business-provider.js';
import type { EmployeeDataProvider } from '../src/application/ports/employee-data-provider.js';
import type { Geocoder } from '../src/application/ports/geocoder.js';
import { FindNearbyBusinesses } from '../src/application/use-cases/find-nearby-businesses.js';

export const CENTER = { lat: 40.4168, lng: -3.7038 };

/** `metersNorth` sitúa el negocio a esa distancia aproximada del centro. */
export function candidate(
  id: string,
  metersNorth: number,
  overrides: Partial<BusinessCandidate> = {},
): BusinessCandidate {
  return {
    id,
    name: `Negocio ${id}`,
    category: 'cafe',
    coordinates: { lat: CENTER.lat + metersNorth / 111_195, lng: CENTER.lng },
    address: null,
    phone: null,
    email: null,
    website: { available: false, url: null },
    openingHours: null,
    rating: null,
    socialMedia: null,
    wheelchairAccessible: null,
    brand: null,
    mapUrl: `https://www.openstreetmap.org/node/${id}`,
    employeesAtLocation: null,
    organizationIds: [],
    ...overrides,
  };
}

export const withWebsite = { website: { available: true, url: 'https://example.com/' } };

export function fakes(candidates: BusinessCandidate[] = []) {
  const search = vi.fn<BusinessProvider['search']>(async () => candidates);
  const geocode = vi.fn<Geocoder['geocode']>(async () => ({
    coordinates: CENTER,
    displayName: 'Puerta del Sol, Madrid',
  }));
  const findEmployeeCounts = vi.fn<EmployeeDataProvider['findEmployeeCounts']>(async () => new Map());
  const onEmployeeLookupError = vi.fn();
  const useCase = new FindNearbyBusinesses({
    businessProvider: { name: 'osm', attribution: '© OpenStreetMap', search },
    geocoder: { geocode },
    employeeDataProvider: { findEmployeeCounts },
    onEmployeeLookupError,
  });
  return { useCase, search, geocode, findEmployeeCounts, onEmployeeLookupError };
}

export function mockFetch(body: unknown, status = 200) {
  const mock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', mock);
  return mock;
}
