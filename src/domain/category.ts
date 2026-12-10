export const CATEGORY_IDS = [
  'restaurant',
  'cafe',
  'bar',
  'fast_food',
  'bakery',
  'supermarket',
  'clothing',
  'shop',
  'pharmacy',
  'health',
  'beauty',
  'fitness',
  'bank',
  'hotel',
  'fuel',
  'car_repair',
  'education',
  'entertainment',
  'office',
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

/** `other` clasifica resultados que no encajan en ninguna categoría filtrable. */
export type BusinessCategory = CategoryId | 'other';

export interface Category {
  id: CategoryId;
  name: string;
}

const CATEGORY_NAMES: Record<CategoryId, string> = {
  restaurant: 'Restaurantes',
  cafe: 'Cafeterías',
  bar: 'Bares y pubs',
  fast_food: 'Comida rápida',
  bakery: 'Panaderías y pastelerías',
  supermarket: 'Supermercados y alimentación',
  clothing: 'Ropa y calzado',
  shop: 'Otras tiendas',
  pharmacy: 'Farmacias',
  health: 'Salud (clínicas, médicos, dentistas)',
  beauty: 'Peluquería y belleza',
  fitness: 'Gimnasios y deporte',
  bank: 'Bancos',
  hotel: 'Alojamiento',
  fuel: 'Gasolineras',
  car_repair: 'Talleres mecánicos',
  education: 'Educación',
  entertainment: 'Ocio y cultura',
  office: 'Oficinas y servicios profesionales',
};

export const CATEGORIES: readonly Category[] = CATEGORY_IDS.map((id) => ({
  id,
  name: CATEGORY_NAMES[id],
}));
