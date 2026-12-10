import { apiReference } from '@scalar/express-api-reference';
import cors from 'cors';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { ProviderName } from '../../application/ports/business-provider.js';
import type { Logger } from '../logging/logger.js';
import { HttpError } from './http-errors.js';
import { requireApiKey } from './middlewares/api-key.js';
import { errorHandler, routeNotFound } from './middlewares/error-handler.js';
import { requestLogger } from './middlewares/request-logger.js';
import { buildOpenApiDocument } from './openapi/document.js';
import { apiRoutes, type UseCases } from './routes.js';

export interface AppDependencies {
  useCases: UseCases;
  providerName: ProviderName;
  logger: Logger;
  corsOrigin: string;
  rateLimit: { windowMs: number; max: number };
  trustProxyHops: number;
  /** Vacío: la API no exige clave. */
  apiKeys: readonly string[];
}

/** Scalar carga su script desde jsDelivr y lo arranca con un script en línea; solo se relaja en /docs. */
const docsSecurityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      'script-src': ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
      'style-src': ["'self'", "'unsafe-inline'", 'https:'],
      'font-src': ["'self'", 'https:', 'data:'],
      'img-src': ["'self'", 'data:', 'https:'],
      'connect-src': ["'self'", 'https://cdn.jsdelivr.net'],
      'worker-src': ["'self'", 'blob:'],
    },
  },
});

export function createApp(dependencies: AppDependencies): Express {
  const { useCases, providerName, logger, corsOrigin, trustProxyHops, apiKeys } = dependencies;
  const requiresApiKey = apiKeys.length > 0;
  const openApiDocument = buildOpenApiDocument({ requiresApiKey });
  const app = express();

  app.set('trust proxy', trustProxyHops);
  app.use(requestLogger(logger));
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigin === '*' ? '*' : corsOrigin.split(',').map((origin) => origin.trim()),
      methods: ['GET', 'HEAD'],
      exposedHeaders: ['X-Request-Id', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
    }),
  );

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', provider: providerName, uptimeSeconds: Math.floor(process.uptime()) });
  });
  app.get('/openapi.json', (_req, res) => {
    res.json(openApiDocument);
  });
  app.use(
    '/docs',
    docsSecurityHeaders,
    apiReference({ url: '/openapi.json', pageTitle: 'Places Intelligence API', withDefaultFonts: false, telemetry: false }),
  );

  app.use(
    '/api',
    rateLimit({
      windowMs: dependencies.rateLimit.windowMs,
      limit: dependencies.rateLimit.max,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) => {
        next(new HttpError('RATE_LIMIT_EXCEEDED'));
      },
    }),
  );
  // Después del límite de peticiones, para que los intentos fallidos también cuenten.
  if (requiresApiKey) app.use('/api', requireApiKey(apiKeys));
  app.use('/api/v1', apiRoutes(useCases));

  app.use(routeNotFound);
  app.use(errorHandler(logger));

  return app;
}
