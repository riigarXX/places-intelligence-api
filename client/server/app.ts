import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { ServerConfig } from './config.ts';
import { createProxy, PROXIED_PATHS } from './proxy.ts';
import { clientIp, createRateLimiter, forwardedFor, rateLimitKey } from './rate-limit.ts';
import { send, sendProblem, type Log } from './responses.ts';
import { loadStaticSite } from './static.ts';

const MAP_ORIGIN = 'https://tiles.openfreemap.org';

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${MAP_ORIGIN}`,
    `connect-src 'self' ${MAP_ORIGIN}`,
    "font-src 'self' data:",
    // MapLibre procesa las teselas en un worker.
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=15552000',
};

export async function createWebServer(config: ServerConfig, distDirectory: string, log: Log): Promise<Server> {
  const serveStatic = await loadStaticSite(distDirectory);
  const proxy = createProxy(config, log);
  const retryAfter = createRateLimiter(config.rateLimit);
  let forwardedLogged = false;

  /** Sirve para ajustar TRUST_PROXY_HOPS sin registrar direcciones IP. */
  function logForwardedOnce(request: IncomingMessage) {
    const entries = forwardedFor(request).length;
    if (forwardedLogged || entries === 0) return;
    forwardedLogged = true;
    log(`Primera petición con X-Forwarded-For: ${entries} entradas (TRUST_PROXY_HOPS=${config.trustProxyHops}).`);
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);

    const url = request.url ?? '/';
    const queryStart = url.indexOf('?');
    const path = queryStart === -1 ? url : url.slice(0, queryStart);
    const search = queryStart === -1 ? '' : url.slice(queryStart);
    const isApi = path === '/api' || path.startsWith('/api/');

    if (path === '/healthz') {
      send(response, 200, 'application/json', JSON.stringify({ status: 'ok' }));
      return;
    }

    if (isApi || path === '/health') {
      if (!PROXIED_PATHS.has(path)) {
        sendProblem(response, 404, 'ROUTE_NOT_FOUND', 'La ruta no existe.');
        return;
      }
      if (request.method !== 'GET') {
        sendProblem(response, 405, 'METHOD_NOT_ALLOWED', 'Solo se admite GET.', { Allow: 'GET' });
        return;
      }
      // Igual que en la API, la comprobación de estado no consume el límite.
      if (isApi) {
        logForwardedOnce(request);
        const seconds = retryAfter(rateLimitKey(clientIp(request, config.trustProxyHops)));
        if (seconds > 0) {
          sendProblem(response, 429, 'RATE_LIMIT_EXCEEDED', 'Has superado el límite de peticiones.', {
            'Retry-After': String(seconds),
          });
          return;
        }
      }
      await proxy(path, search, response);
      return;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      sendProblem(response, 405, 'METHOD_NOT_ALLOWED', 'Solo se admite GET.', { Allow: 'GET, HEAD' });
      return;
    }
    serveStatic(path, request, response);
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      log(`Error inesperado: ${error instanceof Error ? error.name : 'desconocido'}.`);
      if (response.headersSent) response.destroy();
      else sendProblem(response, 500, 'INTERNAL_ERROR', 'Error inesperado.');
    });
  });
  // Mayor que el del proxy de Render, para que no reutilice una conexión que se está cerrando.
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;
  return server;
}
