import type { DomainErrorCode } from '../../domain/errors.js';

export type ErrorCode =
  | DomainErrorCode
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'ROUTE_NOT_FOUND'
  | 'RATE_LIMIT_EXCEEDED'
  | 'INTERNAL_ERROR';

interface ErrorDefinition {
  status: number;
  title: string;
  /** Detalle de ejemplo para la documentación y valor por defecto en errores HTTP. */
  detail: string;
}

export const ERROR_CATALOG: Record<ErrorCode, ErrorDefinition> = {
  VALIDATION_FAILED: {
    status: 400,
    title: 'Parámetros no válidos',
    detail: 'La petición contiene parámetros no válidos.',
  },
  LOCATION_REQUIRED: {
    status: 400,
    title: 'Falta la ubicación',
    detail: 'Indica una ubicación: los parámetros "lat" y "lng", o bien "address".',
  },
  UNAUTHORIZED: {
    status: 401,
    title: 'No autorizado',
    detail: 'Falta la clave de API o no es válida. Envíala en la cabecera "X-API-Key".',
  },
  ADDRESS_NOT_FOUND: {
    status: 404,
    title: 'Dirección no encontrada',
    detail: 'No se ha encontrado ninguna ubicación para la dirección indicada.',
  },
  ROUTE_NOT_FOUND: {
    status: 404,
    title: 'Ruta no encontrada',
    detail: 'La ruta solicitada no existe. Consulta la documentación en /docs.',
  },
  RATE_LIMIT_EXCEEDED: {
    status: 429,
    title: 'Demasiadas peticiones',
    detail: 'Has superado el límite de peticiones. Espera antes de volver a intentarlo.',
  },
  BUSINESS_PROVIDER_UNAVAILABLE: {
    status: 502,
    title: 'Proveedor de negocios no disponible',
    detail: 'El proveedor de negocios no está disponible. Inténtalo de nuevo en unos minutos.',
  },
  GEOCODING_PROVIDER_UNAVAILABLE: {
    status: 502,
    title: 'Geocodificación no disponible',
    detail: 'El servicio de geocodificación no está disponible. Inténtalo de nuevo en unos minutos.',
  },
  NATIONAL_DATA_UNAVAILABLE: {
    status: 503,
    title: 'Datos nacionales no disponibles',
    detail: 'No hay datos nacionales descargados. Ejecuta "npm run data:download -- espana" y reinicia el servidor.',
  },
  PROVIDER_TIMEOUT: {
    status: 504,
    title: 'Tiempo de espera agotado',
    detail: 'Un proveedor externo ha tardado demasiado en responder. Prueba con un radio menor o reinténtalo.',
  },
  INTERNAL_ERROR: {
    status: 500,
    title: 'Error interno',
    detail: 'Se ha producido un error inesperado.',
  },
};

export interface FieldError {
  field: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: ErrorCode;
  detail: string;
  instance: string;
  requestId: string;
  errors?: FieldError[];
}

export function buildProblem(
  code: ErrorCode,
  context: { instance: string; requestId: string; detail?: string; errors?: FieldError[] },
): ProblemDetails {
  const definition = ERROR_CATALOG[code];
  return {
    type: `urn:nearby-business-api:problem:${code.toLowerCase().replaceAll('_', '-')}`,
    title: definition.title,
    status: definition.status,
    code,
    detail: context.detail ?? definition.detail,
    instance: context.instance,
    requestId: context.requestId,
    ...(context.errors ? { errors: context.errors } : {}),
  };
}
