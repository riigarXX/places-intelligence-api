import type { ErrorCode, FieldError } from './error-catalog.js';

/** Errores propios de la capa HTTP (los de negocio viven en el dominio). */
export class HttpError extends Error {
  constructor(
    readonly code: Extract<
      ErrorCode,
      'VALIDATION_FAILED' | 'UNAUTHORIZED' | 'ROUTE_NOT_FOUND' | 'RATE_LIMIT_EXCEEDED'
    >,
    readonly fieldErrors?: FieldError[],
  ) {
    super(code);
    this.name = 'HttpError';
  }
}
