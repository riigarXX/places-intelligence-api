import { DomainError } from '../../../domain/errors.js';
import { UpstreamHttpError } from '../shared/fetch-json.js';

/** Saturación o fallo pasajero del servidor. Los timeouts propios no se reintentan: ya han tardado demasiado. */
const TRANSIENT_STATUSES = new Set([429, 502, 503, 504]);
const BACKOFF_DELAYS_MS = [1000, 2000, 4000];
/** Si el servidor pide esperar más, no compensa mantener al cliente a la espera. */
const MAX_RETRY_AFTER_MS = 10_000;
/** Con menos margen que este, un nuevo intento acabaría casi seguro en timeout. */
const MIN_ATTEMPT_MS = 1000;

export interface RetryOptions {
  budgetMs: number;
  sleep: (ms: number) => Promise<void>;
}

/** Reintenta con backoff exponencial sin superar `budgetMs`. Si se rinde, lanza el último error. */
export async function withRetry<T>(
  attempt: (timeoutMs: number) => Promise<T>,
  { budgetMs, sleep }: RetryOptions,
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  let timeoutMs = budgetMs;

  for (let retry = 0; ; retry += 1) {
    try {
      return await attempt(timeoutMs);
    } catch (error) {
      const delayMs = retryDelay(error, BACKOFF_DELAYS_MS[retry]);
      if (delayMs === null || Date.now() + delayMs + MIN_ATTEMPT_MS > deadline) throw error;
      await sleep(delayMs);
      timeoutMs = Math.max(MIN_ATTEMPT_MS, deadline - Date.now());
    }
  }
}

/** Milisegundos a esperar antes de reintentar, o `null` si no se debe reintentar. */
function retryDelay(error: unknown, backoffMs: number | undefined): number | null {
  if (backoffMs === undefined || !(error instanceof DomainError)) return null;
  const { cause } = error;
  if (!(cause instanceof UpstreamHttpError) || !TRANSIENT_STATUSES.has(cause.status)) return null;
  const retryAfterMs = cause.retryAfterMs ?? 0;
  return retryAfterMs > MAX_RETRY_AFTER_MS ? null : Math.max(backoffMs, retryAfterMs);
}
