import type { BusinessCategory, CategoryId } from '../../../domain/category.js';

/** Tipos de la "Table A" de Places API (New). */
const GOOGLE_TYPES: Record<CategoryId, string[]> = {
  restaurant: ['restaurant'],
  cafe: ['cafe', 'coffee_shop', 'ice_cream_shop'],
  bar: ['bar'],
  fast_food: ['fast_food_restaurant'],
  bakery: ['bakery'],
  supermarket: ['supermarket', 'grocery_store', 'convenience_store'],
  clothing: ['clothing_store', 'shoe_store'],
  pharmacy: ['pharmacy', 'drugstore'],
  health: ['hospital', 'doctor', 'dentist', 'dental_clinic', 'physiotherapist', 'veterinary_care'],
  beauty: ['beauty_salon', 'hair_salon', 'barber_shop', 'nail_salon', 'spa'],
  fitness: ['gym', 'fitness_center'],
  bank: ['bank'],
  hotel: ['hotel', 'hostel', 'guest_house', 'motel'],
  fuel: ['gas_station'],
  car_repair: ['car_repair'],
  education: ['school', 'primary_school', 'secondary_school', 'university', 'preschool'],
  entertainment: ['movie_theater', 'night_club', 'museum', 'art_gallery', 'casino'],
  shop: [
    'store',
    'book_store',
    'electronics_store',
    'furniture_store',
    'hardware_store',
    'jewelry_store',
    'florist',
    'pet_store',
    'shopping_mall',
    'department_store',
  ],
  office: ['lawyer', 'accounting', 'real_estate_agency', 'insurance_agency', 'travel_agency'],
};

/** Nearby Search admite como máximo 50 tipos: sin categoría se piden los más representativos. */
const DEFAULT_TYPES = [
  'restaurant', 'cafe', 'coffee_shop', 'bar', 'fast_food_restaurant', 'bakery', 'supermarket',
  'grocery_store', 'convenience_store', 'clothing_store', 'shoe_store', 'pharmacy', 'drugstore',
  'hospital', 'doctor', 'dentist', 'physiotherapist', 'veterinary_care', 'beauty_salon', 'hair_salon',
  'barber_shop', 'spa', 'gym', 'bank', 'hotel', 'hostel', 'gas_station', 'car_repair', 'school',
  'university', 'movie_theater', 'night_club', 'museum', 'store', 'book_store', 'electronics_store',
  'furniture_store', 'hardware_store', 'jewelry_store', 'florist', 'pet_store', 'shopping_mall',
  'department_store', 'lawyer', 'accounting', 'real_estate_agency', 'insurance_agency', 'travel_agency',
];

export function googleTypesFor(category?: CategoryId): string[] {
  return category ? GOOGLE_TYPES[category] : DEFAULT_TYPES;
}

/** `types` debe venir de más a menos específico (primero el tipo principal). */
export function categoryFromGoogleTypes(types: string[]): BusinessCategory {
  const entries = Object.entries(GOOGLE_TYPES) as [CategoryId, string[]][];
  for (const type of types) {
    const match = entries.find(([, googleTypes]) => googleTypes.includes(type));
    if (match) return match[0];
  }
  return 'other';
}
