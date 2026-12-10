import { z } from 'zod';
import type { Cache } from '../../../application/ports/cache.js';
import type { GeocodedLocation, Geocoder } from '../../../application/ports/geocoder.js';
import { GeocodingProviderUnavailableError } from '../../../domain/errors.js';
import { fetchJson } from '../shared/fetch-json.js';
import { Throttle } from './throttle.js';

export interface NominatimOptions {
  url: string;
  userAgent: string;
  timeoutMs: number;
  cacheTtlMs: number;
  /** La política de uso de Nominatim exige como máximo una petición por segundo. */
  minIntervalMs: number;
}

const MAX_QUEUED_REQUESTS = 10;

const responseSchema = z.array(
  z.object({ lat: z.coerce.number(), lon: z.coerce.number(), display_name: z.string() }),
);

export class NominatimGeocoder implements Geocoder {
  private readonly throttle: Throttle;

  constructor(
    private readonly options: NominatimOptions,
    private readonly cache: Cache,
  ) {
    this.throttle = new Throttle(options.minIntervalMs, MAX_QUEUED_REQUESTS);
  }

  async geocode(address: string): Promise<GeocodedLocation | null> {
    const cacheKey = `nominatim:${address.trim().toLowerCase().replace(/\s+/g, ' ')}`;
    const cached = this.cache.get<GeocodedLocation | null>(cacheKey);
    if (cached !== undefined) return cached;

    if (this.throttle.isFull) {
      throw new GeocodingProviderUnavailableError({ cause: new Error('Cola de Nominatim llena') });
    }

    return this.throttle.run(async (markStart) => {
      // Otra petición en cola puede haber resuelto la misma dirección mientras esperábamos.
      const resolvedMeanwhile = this.cache.get<GeocodedLocation | null>(cacheKey);
      if (resolvedMeanwhile !== undefined) return resolvedMeanwhile;

      await markStart();
      const location = await this.request(address);
      this.cache.set(cacheKey, location, this.options.cacheTtlMs);
      return location;
    });
  }

  private async request(address: string): Promise<GeocodedLocation | null> {
    const url = new URL('search', `${this.options.url.replace(/\/+$/, '')}/`);
    url.search = new URLSearchParams({
      q: address,
      format: 'jsonv2',
      limit: '1',
      'accept-language': 'es',
    }).toString();

    const payload = await fetchJson(url.href, {
      service: 'Nominatim',
      timeoutMs: this.options.timeoutMs,
      userAgent: this.options.userAgent,
      unavailable: (options) => new GeocodingProviderUnavailableError(options),
    });

    const parsed = responseSchema.safeParse(payload);
    if (!parsed.success) throw new GeocodingProviderUnavailableError({ cause: parsed.error });

    const [first] = parsed.data;
    return first
      ? { coordinates: { lat: first.lat, lng: first.lon }, displayName: first.display_name }
      : null;
  }
}
