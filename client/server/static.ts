import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { sendProblem } from './responses.ts';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

interface StaticFile {
  path: string;
  size: number;
  contentType: string;
  cacheControl: string;
}

/**
 * Indexa `dist/` al arrancar. Solo se sirve lo que está en el índice, de modo que ninguna ruta
 * pedida puede salir de la carpeta.
 */
export async function loadStaticSite(directory: string) {
  const files = new Map<string, StaticFile>();
  for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const url = `/${relative(directory, path).split(sep).join('/')}`;
    files.set(url, {
      path,
      size: (await stat(path)).size,
      contentType: MIME_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
      // Vite pone un hash en el nombre de lo que hay en assets/: nunca cambia de contenido.
      cacheControl: url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
  }
  const index = files.get('/index.html');
  if (!index) throw new Error(`No existe ${join(directory, 'index.html')}. Ejecuta antes "npm run build".`);

  return function serve(pathname: string, request: IncomingMessage, response: ServerResponse) {
    // Un asset que falta (p. ej. de un despliegue anterior) no debe responder con el HTML.
    const file = files.get(pathname) ?? (pathname.startsWith('/assets/') ? null : index);
    if (!file) {
      sendProblem(response, 404, 'ROUTE_NOT_FOUND', 'El archivo no existe.');
      return;
    }
    response.writeHead(200, {
      'Content-Type': file.contentType,
      'Content-Length': file.size,
      'Cache-Control': file.cacheControl,
    });
    if (request.method === 'HEAD') response.end();
    else pipeline(createReadStream(file.path), response, () => {});
  };
}
