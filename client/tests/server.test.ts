import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, request, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createWebServer } from '../server/app';
import { loadConfig, type ServerConfig } from '../server/config';
import { clientIp, createRateLimiter, rateLimitKey } from '../server/rate-limit';

const KEY = 'clave-secreta-de-prueba-123456';

let root: string;
let dist: string;
let upstreamUrl: string;
let upstream: Server;
let received: { url: string; headers: IncomingHttpHeaders }[] = [];
let reply: (response: ServerResponse) => void;
const servers: Server[] = [];
let logs: string[] = [];

const listen = (server: Server) =>
  new Promise<string>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );

const close = (server: Server) =>
  new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });

async function start(overrides: Partial<ServerConfig> = {}): Promise<string> {
  const config = { ...loadConfig({ API_URL: upstreamUrl, API_KEY: KEY }), ...overrides };
  const server = await createWebServer(config, dist, (message) => logs.push(message));
  servers.push(server);
  return listen(server);
}

/** `fetch` normaliza `..` antes de enviar; aquí la ruta llega tal cual. */
const rawGet = (base: string, path: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const { hostname, port } = new URL(base);
    request({ hostname, port, path }, (response) => {
      let body = '';
      response.on('data', (chunk) => (body += chunk));
      response.on('end', () => resolve({ status: response.statusCode!, body }));
    })
      .on('error', reject)
      .end();
  });

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'prospect-radar-'));
  dist = join(root, 'dist');
  await mkdir(join(dist, 'assets'), { recursive: true });
  await writeFile(join(dist, 'index.html'), '<!doctype html>portada');
  await writeFile(join(dist, 'assets', 'index-abc123.js'), 'export {}');
  await writeFile(join(root, 'secreto.txt'), 'fuera-de-dist');
  upstream = createServer((req, res) => {
    received.push({ url: req.url!, headers: req.headers });
    reply(res);
  });
  upstreamUrl = await listen(upstream);
});

afterEach(async () => {
  await Promise.all(servers.splice(0).map(close));
  received = [];
  logs = [];
});

afterAll(async () => {
  await close(upstream);
  await rm(root, { recursive: true, force: true });
});

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => (response: ServerResponse) => {
  response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  response.end(JSON.stringify(body));
};

describe('proxy de la API', () => {
  it('añade la clave del servidor e ignora la del navegador y sus cabeceras', async () => {
    reply = json(200, { data: [] });
    const base = await start();
    const response = await fetch(`${base}/api/v1/national?limit=3&bbox=1,2,3,4`, {
      headers: { 'X-API-Key': 'clave-del-navegador', Cookie: 'a=1' },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [] });
    expect(received[0]!.url).toBe('/api/v1/national?limit=3&bbox=1,2,3,4');
    expect(received[0]!.headers['x-api-key']).toBe(KEY);
    expect(received[0]!.headers.cookie).toBeUndefined();
  });

  it('respeta un prefijo en API_URL y no envía la clave a /health', async () => {
    reply = json(200, { status: 'ok' });
    const base = await start({ apiUrl: new URL(`${upstreamUrl}/prefijo/`) });
    await fetch(`${base}/health`);
    expect(received[0]!.url).toBe('/prefijo/health');
    expect(received[0]!.headers['x-api-key']).toBeUndefined();
  });

  it('solo reenvía las rutas de la lista blanca', async () => {
    reply = json(200, {});
    const base = await start();
    for (const path of ['/api/v1/leads', '/api/v1/businesses/nearby', '/api', '/api/v1/national/', '/api/v1/../docs']) {
      expect((await rawGet(base, path)).status, path).toBe(404);
    }
    expect(received).toHaveLength(0);
  });

  it('solo admite GET', async () => {
    reply = json(200, {});
    const base = await start();
    for (const method of ['POST', 'HEAD', 'DELETE', 'OPTIONS']) {
      expect((await fetch(`${base}/api/v1/categories`, { method })).status, method).toBe(405);
    }
    expect(received).toHaveLength(0);
  });

  it('conserva el status y Retry-After de la API', async () => {
    reply = json(429, { code: 'RATE_LIMIT_EXCEEDED' }, { 'Retry-After': '17' });
    const response = await fetch(`${await start()}/api/v1/categories`);
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('17');
    expect(await response.json()).toEqual({ code: 'RATE_LIMIT_EXCEEDED' });
  });

  it('convierte un error que no es JSON en un problema con el mismo status', async () => {
    reply = (response) => {
      response.writeHead(503, { 'Content-Type': 'text/html', 'Retry-After': '5' });
      response.end('<h1>Arrancando</h1>');
    };
    const response = await fetch(`${await start()}/api/v1/categories`);
    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('5');
    expect(await response.json()).toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });

  it('no sigue redirecciones, para no entregar la clave a otro destino', async () => {
    reply = (response) => {
      response.writeHead(302, { Location: `${upstreamUrl}/otro` });
      response.end();
    };
    const response = await fetch(`${await start()}/api/v1/categories`, { redirect: 'manual' });
    expect(response.status).toBe(502);
    expect(response.headers.get('Location')).toBeNull();
    expect(received).toHaveLength(1);
  });

  it('responde 504 si la API tarda demasiado, sin revelar la clave', async () => {
    reply = () => {};
    const response = await fetch(`${await start({ upstreamTimeoutMs: 100 })}/api/v1/categories`);
    expect(response.status).toBe(504);
    expect(await response.text()).not.toContain(KEY);
    expect(logs.join()).not.toContain(KEY);
  });

  it('responde 502 si no puede conectar, sin revelar la clave ni la consulta', async () => {
    const closed = createServer();
    const url = await listen(closed);
    await close(closed);
    const response = await fetch(`${await start({ apiUrl: new URL(url) })}/api/v1/national?address=Gran+Via`);
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain(KEY);
    expect(logs.join()).not.toContain(KEY);
    expect(logs.join()).not.toContain('Gran');
  });

  it('avisa en el log de una clave rechazada sin escribirla', async () => {
    reply = json(401, { code: 'UNAUTHORIZED' });
    expect((await fetch(`${await start()}/api/v1/categories`)).status).toBe(401);
    expect(logs.join()).toContain('API_KEY');
    expect(logs.join()).not.toContain(KEY);
  });
});

describe('límite de peticiones', () => {
  const get = (base: string, forwarded: string) =>
    fetch(`${base}/api/v1/categories`, { headers: { 'X-Forwarded-For': forwarded } });

  it('cuenta por la IP que añade el proxy: falsear X-Forwarded-For no lo evita', async () => {
    reply = json(200, {});
    const base = await start({ trustProxyHops: 1, rateLimit: { windowMs: 60_000, max: 2 } });
    expect((await get(base, '203.0.113.7')).status).toBe(200);
    expect((await get(base, '1.1.1.1, 203.0.113.7')).status).toBe(200);
    const blocked = await get(base, '2.2.2.2, 203.0.113.7');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await get(base, '203.0.113.8')).status).toBe(200);
    expect(received).toHaveLength(3);
  });

  it('sin proxies de confianza ignora X-Forwarded-For', async () => {
    reply = json(200, {});
    const base = await start({ rateLimit: { windowMs: 60_000, max: 1 } });
    expect((await get(base, '1.1.1.1')).status).toBe(200);
    expect((await get(base, '2.2.2.2')).status).toBe(429);
  });

  it('no limita /health ni /healthz', async () => {
    reply = json(200, { status: 'ok' });
    const base = await start({ rateLimit: { windowMs: 60_000, max: 1 } });
    for (const path of ['/health', '/health', '/healthz', '/healthz']) {
      expect((await fetch(`${base}${path}`)).status).toBe(200);
    }
  });

  it('elige la entrada según los saltos de confianza y cae en la conexión si no es válida', () => {
    const from = (forwarded: string | undefined, hops: number) =>
      clientIp(
        { headers: { 'x-forwarded-for': forwarded }, socket: { remoteAddress: '10.0.0.1' } } as never,
        hops,
      );
    expect(from('9.9.9.9, 203.0.113.7, 172.16.0.1', 2)).toBe('203.0.113.7');
    expect(from('203.0.113.7', 3)).toBe('10.0.0.1');
    expect(from('basura', 1)).toBe('10.0.0.1');
    expect(from(undefined, 1)).toBe('10.0.0.1');
  });

  it('agrupa las direcciones IPv6 por /64', () => {
    expect(rateLimitKey('2001:db8:1:2:aaaa::1')).toBe(rateLimitKey('2001:0db8:0001:0002::ffff'));
    expect(rateLimitKey('2001:db8:1:2::1')).not.toBe(rateLimitKey('2001:db8:1:3::1'));
    expect(rateLimitKey('203.0.113.7')).toBe('203.0.113.7');
  });

  it('vuelve a admitir peticiones al terminar la ventana', () => {
    let time = 0;
    const retryAfter = createRateLimiter({ windowMs: 10_000, max: 1 }, () => time);
    expect(retryAfter('a')).toBe(0);
    expect(retryAfter('a')).toBe(10);
    time = 10_000;
    expect(retryAfter('a')).toBe(0);
  });
});

describe('archivos estáticos', () => {
  it('sirve los assets con su tipo y caché permanente', async () => {
    const response = await fetch(`${await start()}/assets/index-abc123.js`);
    expect(response.headers.get('Content-Type')).toBe('text/javascript; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toContain('immutable');
    expect(await response.text()).toBe('export {}');
  });

  it('devuelve index.html sin caché en cualquier otra ruta', async () => {
    const base = await start();
    for (const path of ['/', '/index.html', '/mis-leads?x=1']) {
      const response = await fetch(`${base}${path}`);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
      expect(response.headers.get('Cache-Control')).toBe('no-cache');
      expect(await response.text()).toContain('portada');
    }
  });

  it('responde 404 a un asset que no existe', async () => {
    expect((await fetch(`${await start()}/assets/viejo.js`)).status).toBe(404);
  });

  it('no sale de dist/', async () => {
    const base = await start();
    for (const path of [
      '/../secreto.txt',
      '/%2e%2e/secreto.txt',
      '/..%2fsecreto.txt',
      '/..%5csecreto.txt',
      '/assets/../../secreto.txt',
      '/assets/%2e%2e%2f%2e%2e%2fsecreto.txt',
    ]) {
      expect((await rawGet(base, path)).body, path).not.toContain('fuera-de-dist');
    }
  });

  it('envía cabeceras de seguridad que permiten el mapa', async () => {
    const csp = (await fetch(await start())).headers.get('Content-Security-Policy')!;
    expect(csp).toContain("connect-src 'self' https://tiles.openfreemap.org");
    expect(csp).toContain("worker-src 'self' blob:");
  });

  it('no arranca sin la web compilada', async () => {
    const config = loadConfig({ API_URL: upstreamUrl, API_KEY: KEY });
    await expect(createWebServer(config, join(dist, 'assets'), () => {})).rejects.toThrow('npm run build');
  });
});

describe('configuración', () => {
  it('exige API_URL y API_KEY', () => {
    expect(() => loadConfig({})).toThrow(/API_URL[\s\S]*API_KEY/);
  });

  it('rechaza una clave mal formada sin repetirla en el error', () => {
    for (const bad of ['con espacios secretos', 'una,dos-claves-secretas']) {
      expect(() => loadConfig({ API_URL: 'https://api.example.com', API_KEY: bad })).toThrow(
        expect.objectContaining({ message: expect.not.stringContaining(bad) }),
      );
    }
  });

  it('usa un timeout amplio para el arranque en frío', () => {
    expect(loadConfig({ API_URL: 'https://api.example.com', API_KEY: KEY }).upstreamTimeoutMs).toBe(90_000);
  });
});
