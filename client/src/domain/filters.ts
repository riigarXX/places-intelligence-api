export interface SearchFilters {
  address: string;
  radius: number;
}

export const ADDRESS_LENGTH = { min: 3, max: 200 } as const;

export const DEFAULT_FILTERS: SearchFilters = {
  address: '',
  radius: 500,
};

/** Vacía es válida: significa buscar alrededor de un punto del mapa. */
export function isValidAddress(address: string): boolean {
  const length = address.trim().length;
  return length === 0 || (length >= ADDRESS_LENGTH.min && length <= ADDRESS_LENGTH.max);
}
