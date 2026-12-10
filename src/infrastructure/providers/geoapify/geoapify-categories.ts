import { CATEGORY_IDS, type BusinessCategory, type CategoryId } from '../../../domain/category.js';

/** Claves de https://apidocs.geoapify.com/docs/places/#categories. Una clave incluye sus subcategorías. */
const GEOAPIFY_CATEGORIES: Record<CategoryId, string[]> = {
  restaurant: ['catering.restaurant', 'catering.food_court'],
  cafe: ['catering.cafe', 'catering.ice_cream'],
  bar: ['catering.bar', 'catering.pub', 'catering.biergarten', 'catering.taproom'],
  fast_food: ['catering.fast_food'],
  bakery: ['commercial.food_and_drink.bakery', 'commercial.food_and_drink.confectionery'],
  supermarket: [
    'commercial.supermarket',
    'commercial.convenience',
    'commercial.food_and_drink.fruit_and_vegetable',
    'commercial.food_and_drink.butcher',
    'commercial.food_and_drink.deli',
  ],
  clothing: ['commercial.clothing'],
  pharmacy: ['healthcare.pharmacy', 'commercial.health_and_beauty.pharmacy', 'commercial.chemist'],
  health: ['healthcare.clinic_or_praxis', 'healthcare.dentist', 'healthcare.hospital', 'pet.veterinary'],
  beauty: ['service.beauty', 'commercial.health_and_beauty.cosmetics'],
  fitness: ['sport.fitness.fitness_centre', 'sport.fitness.gym', 'sport.sports_centre'],
  bank: ['service.financial.bank', 'service.financial.bureau_de_change'],
  hotel: [
    'accommodation.hotel',
    'accommodation.hostel',
    'accommodation.guest_house',
    'accommodation.motel',
    'accommodation.apartment',
  ],
  fuel: ['service.vehicle.fuel'],
  car_repair: ['service.vehicle.repair.car', 'service.vehicle.repair.motorcycle'],
  education: [
    'education.school',
    'education.university',
    'education.college',
    'education.language_school',
    'education.driving_school',
    'education.music_school',
    'childcare.kindergarten',
  ],
  entertainment: [
    'entertainment.cinema',
    'entertainment.museum',
    'entertainment.culture.theatre',
    'entertainment.culture.arts_centre',
    'entertainment.culture.gallery',
    'adult.nightclub',
    'adult.casino',
  ],
  // Subcategorías de `commercial` que no pertenecen a ninguna categoría anterior.
  shop: [
    'commercial.shopping_mall',
    'commercial.department_store',
    'commercial.marketplace',
    'commercial.discount_store',
    'commercial.elektronics',
    'commercial.outdoor_and_sport',
    'commercial.vehicle',
    'commercial.hobby',
    'commercial.books',
    'commercial.gift_and_souvenir',
    'commercial.stationery',
    'commercial.newsagent',
    'commercial.tickets_and_lottery',
    'commercial.bag',
    'commercial.baby_goods',
    'commercial.garden',
    'commercial.houseware_and_hardware',
    'commercial.florist',
    'commercial.furniture_and_interior',
    'commercial.toy_and_game',
    'commercial.pet',
    'commercial.smoking',
    'commercial.second_hand',
    'commercial.jewelry',
    'commercial.watches',
    'commercial.art',
    'commercial.antiques',
    'commercial.video_and_music',
    'commercial.trade',
    'commercial.kiosk',
    'commercial.health_and_beauty.optician',
    'commercial.food_and_drink.drinks',
  ],
  office: ['office', 'service.travel_agency', 'service.estate_agent'],
};

export function geoapifyCategoriesFor(category?: CategoryId): string[] {
  if (category) return GEOAPIFY_CATEGORIES[category];
  // Sin filtro basta con `commercial`, que cubre todas las tiendas.
  return CATEGORY_IDS.flatMap((id) => (id === 'shop' ? ['commercial'] : GEOAPIFY_CATEGORIES[id]));
}

/** El orden de `CATEGORY_IDS` decide; cualquier otro `commercial.*` se considera una tienda. */
export function categoryFromGeoapify(categories: string[]): BusinessCategory {
  const includes = (key: string) =>
    categories.some((category) => category === key || category.startsWith(`${key}.`));
  const specific = CATEGORY_IDS.find((id) => GEOAPIFY_CATEGORIES[id].some(includes));
  if (specific) return specific;
  return includes('commercial') ? 'shop' : 'other';
}
