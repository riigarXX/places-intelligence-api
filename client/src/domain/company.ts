import { parseStoredBusiness, type Business } from './business';
import { isFiniteNumber, isRecord, textOrNull } from './guards';
import { toProspect, type Prospect } from './prospect';
import { fold } from './format';

export const SOCIAL_NETWORKS = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  twitter: 'Twitter',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
} as const;

export type SocialNetwork = keyof typeof SOCIAL_NETWORKS;
export type SocialMedia = Partial<Record<SocialNetwork, string>>;

export const SECURITY_PROVIDER_TYPES = {
  email_security: 'Correo seguro',
  web_protection: 'Protección web',
  dmarc_monitoring: 'Monitorización DMARC',
} as const;

export type SecurityProviderType = keyof typeof SECURITY_PROVIDER_TYPES;

export interface SecurityProvider {
  name: string;
  type: SecurityProviderType;
  evidence: string;
}

export type Cybersecurity =
  | { status: 'detected'; providers: SecurityProvider[] }
  | { status: 'not_detected' | 'unknown'; providers: [] };

export type SecurityStatus = Cybersecurity['status'];

export const SECURITY_STATUS_LABELS = {
  not_detected: 'No detectado',
  unknown: 'No se pudo comprobar',
} as const;

/** Empresa del listado nacional. */
export interface Company {
  rank: number;
  business: Business;
  province: string | null;
  socialMedia: SocialMedia;
  cybersecurity: Cybersecurity;
}

export interface NationalCompany extends Company {
  prospect: Prospect;
}

function parseSocialMedia(value: unknown): SocialMedia {
  if (!isRecord(value)) return {};
  const socialMedia: SocialMedia = {};
  for (const network of Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]) {
    const url = textOrNull(value[network]);
    if (url) socialMedia[network] = url;
  }
  return socialMedia;
}

function parseProvider(value: unknown): SecurityProvider | null {
  if (!isRecord(value)) return null;
  const name = textOrNull(value.name);
  const { type } = value;
  if (!name || typeof type !== 'string' || !Object.hasOwn(SECURITY_PROVIDER_TYPES, type)) return null;
  return { name, type: type as SecurityProviderType, evidence: textOrNull(value.evidence) ?? '' };
}

/** Ante datos incompletos se responde «desconocido»: nunca se afirma que no hay protección sin saberlo. */
function parseCybersecurity(value: unknown): Cybersecurity {
  if (isRecord(value)) {
    if (value.status === 'not_detected') return { status: 'not_detected', providers: [] };
    if (value.status === 'detected' && Array.isArray(value.providers)) {
      const providers = value.providers
        .map(parseProvider)
        .filter((provider): provider is SecurityProvider => provider !== null);
      if (providers.length > 0) return { status: 'detected', providers };
    }
  }
  return { status: 'unknown', providers: [] };
}

/** Valida un elemento no fiable de la respuesta nacional. */
export function parseCompany(value: unknown): Company | null {
  if (!isRecord(value) || !isFiniteNumber(value.rank)) return null;
  // El listado no tiene punto de búsqueda ni informa de empleados o ficha en un mapa externo.
  const business = parseStoredBusiness({ ...value, distanceMeters: null, employees: null, mapUrl: null });
  if (!business) return null;
  return {
    rank: value.rank,
    business,
    province: textOrNull(value.province),
    socialMedia: parseSocialMedia(value.socialMedia),
    cybersecurity: parseCybersecurity(value.cybersecurity),
  };
}

/** Descarta duplicados (misma clave de lead) conservando el mejor situado. */
export function toNationalCompanies(companies: Company[]): NationalCompany[] {
  const byKey = new Map<string, NationalCompany>();
  for (const company of companies) {
    const prospect = toProspect(company.business, 0);
    if (!byKey.has(prospect.key)) byKey.set(prospect.key, { ...company, prospect });
  }
  return [...byKey.values()];
}

export function countSecurityStatuses(statuses: Iterable<SecurityStatus>): Record<SecurityStatus, number> {
  const counts: Record<SecurityStatus, number> = { detected: 0, not_detected: 0, unknown: 0 };
  for (const status of statuses) counts[status] += 1;
  return counts;
}

export function filterCompanies(
  companies: NationalCompany[],
  query: string,
  categoryName: (id: string) => string,
): NationalCompany[] {
  const needle = fold(query.trim());
  if (!needle) return companies;
  return companies.filter(({ business, province, cybersecurity }) =>
    fold(
      [
        business.name,
        business.address ?? '',
        province ?? '',
        categoryName(business.category),
        ...cybersecurity.providers.map((provider) => provider.name),
      ].join(' '),
    ).includes(needle),
  );
}
