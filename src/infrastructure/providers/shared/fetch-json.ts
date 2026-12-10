import { DomainError, ProviderTimeoutError } from '../../../domain/errors.js';

export interface FetchJsonOptions {
  /** Nombre del servicio, solo para los logs. */
  service: string;
  timeoutMs: number;
  userAgent: string;
  unavailable: (options: { cause: unknown }) => DomainError;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

/** Respuesta HTTP no satisfactoria; viaja como `cause` del error de dominio. */
export class UpstreamHttpError extends Error {
  constructor(
    service: string,
    readonly status: number,
    readonly retryAfterMs: number | null,
  ) {
    super(`${service} respondió con HTTP ${status}`);
    this.name = 'UpstreamHttpError';
  }
}

/** `Retry-After` admite segundos o una fecha HTTP. */
function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  if (/^\d+$/.test(header.trim())) return Number(header) * 1000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

export async function fetchJson(url: string, options: FetchJsonOptions): Promise<unknown> {
  const { service, timeoutMs, userAgent, unavailable, method = 'GET', headers, body } = options;

  try {
    const response = await fetch(url, {
      method,
      headers: { Accept: 'application/json', 'User-Agent': userAgent, ...headers },
      ...(body === undefined ? {} : { body }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      await response.body?.cancel();
      const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'));
      const cause = new UpstreamHttpError(service, response.status, retryAfterMs);
      if (response.status === 408 || response.status === 504) throw new ProviderTimeoutError({ cause });
      throw unavailable({ cause });
    }

    return await response.json();
  } catch (error) {
    if (error instanceof DomainError) throw error;
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new ProviderTimeoutError({ cause: new Error(`${service} superó ${timeoutMs} ms`) });
    }
    throw unavailable({ cause: error });
  }
}
