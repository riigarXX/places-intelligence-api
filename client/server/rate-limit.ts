import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';

/**
 * Cada proxy añade al final de `X-Forwarded-For` la dirección de quien le llama, así que solo son
 * fiables las últimas `trustedHops` entradas: lo que envíe el visitante queda a la izquierda.
 */
export function clientIp(request: IncomingMessage, trustedHops: number): string {
  const socketAddress = request.socket.remoteAddress ?? 'unknown';
  if (trustedHops === 0) return socketAddress;
  const forwarded = forwardedFor(request);
  const candidate = forwarded[forwarded.length - trustedHops];
  return candidate && isIP(candidate) ? candidate : socketAddress;
}

export function forwardedFor(request: IncomingMessage): string[] {
  const header = request.headers['x-forwarded-for'];
  return header ? String(header).split(',').map((entry) => entry.trim()) : [];
}

/** Un visitante con IPv6 dispone de un /64 entero: se cuenta como uno solo. */
export function rateLimitKey(ip: string): string {
  if (isIP(ip) !== 6 || ip.includes('.')) return ip;
  const [head = '', tail] = ip.split('%')[0]!.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? [] : Array<string>(8 - start.length - end.length).fill('0');
  return [...start, ...zeros, ...end]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}

const MAX_TRACKED = 10_000;

/** Ventana fija en memoria. Devuelve los segundos que hay que esperar, o 0 si se admite la petición. */
export function createRateLimiter({ windowMs, max }: { windowMs: number; max: number }, now = Date.now) {
  const windows = new Map<string, { count: number; resetAt: number }>();

  function makeRoom(time: number) {
    for (const [key, window] of windows) if (window.resetAt <= time) windows.delete(key);
    if (windows.size >= MAX_TRACKED) windows.delete(windows.keys().next().value!);
  }

  return (key: string): number => {
    const time = now();
    let window = windows.get(key);
    if (!window || window.resetAt <= time) {
      if (windows.size >= MAX_TRACKED) makeRoom(time);
      window = { count: 0, resetAt: time + windowMs };
      windows.set(key, window);
    }
    window.count += 1;
    return window.count > max ? Math.ceil((window.resetAt - time) / 1000) : 0;
  };
}
