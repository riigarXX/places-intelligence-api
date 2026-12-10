import type { Business } from './business';
import {
  SECURITY_PROVIDER_TYPES,
  SECURITY_STATUS_LABELS,
  SOCIAL_NETWORKS,
  type Cybersecurity,
  type NationalCompany,
} from './company';
import { LEAD_STATUS_LABELS, type Lead } from './leads';
import { scoreBusiness } from './score';

export type CsvValue = string | number | null;

/** Excel en configuración regional española espera `;` como separador. */
const SEPARATOR = ';';
const BOM = '﻿';
/** Inicios que una hoja de cálculo interpreta como fórmula (incluidas las variantes de ancho completo). */
const FORMULA_START = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/;

export function csvCell(value: CsvValue): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const neutralized = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

export function toCsv(headers: string[], rows: CsvValue[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(SEPARATOR));
  return `${BOM}${lines.join('\r\n')}\r\n`;
}

const BUSINESS_HEADERS = [
  'Nombre',
  'Categoría',
  'Dirección',
  'Distancia (m)',
  'Teléfono',
  'Email',
  'Web',
  'Empleados',
  'Latitud',
  'Longitud',
  'Mapa',
  'Puntuación',
];

function businessCells(business: Business, score: number, categoryName: (id: string) => string): CsvValue[] {
  return [
    business.name,
    categoryName(business.category),
    business.address,
    business.distanceMeters,
    business.phone,
    business.email,
    business.website,
    business.employees,
    business.coordinates.lat,
    business.coordinates.lng,
    business.mapUrl,
    score,
  ];
}

function cybersecurityCell(cybersecurity: Cybersecurity): string {
  if (cybersecurity.status !== 'detected') return SECURITY_STATUS_LABELS[cybersecurity.status];
  return cybersecurity.providers
    .map((provider) => `${provider.name} (${SECURITY_PROVIDER_TYPES[provider.type]})`)
    .join(', ');
}

export function companiesToCsv(
  companies: NationalCompany[],
  categoryName: (id: string) => string,
  attribution: string,
): string {
  const networks = Object.entries(SOCIAL_NETWORKS) as [keyof typeof SOCIAL_NETWORKS, string][];
  return toCsv(
    [
      'Puesto',
      'Nombre',
      'Categoría',
      'Dirección',
      'Provincia',
      'Teléfono',
      'Email',
      'Web',
      ...networks.map(([, label]) => label),
      'Ciberseguridad',
      'Latitud',
      'Longitud',
      'Atribución',
    ],
    companies.map(({ rank, province, socialMedia, cybersecurity, prospect: { business } }) => [
      rank,
      business.name,
      categoryName(business.category),
      business.address,
      province,
      business.phone,
      business.email,
      business.website,
      ...networks.map(([id]) => socialMedia[id] ?? null),
      cybersecurityCell(cybersecurity),
      business.coordinates.lat,
      business.coordinates.lng,
      attribution,
    ]),
  );
}

export function leadsToCsv(leads: Lead[], categoryName: (id: string) => string): string {
  return toCsv(
    [...BUSINESS_HEADERS, 'Estado', 'Notas', 'Guardado', 'Actualizado', 'Atribución'],
    leads.map((lead) => [
      ...businessCells(lead.business, scoreBusiness(lead.business, lead.radius).value, categoryName),
      LEAD_STATUS_LABELS[lead.status],
      lead.notes,
      lead.savedAt,
      lead.updatedAt,
      lead.attribution,
    ]),
  );
}
