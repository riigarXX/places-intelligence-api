import type { BusinessCandidate } from '../../../application/ports/business-provider.js';
import type { SocialMedia } from '../../../domain/business.js';
import { toWebUrl } from '../shared/normalize.js';
import { categoryFromTags } from './osm-categories.js';

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number | undefined;
  lon?: number | undefined;
  center?: { lat: number; lon: number } | undefined;
  tags?: Record<string, string> | undefined;
}

type Tags = Record<string, string>;

/** Los elementos sin nombre o sin posición no sirven como negocio y se descartan. */
export function toBusinessCandidate(element: OsmElement): BusinessCandidate | null {
  const tags = element.tags ?? {};
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;
  const name = tags['name']?.trim();
  if (!name || lat === undefined || lng === undefined) return null;

  const website = toWebUrl(tags['website'] ?? tags['contact:website'] ?? tags['url']);

  return {
    id: `osm:${element.type}/${element.id}`,
    name,
    category: categoryFromTags(tags),
    coordinates: { lat, lng },
    address: formatAddress(tags),
    phone: tags['phone'] ?? tags['contact:phone'] ?? tags['contact:mobile'] ?? null,
    email: tags['email'] ?? tags['contact:email'] ?? null,
    website: { available: website !== null, url: website },
    openingHours: tags['opening_hours'] ?? null,
    rating: null,
    socialMedia: parseSocialMedia(tags),
    wheelchairAccessible: parseWheelchair(tags['wheelchair']),
    brand: tags['brand'] ?? null,
    mapUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
    employeesAtLocation: parseEmployees(tags['employees']),
    organizationIds: parseWikidataIds(tags['wikidata'], tags['brand:wikidata']),
  };
}

/** Un número, código postal o ciudad sin calle no se considera una dirección. */
function formatAddress(tags: Tags): string | null {
  if (tags['addr:full']) return tags['addr:full'];
  const streetName = tags['addr:street'] ?? tags['addr:place'];
  if (!streetName) return null;
  const street = [streetName, tags['addr:housenumber']].filter(Boolean).join(' ');
  const city = [tags['addr:postcode'], tags['addr:city']].filter(Boolean).join(' ');
  return [street, city].filter(Boolean).join(', ');
}

/** Solo acepta cifras exactas: rangos como "10-20" obligarían a estimar. */
function parseEmployees(raw: string | undefined): number | null {
  const value = raw?.trim();
  if (!value || !/^\d{1,7}$/.test(value)) return null;
  return Number(value);
}

function parseWikidataIds(...values: (string | undefined)[]): string[] {
  const ids = values
    .flatMap((value) => value?.split(';') ?? [])
    .map((value) => value.trim())
    .filter((value) => /^Q\d+$/.test(value));
  return [...new Set(ids)];
}

function parseWheelchair(value: string | undefined): boolean | null {
  if (value === 'yes' || value === 'designated') return true;
  if (value === 'no') return false;
  return null;
}

const SOCIAL_BASE_URLS: Record<keyof SocialMedia, string> = {
  facebook: 'https://www.facebook.com/',
  instagram: 'https://www.instagram.com/',
  twitter: 'https://x.com/',
  tiktok: 'https://www.tiktok.com/@',
  youtube: 'https://www.youtube.com/@',
  linkedin: 'https://www.linkedin.com/company/',
};

/** En OSM estas etiquetas contienen indistintamente una URL completa o solo el nombre de usuario. */
function toProfileUrl(raw: string | undefined, baseUrl: string): string | null {
  const value = raw?.split(';')[0]?.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value) || value.includes('/')) return toWebUrl(value);
  return `${baseUrl}${encodeURIComponent(value.replace(/^@/, ''))}`;
}

function parseSocialMedia(tags: Tags): SocialMedia | null {
  const profile = (network: keyof SocialMedia) =>
    toProfileUrl(tags[`contact:${network}`] ?? tags[network], SOCIAL_BASE_URLS[network]);
  const socialMedia: SocialMedia = {
    facebook: profile('facebook'),
    instagram: profile('instagram'),
    twitter: profile('twitter'),
    tiktok: profile('tiktok'),
    youtube: profile('youtube'),
    linkedin: profile('linkedin'),
  };
  return Object.values(socialMedia).some(Boolean) ? socialMedia : null;
}
