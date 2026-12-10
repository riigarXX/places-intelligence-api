import { onScopeDispose, ref, shallowRef } from 'vue';
import { ApiError, buildNationalUrl, fetchNational } from '../api/client';
import type { NationalMeta } from '../api/types';
import { toNationalCompanies, type NationalCompany } from '../domain/company';
import { SPAIN, type Zone } from '../domain/zone';

export interface CompaniesRequest {
  zone: Zone;
  category: string;
}

export interface CompaniesResult {
  /** Cambia en cada respuesta, para reaccionar solo a resultados nuevos. */
  id: number;
  request: CompaniesRequest;
  meta: NationalMeta;
  companies: NationalCompany[];
}

/** Espera tras el último movimiento del mapa antes de pedir la zona visible. */
export const NAVIGATION_DEBOUNCE_MS = 600;

const keyOf = ({ zone, category }: CompaniesRequest) => buildNationalUrl(zone, category);

export function useCompanies() {
  const loading = ref(false);
  const error = shallowRef<ApiError | null>(null);
  /** Se conserva mientras se carga otra zona, y también si esa carga falla. */
  const result = shallowRef<CompaniesResult | null>(null);
  /** Lo último que se ha querido ver, aunque todavía no haya llegado. */
  const request = shallowRef<CompaniesRequest>({ zone: SPAIN, category: '' });
  const retryInSeconds = ref(0);

  let controller: AbortController | null = null;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let countdown: ReturnType<typeof setInterval> | undefined;
  let nextId = 0;
  /** Petición en curso o ya mostrada: moverse sin cambiar de zona no la repite. */
  let currentKey: string | null = null;
  /** Lo pendiente nace de mover el mapa, no de una acción explícita. */
  let navigating = false;
  /** Petición a lanzar cuando termine la espera impuesta por el límite de la API. */
  let queued: CompaniesRequest | null = null;

  function startCountdown(seconds: number) {
    clearInterval(countdown);
    const until = Date.now() + seconds * 1000;
    retryInSeconds.value = seconds;
    countdown = setInterval(() => {
      retryInSeconds.value = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if (retryInSeconds.value === 0) {
        clearInterval(countdown);
        if (error.value?.kind === 'rate-limit') error.value = null;
        if (queued) void run(queued);
      }
    }, 1000);
  }

  function abort() {
    clearTimeout(debounce);
    if (!loading.value) return;
    controller?.abort();
    loading.value = false;
    currentKey = result.value && keyOf(result.value.request);
  }

  /** Cancela la petición anterior. */
  async function run(next: CompaniesRequest): Promise<void> {
    abort();
    request.value = next;
    if (retryInSeconds.value > 0) {
      queued = next;
      return;
    }
    queued = null;
    const current = new AbortController();
    controller = current;
    currentKey = keyOf(next);
    loading.value = true;
    error.value = null;

    try {
      const response = await fetchNational(next.zone, next.category, current.signal);
      if (current.signal.aborted) return;
      result.value = {
        id: ++nextId,
        request: next,
        meta: response.meta,
        companies: toNationalCompanies(response.data),
      };
    } catch (cause) {
      if (current.signal.aborted) return;
      currentKey = null;
      error.value =
        cause instanceof ApiError ? cause : new ApiError('invalid-response', 'Se ha producido un error inesperado.');
      if (error.value.retryAfterSeconds) {
        queued = next;
        startCountdown(error.value.retryAfterSeconds);
      }
    } finally {
      if (controller === current) loading.value = false;
    }
  }

  /** Petición inmediata, pedida expresamente. Se repite aunque sea la que ya se muestra. */
  function load(next: CompaniesRequest): Promise<void> {
    navigating = false;
    return run(next);
  }

  /** Petición diferida tras mover el mapa. */
  function navigate(next: CompaniesRequest) {
    clearTimeout(debounce);
    navigating = true;
    if (keyOf(next) === currentKey) {
      request.value = next;
      return;
    }
    abort();
    request.value = next;
    debounce = setTimeout(() => void run(next), NAVIGATION_DEBOUNCE_MS);
  }

  /** El mapa ha empezado a moverse: no se pide nada hasta que se detenga. */
  function hold() {
    clearTimeout(debounce);
  }

  /** Descarta lo pendiente de haber movido el mapa y se queda con lo que se muestra. */
  function cancelNavigation() {
    if (!navigating) return;
    navigating = false;
    queued = null;
    abort();
    if (result.value) request.value = result.value.request;
  }

  onScopeDispose(() => {
    clearTimeout(debounce);
    clearInterval(countdown);
    controller?.abort();
  });

  return { loading, error, result, request, retryInSeconds, load, navigate, hold, cancelNavigation };
}
