import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import { NAVIGATION_DEBOUNCE_MS, useCompanies } from '../src/composables/useCompanies';
import { SPAIN, zoneForViewport } from '../src/domain/zone';

const madrid = { zone: zoneForViewport(-4, 40, -3, 41)!, category: '' };
const sevilla = { zone: zoneForViewport(-6.1, 37.3, -5.9, 37.5)!, category: '' };
const spain = { zone: SPAIN, category: '' };

const company = { rank: 1, name: 'Panadería Sol', coordinates: { lat: 40.4, lng: -3.7 } };
const ok = () => new Response(JSON.stringify({ meta: { total: 1, returned: 1 }, data: [company] }));

let calls: { url: string; signal: AbortSignal }[];
let answer: () => Response | Promise<Response>;
let scope: ReturnType<typeof effectScope>;

function setup() {
  scope = effectScope();
  return scope.run(() => useCompanies())!;
}

const wait = (ms = NAVIGATION_DEBOUNCE_MS) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  answer = ok;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, signal: init.signal! });
      return answer();
    }),
  );
});

afterEach(() => {
  scope.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('cuándo se piden empresas', () => {
  it('una acción explícita pide al momento, y cancela la anterior', async () => {
    const companies = setup();
    void companies.load(spain);
    await companies.load(madrid);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.signal.aborted).toBe(true);
    expect(companies.result.value?.request).toEqual(madrid);
    expect(companies.loading.value).toBe(false);
  });

  it('al mover el mapa espera a que se detenga y pide solo la última zona', async () => {
    const companies = setup();
    companies.navigate(madrid);
    await wait(NAVIGATION_DEBOUNCE_MS - 1);
    companies.navigate(sevilla);
    await wait(NAVIGATION_DEBOUNCE_MS - 1);
    expect(calls).toHaveLength(0);
    await wait(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain('bbox=-6.1%2C37.3%2C-5.9%2C37.5');
  });

  it('no pide mientras el mapa sigue en movimiento', async () => {
    const companies = setup();
    companies.navigate(madrid);
    companies.hold();
    await wait(5000);
    expect(calls).toHaveLength(0);
  });

  it('no repite la zona que ya se muestra, por ejemplo al alejar más con toda España a la vista', async () => {
    const companies = setup();
    await companies.load(spain);
    companies.navigate({ zone: zoneForViewport(-30, 20, 20, 60)!, category: '' });
    await wait();
    expect(calls).toHaveLength(1);
  });

  it('vuelve a pedirla si se solicita expresamente', async () => {
    const companies = setup();
    await companies.load(madrid);
    await companies.load(madrid);
    expect(calls).toHaveLength(2);
  });

  it('mantiene los datos anteriores mientras carga y si la carga falla', async () => {
    const companies = setup();
    await companies.load(spain);
    answer = () => new Response(JSON.stringify({ code: 'ADDRESS_NOT_FOUND', detail: 'No' }), { status: 404 });
    const pending = companies.load(madrid);
    expect(companies.loading.value).toBe(true);
    expect(companies.result.value?.request).toEqual(spain);
    await pending;
    expect(companies.error.value?.code).toBe('ADDRESS_NOT_FOUND');
    expect(companies.result.value?.request).toEqual(spain);
  });

  it('moverse cancela la petición en curso de otra zona', async () => {
    const companies = setup();
    answer = () => new Promise<Response>(() => {});
    void companies.load(madrid);
    companies.navigate(sevilla);
    expect(calls[0]!.signal.aborted).toBe(true);
    expect(companies.loading.value).toBe(false);
  });

  it('al elegir una empresa descarta la recarga pendiente', async () => {
    const companies = setup();
    await companies.load(spain);
    companies.navigate(madrid);
    companies.cancelNavigation();
    await wait();
    expect(calls).toHaveLength(1);
    expect(companies.request.value).toEqual(spain);
  });

  it('elegir una empresa no cancela una búsqueda pedida expresamente', async () => {
    const companies = setup();
    const pending = companies.load(madrid);
    companies.cancelNavigation();
    await pending;
    expect(calls[0]!.signal.aborted).toBe(false);
    expect(companies.result.value?.request).toEqual(madrid);
  });

  it('con un 429 espera lo indicado y pide entonces la última zona', async () => {
    const companies = setup();
    answer = () => new Response('{}', { status: 429, headers: { 'Retry-After': '5' } });
    await companies.load(spain);
    expect(companies.retryInSeconds.value).toBe(5);
    answer = ok;
    companies.navigate(madrid);
    await wait();
    expect(calls).toHaveLength(1);
    await wait(5000);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.url).toContain('bbox=');
    expect(companies.error.value).toBeNull();
    expect(companies.result.value?.request).toEqual(madrid);
  });
});
