export function formatDistance(meters: number): string {
  return meters < 1000
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km`;
}

/** Normaliza un texto para comparar sin tildes ni mayúsculas. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}
