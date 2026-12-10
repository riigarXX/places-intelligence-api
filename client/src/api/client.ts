import { parseCoordinates } from "../domain/business";
import { parseCompany, type Company } from "../domain/company";
import { isFiniteNumber, isRecord, textOrNull } from "../domain/guards";
import type { Zone } from "../domain/zone";
import type {
  Category,
  Health,
  NationalResponse,
  SearchedPoint,
} from "./types";

export interface FieldError {
  field: string;
  message: string;
}

export type ApiErrorKind =
  "problem" | "rate-limit" | "unreachable" | "invalid-response";

export class ApiError extends Error {
  override name = "ApiError";
  readonly kind: ApiErrorKind;
  readonly code: string | null;
  readonly requestId: string | null;
  readonly fieldErrors: FieldError[];
  readonly retryAfterSeconds: number | null;

  constructor(
    kind: ApiErrorKind,
    message: string,
    details: {
      code?: string | null;
      requestId?: string | null;
      fieldErrors?: FieldError[];
      retryAfterSeconds?: number | null;
    } = {},
  ) {
    super(message);
    this.kind = kind;
    this.code = details.code ?? null;
    this.requestId = details.requestId ?? null;
    this.fieldErrors = details.fieldErrors ?? [];
    this.retryAfterSeconds = details.retryAfterSeconds ?? null;
  }
}

const UNREACHABLE_MESSAGE =
  "No se puede conectar con la API. Comprueba que está arrancada (por defecto en http://localhost:3000).";
const INVALID_MESSAGE =
  "La API ha devuelto una respuesta inesperada. Comprueba que está actualizada.";
const DEFAULT_RETRY_SECONDS = 60;

function parseRetryAfter(header: string | null): number {
  const seconds = Number(header);
  return header && Number.isFinite(seconds) && seconds > 0
    ? Math.ceil(seconds)
    : DEFAULT_RETRY_SECONDS;
}

function toApiError(response: Response, body: unknown): ApiError {
  const problem = isRecord(body) ? body : {};
  const code = textOrNull(problem.code);
  const details = {
    code,
    requestId: textOrNull(problem.requestId),
    fieldErrors: Array.isArray(problem.errors)
      ? problem.errors.flatMap((item): FieldError[] =>
          isRecord(item) &&
          typeof item.field === "string" &&
          typeof item.message === "string"
            ? [{ field: item.field, message: item.message }]
            : [],
        )
      : [],
  };
  const detail = textOrNull(problem.detail);

  if (response.status === 429) {
    return new ApiError(
      "rate-limit",
      detail ?? "Has superado el límite de peticiones.",
      {
        ...details,
        retryAfterSeconds: parseRetryAfter(response.headers.get("Retry-After")),
      },
    );
  }
  // Sin `code` la respuesta no viene de la API, sino del proxy que no ha podido alcanzarla.
  if (!code && response.status >= 500)
    return new ApiError("unreachable", UNREACHABLE_MESSAGE);
  return new ApiError(
    "problem",
    detail ?? `La petición ha fallado (HTTP ${response.status}).`,
    details,
  );
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url, {
      signal,
      headers: { Accept: "application/json" },
    });
    body = await response.json().catch((error: unknown) => {
      if (signal?.aborted) throw error;
      return null;
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError("unreachable", UNREACHABLE_MESSAGE);
  }
  if (!response.ok) throw toApiError(response, body);
  return body;
}

/** Máximo que admite la API en el listado nacional. */
export const NATIONAL_LIMIT = 300;

/** La API rechaza parámetros desconocidos y no admite mezclar `bbox` con un punto. */
export function buildNationalUrl(zone: Zone, category: string): string {
  const params = new URLSearchParams({ limit: String(NATIONAL_LIMIT) });
  if (category) params.set("category", category);
  if (zone.kind === "viewport") {
    const { minLng, minLat, maxLng, maxLat } = zone.bbox;
    params.set("bbox", [minLng, minLat, maxLng, maxLat].join(","));
  } else if (zone.kind === "point") {
    if ("address" in zone.location) {
      params.set("address", zone.location.address.trim());
    } else {
      params.set("lat", zone.location.lat.toFixed(6));
      params.set("lng", zone.location.lng.toFixed(6));
    }
    params.set("radius", String(Math.round(zone.radius)));
  }
  return `/api/v1/national?${params}`;
}

function parseSearchedPoint(value: unknown): SearchedPoint | null {
  if (!isRecord(value)) return null;
  const center = parseCoordinates(value.center);
  return center && isFiniteNumber(value.radius)
    ? { center, radius: value.radius, address: textOrNull(value.address) }
    : null;
}

export function parseNationalResponse(body: unknown): NationalResponse {
  if (!isRecord(body) || !isRecord(body.meta) || !Array.isArray(body.data)) {
    throw new ApiError("invalid-response", INVALID_MESSAGE);
  }
  const { meta } = body;
  const data = body.data
    .map(parseCompany)
    .filter((company): company is Company => company !== null);
  if (body.data.length > 0 && data.length === 0) {
    throw new ApiError("invalid-response", INVALID_MESSAGE);
  }

  return {
    meta: {
      total: isFiniteNumber(meta.total) ? meta.total : data.length,
      returned: isFiniteNumber(meta.returned) ? meta.returned : data.length,
      attribution: textOrNull(meta.attribution) ?? "",
      location: parseSearchedPoint(meta.location),
    },
    data,
  };
}

export async function fetchNational(
  zone: Zone,
  category: string,
  signal?: AbortSignal,
): Promise<NationalResponse> {
  return parseNationalResponse(
    await getJson(buildNationalUrl(zone, category), signal),
  );
}

export async function fetchCategories(
  signal?: AbortSignal,
): Promise<Category[]> {
  const body = await getJson("/api/v1/categories", signal);
  if (!isRecord(body) || !Array.isArray(body.data))
    throw new ApiError("invalid-response", INVALID_MESSAGE);
  return body.data.flatMap((item): Category[] =>
    isRecord(item) &&
    typeof item.id === "string" &&
    typeof item.name === "string"
      ? [{ id: item.id, name: item.name }]
      : [],
  );
}

export async function fetchHealth(signal?: AbortSignal): Promise<Health> {
  const body = await getJson("/health", signal);
  if (!isRecord(body) || body.status !== "ok")
    throw new ApiError("invalid-response", INVALID_MESSAGE);
  return {
    status: body.status,
    provider: textOrNull(body.provider) ?? "desconocido",
  };
}
