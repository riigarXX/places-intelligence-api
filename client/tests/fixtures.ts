import type { Business } from '../src/domain/business';

export function business(overrides: Partial<Business> = {}): Business {
  return {
    name: 'Panadería Sol',
    category: 'bakery',
    address: 'Calle Mayor 1, Madrid',
    distanceMeters: 100,
    phone: '+34 910 000 000',
    email: 'hola@example.com',
    website: null,
    employees: null,
    mapUrl: 'https://www.openstreetmap.org/node/1',
    coordinates: { lat: 40.4168, lng: -3.7038 },
    ...overrides,
  };
}
