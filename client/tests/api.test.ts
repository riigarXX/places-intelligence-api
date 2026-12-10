import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchNational } from '../src/api/client';
import { SPAIN } from '../src/domain/zone';

function respond(payload: unknown, init: ResponseInit = {}) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(text, init)));
}

const failure = () => fetchNational(SPAIN, '').then(
  () => {
    throw new Error('se esperaba un error');
  },
  (error: unknown) => error as ApiError,
);

afterEach(() => vi.unstubAllGlobals());

describe('errores de la API', () => {
  it('expone detail, code, requestId y errores de campo', async () => {
    respond(
      { code: 'VALIDATION_FAILED', detail: 'Mal', requestId: 'abc', errors: [{ field: 'radius', message: 'No' }] },
      { status: 400 },
    );
    expect(await failure()).toMatchObject({
      kind: 'problem',
      message: 'Mal',
      code: 'VALIDATION_FAILED',
      requestId: 'abc',
      fieldErrors: [{ field: 'radius', message: 'No' }],
    });
  });

  it('lee Retry-After en un 429', async () => {
    respond({ code: 'RATE_LIMIT_EXCEEDED', detail: 'Espera' }, { status: 429, headers: { 'Retry-After': '42' } });
    expect(await failure()).toMatchObject({ kind: 'rate-limit', retryAfterSeconds: 42 });
  });

  it('distingue un fallo del proxy de un error de la API', async () => {
    respond('', { status: 502 });
    expect((await failure()).kind).toBe('unreachable');
    respond({ code: 'BUSINESS_PROVIDER_UNAVAILABLE', detail: 'Proveedor caído' }, { status: 502 });
    expect((await failure()).kind).toBe('problem');
  });

  it('trata un fallo de red como API no disponible', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    expect((await failure()).kind).toBe('unreachable');
  });

  it('propaga la cancelación sin convertirla en error de API', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(controller.signal.reason)));
    await expect(fetchNational(SPAIN, '', controller.signal)).rejects.not.toBeInstanceOf(ApiError);
  });
});
