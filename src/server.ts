import { createContainer } from './container.js';
import { ConfigurationError, loadEnv, type Env } from './infrastructure/config/env.js';
import { createApp } from './infrastructure/http/app.js';
import { createLogger } from './infrastructure/logging/logger.js';
import { hasOvertureData } from './infrastructure/providers/overture/overture-dataset.js';

function readConfiguration(): Env {
  try {
    process.loadEnvFile();
  } catch (error) {
    // El archivo .env es opcional.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  try {
    return loadEnv(process.env, hasOvertureData);
  } catch (error) {
    exitOnConfigurationError(error);
  }
}

function exitOnConfigurationError(error: unknown): never {
  if (!(error instanceof ConfigurationError)) throw error;
  console.error(error.message);
  process.exit(1);
}

const env = readConfiguration();
const logger = createLogger(env.LOG_LEVEL);
const { useCases, providerName } = await createContainer(env, logger).catch(exitOnConfigurationError);

const app = createApp({
  useCases,
  providerName,
  logger,
  corsOrigin: env.CORS_ORIGIN,
  rateLimit: { windowMs: env.RATE_LIMIT_WINDOW_MS, max: env.RATE_LIMIT_MAX },
  trustProxyHops: env.TRUST_PROXY_HOPS,
  apiKeys: env.API_KEYS,
});

if (env.API_KEYS.length === 0) {
  logger.warn('API_KEYS no está definida: cualquiera puede usar la API sin autenticarse');
}

const server = app.listen(env.PORT, (error?: Error) => {
  if (error) {
    logger.fatal({ err: error }, 'No se pudo iniciar el servidor');
    process.exit(1);
  }
  logger.info({ port: env.PORT, provider: providerName }, `API disponible en http://localhost:${env.PORT}/docs`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info({ signal }, 'Cerrando el servidor');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
