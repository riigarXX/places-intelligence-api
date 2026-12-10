import type { SecurityStatus } from '../domain/company';
import type { LeadStatus } from '../domain/leads';
import type { OpportunityTier } from '../domain/score';

/**
 * Colores de los marcadores e indicadores de oportunidad. Los componentes los exponen
 * como la variable CSS `--tier-color`.
 */
export const TIERS: Record<OpportunityTier, { label: string; color: string }> = {
  high: { label: 'Alta', color: '#4ade80' },
  medium: { label: 'Media', color: '#fbbf24' },
  low: { label: 'Baja', color: '#94a3b8' },
};

/** Colores por estado del lead, expuestos como la variable CSS `--status-color`. */
export const LEAD_STATUS_COLORS: Record<LeadStatus, string> = {
  new: '#60a5fa',
  contacted: '#e879f9',
  interested: '#fbbf24',
  client: '#4ade80',
  discarded: '#94a3b8',
};

/** Color de acento del listado nacional, donde la oportunidad no aplica. */
export const NATIONAL_MARKER_COLOR = '#38bdf8';

/**
 * Marcadores de las empresas según la ciberseguridad. Azul y naranja se distinguen también con
 * daltonismo, y «Sin comprobar» va además hueco para no depender solo del color.
 */
export const SECURITY_MARKERS: Record<SecurityStatus, { label: string; color: string }> = {
  detected: { label: 'Detectado', color: NATIONAL_MARKER_COLOR },
  not_detected: { label: 'No detectado', color: '#fb923c' },
  unknown: { label: 'Sin comprobar', color: '#cbd5e1' },
};

/** Contorno de los marcadores de negocios guardados, expuesto como `--saved-color`. */
export const SAVED_MARKER_COLOR = '#a78bfa';
