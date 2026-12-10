import { businessKey, parseStoredBusiness, type Business } from './business';
import { isFiniteNumber, isRecord } from './guards';

export const LEAD_STATUSES = ['new', 'contacted', 'interested', 'client', 'discarded'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'Nuevo',
  contacted: 'Contactado',
  interested: 'Interesado',
  client: 'Cliente',
  discarded: 'Descartado',
};

export const MAX_NOTES_LENGTH = 2000;

export interface Lead {
  key: string;
  business: Business;
  /**
   * Radio de la búsqueda en la que se guardó, necesario para recalcular la puntuación.
   * Es 0 si se guardó desde el listado nacional, sin distancia ni radio.
   */
  radius: number;
  attribution: string;
  status: LeadStatus;
  notes: string;
  savedAt: string;
  updatedAt: string;
}

const STORAGE_VERSION = 1;

export function isLeadStatus(value: unknown): value is LeadStatus {
  return LEAD_STATUSES.includes(value as LeadStatus);
}

function parseLead(value: unknown): Lead | null {
  if (!isRecord(value)) return null;
  const business = parseStoredBusiness(value.business);
  if (!business) return null;
  const savedAt = typeof value.savedAt === 'string' ? value.savedAt : new Date(0).toISOString();

  return {
    key: businessKey(business),
    business,
    radius:
      business.distanceMeters === null ? 0 : isFiniteNumber(value.radius) && value.radius > 0 ? value.radius : 500,
    attribution: typeof value.attribution === 'string' ? value.attribution : '',
    status: isLeadStatus(value.status) ? value.status : 'new',
    notes: typeof value.notes === 'string' ? value.notes.slice(0, MAX_NOTES_LENGTH) : '',
    savedAt,
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : savedAt,
  };
}

/** `damaged` indica que se ha perdido algo al leer y conviene respaldar el original. */
export function parseStoredLeads(raw: string | null): { leads: Lead[]; damaged: boolean } {
  if (raw === null) return { leads: [], damaged: false };

  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return { leads: [], damaged: true };
  }
  if (!isRecord(stored) || stored.version !== STORAGE_VERSION || !Array.isArray(stored.leads)) {
    return { leads: [], damaged: true };
  }

  const byKey = new Map<string, Lead>();
  let damaged = false;
  for (const item of stored.leads) {
    const lead = parseLead(item);
    if (lead) byKey.set(lead.key, lead);
    else damaged = true;
  }
  return { leads: [...byKey.values()], damaged };
}

export function serializeLeads(leads: Lead[]): string {
  return JSON.stringify({ version: STORAGE_VERSION, leads });
}

export function countByStatus(leads: Lead[]): Record<LeadStatus, number> {
  const counts = Object.fromEntries(LEAD_STATUSES.map((status) => [status, 0])) as Record<LeadStatus, number>;
  for (const lead of leads) counts[lead.status] += 1;
  return counts;
}
