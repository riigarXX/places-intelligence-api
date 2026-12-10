import type { BusinessCategory } from './category.js';

/** Puntuación de un cliente potencial para vender páginas web y presencia digital. */
export const LEAD_WEIGHTS = {
  noOwnWebsite: 40,
  phone: 25,
  spanishMobile: 5,
  email: 10,
  likelyWebsite: -25,
  sector: { high: 20, medium: 10, low: 0 },
  chain: -50,
} as const;

export const MAX_SCORE_WITHOUT_CONTACT = 30;

export const PRIORITY_MIN_SCORE = { high: 70, medium: 40 } as const;

type SectorPotential = keyof typeof LEAD_WEIGHTS.sector;

export const SECTOR_POTENTIAL: Record<BusinessCategory, SectorPotential> = {
  restaurant: 'high',
  cafe: 'high',
  bar: 'high',
  bakery: 'high',
  beauty: 'high',
  fitness: 'high',
  health: 'high',
  car_repair: 'high',
  clothing: 'high',
  shop: 'high',
  hotel: 'high',
  entertainment: 'high',
  fast_food: 'medium',
  pharmacy: 'medium',
  education: 'medium',
  office: 'medium',
  bank: 'low',
  fuel: 'low',
  supermarket: 'low',
  other: 'low',
};

const SECTOR_REASONS: Record<SectorPotential, string> = {
  high: 'Sector con mucho potencial',
  medium: 'Sector con potencial medio',
  low: 'Sector con poco potencial',
};

export type LeadPriority = 'high' | 'medium' | 'low';

export interface LeadSignals {
  category: BusinessCategory;
  phone: string | null;
  email: string | null;
  hasOwnWebsite: boolean;
  hasSocialMedia: boolean;
  isChain: boolean;
}

export interface LeadScore {
  /** De 0 a 100. */
  score: number;
  priority: LeadPriority;
  reasons: string[];
}

/** Proveedores de correo con dominios en varios países: gmail.com, hotmail.es, yahoo.com.ar… */
const GENERIC_EMAIL_PROVIDERS = new Set([
  'aol', 'gmail', 'googlemail', 'gmx', 'hotmail', 'icloud', 'live', 'msn', 'outlook', 'proton', 'protonmail',
  'rocketmail', 'tutanota', 'wanadoo', 'yahoo', 'yandex', 'ymail',
]);
/** Correo de operadoras y servicios cuyo nombre, por sí solo, no los identifica. */
const GENERIC_EMAIL_DOMAINS = new Set([
  'euskaltel.net', 'jazztel.es', 'mac.com', 'mail.com', 'me.com', 'movistar.es', 'mundo-r.com', 'ono.com',
  'orange.es', 'pm.me', 'telecable.es', 'telefonica.es', 'telefonica.net', 'terra.com', 'terra.es', 'vodafone.es',
  'ya.com',
]);

/** Dominio del email si es del propio negocio, lo que sugiere que allí tiene una web. */
export function ownEmailDomain(email: string): string | null {
  const domain = /@([a-z0-9-]+(?:\.[a-z0-9-]+)+)\s*(?:[;,]|$)/i.exec(email)?.[1]?.toLowerCase();
  if (!domain || GENERIC_EMAIL_DOMAINS.has(domain)) return null;
  return GENERIC_EMAIL_PROVIDERS.has(domain.slice(0, domain.indexOf('.'))) ? null : domain;
}

const SPANISH_MOBILE = /^(\+|00)34[67]\d{8}$/;

export function isSpanishMobile(phone: string): boolean {
  return SPANISH_MOBILE.test(phone.replace(/[\s().-]/g, ''));
}

export function scoreLead(lead: LeadSignals): LeadScore {
  let score = 0;
  const reasons: string[] = [];
  const add = (points: number, reason: string) => {
    score += points;
    reasons.push(points === 0 ? reason : `${reason} (${points > 0 ? '+' : ''}${points})`);
  };

  if (lead.hasOwnWebsite) add(0, 'Ya tiene página web');
  else add(LEAD_WEIGHTS.noOwnWebsite, lead.hasSocialMedia ? 'Solo redes sociales, sin web propia' : 'Sin página web');

  if (lead.phone) {
    add(LEAD_WEIGHTS.phone, 'Tiene teléfono');
    if (isSpanishMobile(lead.phone)) add(LEAD_WEIGHTS.spanishMobile, 'Es un móvil, suele contestar el dueño');
  }
  if (lead.email) add(LEAD_WEIGHTS.email, 'Tiene email');

  const emailDomain = !lead.hasOwnWebsite && lead.email ? ownEmailDomain(lead.email) : null;
  if (emailDomain) add(LEAD_WEIGHTS.likelyWebsite, `Posible web en ${emailDomain}`);

  const potential = SECTOR_POTENTIAL[lead.category];
  add(LEAD_WEIGHTS.sector[potential], SECTOR_REASONS[potential]);

  if (lead.isChain) add(LEAD_WEIGHTS.chain, 'Parece una cadena');

  if (!lead.phone && !lead.email) {
    score = Math.min(score, MAX_SCORE_WITHOUT_CONTACT);
    reasons.push(`Sin teléfono ni email: máximo ${MAX_SCORE_WITHOUT_CONTACT}`);
  }

  score = Math.max(0, Math.min(100, score));
  return { score, priority: priorityFor(score), reasons };
}

function priorityFor(score: number): LeadPriority {
  if (score >= PRIORITY_MIN_SCORE.high) return 'high';
  return score >= PRIORITY_MIN_SCORE.medium ? 'medium' : 'low';
}
