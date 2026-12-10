/** Reglas que solo pueden decidirse comparando un negocio con el resto de los de su zona. */
import type { SocialMedia, Website } from './business.js';

export interface ZoneBusiness {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: Website;
  socialMedia: SocialMedia | null;
  brand: string | null;
  employeesAtLocation: number | null;
  organizationIds: string[];
}

/** Locales con el mismo nombre a partir de los cuales se considera una cadena. */
export const CHAIN_MIN_REPEATED_NAMES = 3;
/** Empleados en un local a partir de los cuales no es un negocio pequeño. */
export const CHAIN_MIN_EMPLOYEES = 50;

/** Cuota que debe reunir una provincia para considerar que la zona pertenece a ella. */
const MAIN_PROVINCE_MIN_SHARE = 0.8;
/** Por debajo de esta cuota, otra provincia es un error y no un límite provincial cercano. */
const STRAY_PROVINCE_MAX_SHARE = 0.05;
const MIN_POSTCODES_TO_JUDGE = 10;

/**
 * Cadenas muy conocidas que a menudo llegan sin marca y, en un radio pequeño, con un solo local.
 * Se comparan con el nombre en minúsculas, sin acentos ni signos.
 */
const KNOWN_CHAINS = new RegExp(
  [
    // Al principio del nombre.
    '^(100 montaditos|abanca|aldi|bankinter|bbva|burger king|caixabank|carrefour|cepsa|decathlon|domino s|el corte ingles|ibercaja|ing direct|kfc|kutxabank|laboral kutxa|lidl|mapfre|mcdonald s|mercadona|movistar|mutua madrilena|openbank|repsol|rodilla|starbucks|telepizza|unicaja|vips|vodafone|western union|zara)\\b',
    // En cualquier posición.
    '\\b(banco sabadell|banco santander|deutsche bank)\\b',
    // Palabras comunes: solo como nombre completo.
    '^(ing|santander)$',
  ].join('|'),
);
/** Longitud mínima de una marca para reconocerla al principio de un nombre más largo. */
const MIN_BRAND_PREFIX_LENGTH = 5;

const normalizeName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .trim();

/** Los dos primeros dígitos del código postal identifican la provincia. */
function provinceOf(address: string | null): string | null {
  return address?.match(/\b\d{5}\b/g)?.at(-1)?.slice(0, 2) ?? null;
}

function countBy<T>(items: T[], key: (item: T) => string | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const value = key(item);
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/** Descarta las fichas cuyo código postal es de una provincia ajena a la zona: están mal ubicadas. */
export function discardMisplaced<T extends ZoneBusiness>(businesses: T[]): T[] {
  const provinces = countBy(businesses, (business) => provinceOf(business.address));
  const total = [...provinces.values()].reduce((sum, count) => sum + count, 0);
  const hasMainProvince = [...provinces.values()].some((count) => count / total >= MAIN_PROVINCE_MIN_SHARE);
  if (total < MIN_POSTCODES_TO_JUDGE || !hasMainProvince) return businesses;

  return businesses.filter((business) => {
    const province = provinceOf(business.address);
    return province === null || (provinces.get(province) ?? 0) / total >= STRAY_PROVINCE_MAX_SHARE;
  });
}

const phoneDigits = (phone: string) => phone.replace(/\D/g, '').slice(-9);

/** Une las fichas con el mismo nombre y teléfono, conservando la primera y completando lo que le falte. */
export function mergeDuplicates<T extends ZoneBusiness>(businesses: T[]): T[] {
  const unique = new Map<string | T, T>();
  for (const business of businesses) {
    const key = business.phone ? `${normalizeName(business.name)}|${phoneDigits(business.phone)}` : business;
    const kept = unique.get(key);
    unique.set(key, kept ? complete(kept, business) : business);
  }
  return [...unique.values()];
}

function complete<T extends ZoneBusiness>(kept: T, duplicate: T): T {
  return {
    ...kept,
    address: kept.address ?? duplicate.address,
    email: kept.email ?? duplicate.email,
    website: kept.website.available ? kept.website : duplicate.website,
    socialMedia: kept.socialMedia ?? duplicate.socialMedia,
    brand: kept.brand ?? duplicate.brand,
    employeesAtLocation: kept.employeesAtLocation ?? duplicate.employeesAtLocation,
    organizationIds: [...new Set([...kept.organizationIds, ...duplicate.organizationIds])],
  };
}

/**
 * Cadena: tiene marca o ficha de organización, es un local con mucha plantilla, su nombre se repite
 * en la zona, coincide con una marca presente en ella o es una cadena conocida.
 */
export function chainDetector(zone: ZoneBusiness[]): (business: ZoneBusiness) => boolean {
  const names = countBy(zone, (business) => normalizeName(business.name));
  const brands = new Set(zone.flatMap((business) => (business.brand ? [normalizeName(business.brand)] : [])));
  brands.delete('');

  const matchesBrand = (name: string) => {
    const words = name.split(' ');
    return words.some((_, index) => {
      const prefix = words.slice(0, index + 1).join(' ');
      return brands.has(prefix) && (prefix === name || prefix.length >= MIN_BRAND_PREFIX_LENGTH);
    });
  };

  return (business) => {
    const name = normalizeName(business.name);
    return (
      business.brand !== null ||
      business.organizationIds.length > 0 ||
      (business.employeesAtLocation ?? 0) >= CHAIN_MIN_EMPLOYEES ||
      (names.get(name) ?? 0) >= CHAIN_MIN_REPEATED_NAMES ||
      KNOWN_CHAINS.test(name) ||
      matchesBrand(name)
    );
  };
}
