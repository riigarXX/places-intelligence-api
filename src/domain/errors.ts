export type DomainErrorCode =
  | 'LOCATION_REQUIRED'
  | 'ADDRESS_NOT_FOUND'
  | 'BUSINESS_PROVIDER_UNAVAILABLE'
  | 'GEOCODING_PROVIDER_UNAVAILABLE'
  | 'NATIONAL_DATA_UNAVAILABLE'
  | 'PROVIDER_TIMEOUT';

/** El mensaje se muestra al cliente: nunca debe contener detalles internos (van en `cause`). */
export abstract class DomainError extends Error {
  abstract readonly code: DomainErrorCode;

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class LocationRequiredError extends DomainError {
  readonly code = 'LOCATION_REQUIRED';

  constructor() {
    super('Indica una ubicación: los parámetros "lat" y "lng", o bien "address".');
  }
}

export class AddressNotFoundError extends DomainError {
  readonly code = 'ADDRESS_NOT_FOUND';

  constructor() {
    super('No se ha encontrado ninguna ubicación para la dirección indicada.');
  }
}

export class BusinessProviderUnavailableError extends DomainError {
  readonly code = 'BUSINESS_PROVIDER_UNAVAILABLE';

  constructor(options?: { cause?: unknown }) {
    super('El proveedor de negocios no está disponible. Inténtalo de nuevo en unos minutos.', options);
  }
}

export class GeocodingProviderUnavailableError extends DomainError {
  readonly code = 'GEOCODING_PROVIDER_UNAVAILABLE';

  constructor(options?: { cause?: unknown }) {
    super('El servicio de geocodificación no está disponible. Inténtalo de nuevo en unos minutos.', options);
  }
}

export class NationalDataUnavailableError extends DomainError {
  readonly code = 'NATIONAL_DATA_UNAVAILABLE';

  constructor() {
    super('No hay datos nacionales descargados. Ejecuta "npm run data:download -- espana" y reinicia el servidor.');
  }
}

export class ProviderTimeoutError extends DomainError {
  readonly code = 'PROVIDER_TIMEOUT';

  constructor(options?: { cause?: unknown }) {
    super('Un proveedor externo ha tardado demasiado en responder. Prueba con un radio menor o reinténtalo.', options);
  }
}
