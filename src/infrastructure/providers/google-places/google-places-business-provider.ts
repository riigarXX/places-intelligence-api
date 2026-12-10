import { z } from 'zod';
import type {
  BusinessCandidate,
  BusinessProvider,
  BusinessSearchQuery,
} from '../../../application/ports/business-provider.js';
import type { CategoryId } from '../../../domain/category.js';
import { BusinessProviderUnavailableError } from '../../../domain/errors.js';
import { fetchJson } from '../shared/fetch-json.js';
import { toWebUrl } from '../shared/normalize.js';
import { categoryFromGoogleTypes, googleTypesFor } from './google-categories.js';

export interface GooglePlacesOptions {
  apiKey: string;
  url: string;
  userAgent: string;
  timeoutMs: number;
}

/** Límite de Google para Nearby Search; no admite paginación. */
export const GOOGLE_MAX_RESULTS = 20;

const FIELD_MASK = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'types',
  'primaryType',
  'websiteUri',
  'nationalPhoneNumber',
  'internationalPhoneNumber',
  'regularOpeningHours',
  'rating',
  'userRatingCount',
  'googleMapsUri',
  'accessibilityOptions',
  'businessStatus',
]
  .map((field) => `places.${field}`)
  .join(',');

const placeSchema = z.object({
  id: z.string(),
  displayName: z.object({ text: z.string() }).optional(),
  formattedAddress: z.string().optional(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
  types: z.array(z.string()).optional(),
  primaryType: z.string().optional(),
  websiteUri: z.string().optional(),
  nationalPhoneNumber: z.string().optional(),
  internationalPhoneNumber: z.string().optional(),
  regularOpeningHours: z.object({ weekdayDescriptions: z.array(z.string()).optional() }).optional(),
  rating: z.number().optional(),
  userRatingCount: z.number().optional(),
  googleMapsUri: z.string().optional(),
  accessibilityOptions: z.object({ wheelchairAccessibleEntrance: z.boolean().optional() }).optional(),
  businessStatus: z.string().optional(),
});

type GooglePlace = z.infer<typeof placeSchema>;

const responseSchema = z.object({ places: z.array(placeSchema).optional() });

/** Sin caché a propósito: los términos de Google Maps Platform restringen almacenar sus datos. */
export class GooglePlacesBusinessProvider implements BusinessProvider {
  readonly name = 'google';
  readonly attribution =
    'Datos de negocios: Google Maps. Geocodificación © colaboradores de OpenStreetMap, licencia ODbL (https://www.openstreetmap.org/copyright).';

  constructor(private readonly options: GooglePlacesOptions) {}

  async search({ center, radiusMeters, category }: BusinessSearchQuery): Promise<BusinessCandidate[]> {
    const payload = await fetchJson(this.options.url, {
      service: 'Google Places',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': this.options.apiKey,
        'X-Goog-FieldMask': FIELD_MASK,
      },
      body: JSON.stringify({
        includedTypes: googleTypesFor(category),
        maxResultCount: GOOGLE_MAX_RESULTS,
        rankPreference: 'DISTANCE',
        languageCode: 'es',
        locationRestriction: {
          circle: { center: { latitude: center.lat, longitude: center.lng }, radius: radiusMeters },
        },
      }),
      timeoutMs: this.options.timeoutMs,
      userAgent: this.options.userAgent,
      unavailable: (options) => new BusinessProviderUnavailableError(options),
    });

    const parsed = responseSchema.safeParse(payload);
    if (!parsed.success) throw new BusinessProviderUnavailableError({ cause: parsed.error });

    return (parsed.data.places ?? [])
      .filter((place) => place.businessStatus !== 'CLOSED_PERMANENTLY')
      .map((place) => toBusinessCandidate(place, category))
      .filter((candidate) => candidate !== null);
  }
}

function toBusinessCandidate(place: GooglePlace, requested?: CategoryId): BusinessCandidate | null {
  const name = place.displayName?.text;
  if (!name || !place.location) return null;

  const website = toWebUrl(place.websiteUri);
  const types = [...(place.primaryType ? [place.primaryType] : []), ...(place.types ?? [])];

  return {
    id: `google:${place.id}`,
    name,
    category: requested ?? categoryFromGoogleTypes(types),
    coordinates: { lat: place.location.latitude, lng: place.location.longitude },
    address: place.formattedAddress ?? null,
    phone: place.internationalPhoneNumber ?? place.nationalPhoneNumber ?? null,
    email: null,
    website: { available: website !== null, url: website },
    openingHours: place.regularOpeningHours?.weekdayDescriptions?.join('; ') || null,
    rating: place.rating === undefined ? null : { score: place.rating, reviews: place.userRatingCount ?? 0 },
    socialMedia: null,
    wheelchairAccessible: place.accessibilityOptions?.wheelchairAccessibleEntrance ?? null,
    brand: null,
    mapUrl:
      place.googleMapsUri ??
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(place.id)}`,
    employeesAtLocation: null,
    organizationIds: [],
  };
}
