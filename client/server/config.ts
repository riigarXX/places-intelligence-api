export interface ServerConfig {
  apiUrl: URL;
  apiKey: string;
  port: number;
  rateLimit: { windowMs: number; max: number };
  trustProxyHops: number;
  upstreamTimeoutMs: number;
}

export class ConfigurationError extends Error {
  override name = 'ConfigurationError';
}

type Source = Record<string, string | undefined>;

/** Los mensajes de error nunca incluyen el valor recibido: puede ser la clave. */
export function loadConfig(source: Source): ServerConfig {
  const problems: string[] = [];
  const read = (name: string) => source[name]?.trim() || undefined;

  function integer(name: string, fallback: number, min: number, max = Number.MAX_SAFE_INTEGER): number {
    const raw = read(name);
    if (raw === undefined) return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < min || value > max) {
      problems.push(`${name}: debe ser un número entero entre ${min} y ${max}`);
    }
    return value;
  }

  let apiUrl: URL | null = null;
  const rawUrl = read('API_URL');
  if (!rawUrl) {
    problems.push('API_URL: es obligatoria (la URL de la API, por ejemplo https://mi-api.onrender.com)');
  } else {
    apiUrl = URL.parse(rawUrl);
    if (!apiUrl || !/^https?:$/.test(apiUrl.protocol) || apiUrl.username || apiUrl.password) {
      problems.push('API_URL: debe ser una URL http(s), sin usuario ni contraseña');
    }
  }

  // Un carácter inválido en una cabecera haría que `fetch` incluyera la clave en su error.
  const apiKey = read('API_KEY');
  if (!apiKey) problems.push('API_KEY: es obligatoria (una de las claves de API_KEYS de la API)');
  else if (!/^[\x21-\x7e]+$/.test(apiKey) || apiKey.includes(',')) {
    problems.push('API_KEY: debe ser una sola clave, sin espacios ni comas');
  }

  const config = {
    port: integer('PORT', 8080, 0, 65535),
    rateLimit: {
      windowMs: integer('RATE_LIMIT_WINDOW_MS', 60_000, 1000),
      max: integer('RATE_LIMIT_MAX', 60, 1),
    },
    trustProxyHops: integer('TRUST_PROXY_HOPS', 0, 0, 10),
    upstreamTimeoutMs: integer('UPSTREAM_TIMEOUT_MS', 90_000, 100),
  };

  if (problems.length > 0 || !apiUrl || !apiKey) {
    throw new ConfigurationError(`Configuración no válida:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }
  return { ...config, apiUrl, apiKey };
}
