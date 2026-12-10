import type { ServerResponse } from 'node:http';
import type { ServerConfig } from './config.ts';
import { send, sendProblem, type Log } from './responses.ts';

/** Solo lo que usa la web (`src/api/client.ts`). */
export const PROXIED_PATHS: ReadonlySet<string> = new Set(['/api/v1/national', '/api/v1/categories', '/health']);

const FORWARDED_HEADERS = ['retry-after', 'x-request-id'];

const UNAVAILABLE_DETAIL =
  'La API no está disponible. Si llevaba un rato sin usarse puede tardar un minuto en arrancar: vuelve a intentarlo.';

export function createProxy({ apiUrl, apiKey, upstreamTimeoutMs }: ServerConfig, log: Log) {
  const base = `${apiUrl.origin}${apiUrl.pathname.replace(/\/+$/, '')}`;

  /** No se reenvía ninguna cabecera del navegador, así que su `X-API-Key` nunca llega a la API. */
  return async function proxy(path: string, search: string, response: ServerResponse): Promise<void> {
    const gone = new AbortController();
    response.once('close', () => gone.abort());
    const timeout = AbortSignal.timeout(upstreamTimeoutMs);

    let upstream: Response;
    let body: Buffer;
    try {
      upstream = await fetch(`${base}${path}${search}`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'prospect-radar-web',
          ...(path.startsWith('/api/') ? { 'X-API-Key': apiKey } : {}),
        },
        // Seguir una redirección enviaría la clave a otra dirección.
        redirect: 'manual',
        signal: AbortSignal.any([gone.signal, timeout]),
      });
      body = Buffer.from(await upstream.arrayBuffer());
    } catch (error) {
      if (gone.signal.aborted) return;
      if (timeout.aborted) {
        log(`La API no ha respondido en ${upstreamTimeoutMs} ms (${path}).`);
        sendProblem(response, 504, 'UPSTREAM_TIMEOUT', UNAVAILABLE_DETAIL);
        return;
      }
      log(`No se ha podido conectar con la API (${path}): ${errorCode(error)}.`);
      sendProblem(response, 502, 'UPSTREAM_UNAVAILABLE', UNAVAILABLE_DETAIL);
      return;
    }

    const { status } = upstream;
    if (status >= 300 && status < 400) {
      log(`La API ha respondido con una redirección (HTTP ${status}). Revisa API_URL (¿http en lugar de https?).`);
      sendProblem(response, 502, 'UPSTREAM_UNAVAILABLE', UNAVAILABLE_DETAIL);
      return;
    }
    if (status === 401) log('La API ha rechazado la clave (HTTP 401). Revisa API_KEY.');
    if (status === 429) log('La API ha aplicado su límite de peticiones (HTTP 429). Sube RATE_LIMIT_MAX en la API.');

    const headers: Record<string, string> = {};
    for (const name of FORWARDED_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers[name] = value;
    }
    const contentType = upstream.headers.get('content-type') ?? 'application/octet-stream';
    // Un error que no es JSON no viene de la API, sino del alojamiento (p. ej. mientras arranca).
    if (status >= 400 && !contentType.includes('json')) {
      sendProblem(response, status, 'UPSTREAM_UNAVAILABLE', UNAVAILABLE_DETAIL, headers);
      return;
    }
    send(response, status, contentType, body, headers);
  };
}

/** Solo el código: el mensaje de un error de red puede incluir datos de la petición. */
function errorCode(error: unknown): string {
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  return typeof cause?.code === 'string' ? cause.code : 'error de red';
}
