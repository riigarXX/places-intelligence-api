import { CATEGORY_IDS, type BusinessCategory, type CategoryId } from '../../../domain/category.js';

/**
 * Nodos de `taxonomy.hierarchy` de Overture Places. Un lugar se clasifica con el nodo más específico
 * de su jerarquía que figure aquí. `other` excluye ramas que no son negocios útiles.
 */
const TAXONOMY_NODES: Record<BusinessCategory, string[]> = {
  restaurant: ['food_and_drink', 'restaurant', 'bistro', 'diner'],
  cafe: [
    'cafe',
    'coffee_shop',
    'tea_room',
    'bubble_tea_shop',
    'smoothie_juice_bar',
    'non_alcoholic_beverage_venue',
    'dessert_shop',
  ],
  bar: ['alcoholic_beverage_venue', 'bar', 'tapas_bar', 'gastropub'],
  fast_food: ['fast_food_restaurant', 'sandwich_shop', 'food_truck_stand'],
  bakery: ['bakery', 'candy_store', 'patisserie_cake_shop'],
  supermarket: [
    'grocery_store',
    'supermarket',
    'convenience_store',
    'butcher_shop',
    'fishmonger',
    'produce_store',
    'delicatessen',
  ],
  clothing: ['clothing_store', 'shoe_store', 'fashion_boutique', 'second_hand_clothing_store'],
  shop: ['shopping'],
  pharmacy: ['pharmacy_and_drug_store'],
  health: ['health_care', 'veterinary_care'],
  beauty: ['personal_or_beauty_service', 'wellness_service'],
  fitness: ['sport_or_fitness_facility'],
  bank: ['bank_or_credit_union', 'currency_exchange'],
  hotel: ['lodging'],
  fuel: ['gas_station'],
  car_repair: ['automotive_service', 'motorcycle_service'],
  education: ['education'],
  entertainment: [
    'nightlife_venue',
    'performing_arts_venue',
    'museum',
    'movie_theater',
    'gaming_venue',
    'art_gallery',
    'amusement_attraction',
  ],
  office: ['services_and_business', 'travel_service', 'animal_or_pet_service'],
  other: ['atm'],
};

const quote = (value: string) => `'${value}'`;

/** Expresión SQL que traduce una lista de nodos de taxonomía a nuestra categoría. */
export function categorySql(hierarchy: string): string {
  const entries = Object.entries(TAXONOMY_NODES) as [BusinessCategory, string[]][];
  const knownNodes = entries.flatMap(([, nodes]) => nodes).map(quote);
  const cases = entries
    .map(([category, nodes]) => `WHEN list_contains([${nodes.map(quote).join(', ')}], node) THEN '${category}'`)
    .join('\n    ');
  const deepest = `list_filter(${hierarchy}, lambda x: list_contains([${knownNodes.join(', ')}], x))[-1]`;
  return `list_transform([${deepest}], lambda node: CASE
    ${cases}
    ELSE 'other' END)[1]`;
}

export function toCategory(value: string): BusinessCategory {
  return CATEGORY_IDS.includes(value as CategoryId) ? (value as CategoryId) : 'other';
}
