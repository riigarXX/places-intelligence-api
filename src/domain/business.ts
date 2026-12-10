import type { BusinessCategory } from './category.js';
import type { Coordinates } from './coordinates.js';

export interface Website {
  /** `false` significa que la fuente no tiene constancia de ninguna web. */
  available: boolean;
  url: string | null;
}

/** `location`: plantilla de ese local. `organization`: plantilla de toda la empresa o cadena. */
export type EmployeeScope = 'location' | 'organization';
export type EmployeeSource = 'openstreetmap' | 'wikidata';

export type Employees =
  | { known: true; count: number; scope: EmployeeScope; source: EmployeeSource }
  | { known: false; count: null; scope: null; source: null };

export const UNKNOWN_EMPLOYEES: Employees = Object.freeze({
  known: false,
  count: null,
  scope: null,
  source: null,
});

export interface Rating {
  score: number;
  reviews: number;
}

export interface SocialMedia {
  facebook: string | null;
  instagram: string | null;
  twitter: string | null;
  tiktok: string | null;
  youtube: string | null;
  linkedin: string | null;
}

export interface Business {
  id: string;
  name: string;
  category: BusinessCategory;
  distanceMeters: number;
  coordinates: Coordinates;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: Website;
  employees: Employees;
  openingHours: string | null;
  rating: Rating | null;
  socialMedia: SocialMedia | null;
  wheelchairAccessible: boolean | null;
  brand: string | null;
  mapUrl: string;
}
