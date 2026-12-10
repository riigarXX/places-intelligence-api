import type { BusinessCategory, CategoryId } from '../../../domain/category.js';

interface TagSelector {
  key: string;
  /** Sin valores significa "cualquier valor de la clave". */
  values?: string[];
}

/**
 * El orden importa: un elemento se clasifica en la primera categoría que coincide, así que las
 * categorías genéricas (`shop`, `office`) van al final.
 */
const OSM_CATEGORIES: Record<CategoryId, TagSelector[]> = {
  restaurant: [{ key: 'amenity', values: ['restaurant', 'food_court'] }],
  cafe: [{ key: 'amenity', values: ['cafe', 'ice_cream'] }],
  bar: [{ key: 'amenity', values: ['bar', 'pub', 'biergarten'] }],
  fast_food: [{ key: 'amenity', values: ['fast_food'] }],
  bakery: [{ key: 'shop', values: ['bakery', 'pastry', 'confectionery'] }],
  supermarket: [{ key: 'shop', values: ['supermarket', 'convenience', 'greengrocer', 'butcher', 'deli'] }],
  clothing: [{ key: 'shop', values: ['clothes', 'shoes', 'boutique', 'fashion_accessories'] }],
  pharmacy: [
    { key: 'amenity', values: ['pharmacy'] },
    { key: 'shop', values: ['chemist'] },
  ],
  health: [
    { key: 'amenity', values: ['clinic', 'doctors', 'dentist', 'hospital', 'veterinary'] },
    { key: 'healthcare' },
  ],
  beauty: [{ key: 'shop', values: ['hairdresser', 'beauty', 'cosmetics', 'massage', 'tattoo'] }],
  fitness: [{ key: 'leisure', values: ['fitness_centre', 'sports_centre'] }],
  bank: [{ key: 'amenity', values: ['bank', 'bureau_de_change'] }],
  hotel: [{ key: 'tourism', values: ['hotel', 'hostel', 'guest_house', 'motel', 'apartment'] }],
  fuel: [{ key: 'amenity', values: ['fuel'] }],
  car_repair: [{ key: 'shop', values: ['car_repair', 'tyres', 'motorcycle_repair'] }],
  education: [
    {
      key: 'amenity',
      values: ['school', 'university', 'college', 'kindergarten', 'language_school', 'driving_school', 'music_school'],
    },
  ],
  entertainment: [
    { key: 'amenity', values: ['cinema', 'theatre', 'nightclub', 'arts_centre', 'casino'] },
    { key: 'tourism', values: ['museum', 'gallery'] },
  ],
  shop: [{ key: 'shop' }],
  office: [{ key: 'office' }, { key: 'craft' }],
};

const IGNORED_VALUES = new Set(['no', 'vacant']);

function matches(tags: Record<string, string>, { key, values }: TagSelector): boolean {
  const value = tags[key];
  if (value === undefined || IGNORED_VALUES.has(value)) return false;
  return values === undefined || values.includes(value);
}

export function categoryFromTags(tags: Record<string, string>): BusinessCategory {
  const entry = Object.entries(OSM_CATEGORIES).find(([, selectors]) =>
    selectors.some((selector) => matches(tags, selector)),
  );
  return (entry?.[0] as CategoryId | undefined) ?? 'other';
}

/** Filtros de Overpass QL; los de una misma clave se agrupan para abaratar la consulta. */
export function overpassFilters(category?: CategoryId): string[] {
  const selectors = category ? OSM_CATEGORIES[category] : Object.values(OSM_CATEGORIES).flat();
  const valuesByKey = new Map<string, Set<string> | null>();

  for (const { key, values } of selectors) {
    const current = valuesByKey.get(key);
    if (!values || current === null) valuesByKey.set(key, null);
    else valuesByKey.set(key, new Set([...(current ?? []), ...values]));
  }

  return [...valuesByKey].map(([key, values]) =>
    values ? `["${key}"~"^(${[...values].join('|')})$"]` : `["${key}"]`,
  );
}
