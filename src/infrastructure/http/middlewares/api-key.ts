import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { HttpError } from '../http-errors.js';

export const API_KEY_HEADER = 'X-API-Key';

// `timingSafeEqual` exige la misma longitud: comparar resúmenes la iguala sin revelar la de las claves.
const digest = (value: string) => createHash('sha256').update(value).digest();

export function requireApiKey(keys: readonly string[]): RequestHandler {
  const expected = keys.map(digest);

  return (req, res, next) => {
    const received = digest(req.get(API_KEY_HEADER) ?? '');
    // Se recorren todas las claves para que el tiempo de respuesta no indique cuál ha coincidido.
    const matches = expected.map((key) => timingSafeEqual(key, received));
    if (!matches.includes(true)) {
      res.setHeader('WWW-Authenticate', 'ApiKey');
      throw new HttpError('UNAUTHORIZED');
    }
    next();
  };
}
