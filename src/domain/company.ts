import type { SocialMedia } from './business.js';
import type { BusinessCategory } from './category.js';
import type { Coordinates } from './coordinates.js';

/** Empresa con la ficha completa: ningún dato falta. */
export interface Company {
  name: string;
  category: BusinessCategory;
  address: string;
  /** `null` si el código postal no corresponde a ninguna provincia. */
  province: string | null;
  phone: string;
  email: string;
  /** Web propia, nunca un perfil de red social. */
  website: string;
  /** Al menos una red tiene perfil. */
  socialMedia: SocialMedia;
  coordinates: Coordinates;
}
