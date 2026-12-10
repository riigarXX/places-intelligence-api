import type { ServerResponse } from 'node:http';

export type Log = (message: string) => void;

/** Mismo formato que los errores de la API: la web muestra `detail` cuando hay `code`. */
export function sendProblem(
  response: ServerResponse,
  status: number,
  code: string,
  detail: string,
  headers: Record<string, string> = {},
) {
  send(response, status, 'application/problem+json', JSON.stringify({ status, code, detail }), headers);
}

export function send(
  response: ServerResponse,
  status: number,
  contentType: string,
  body: string | Buffer,
  headers: Record<string, string> = {},
) {
  response.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(body);
}
