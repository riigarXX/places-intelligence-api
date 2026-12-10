import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import { DomainError } from '../../../domain/errors.js';
import type { Logger } from '../../logging/logger.js';
import { buildProblem, type ProblemDetails } from '../error-catalog.js';
import { HttpError } from '../http-errors.js';

function sendProblem(res: Response, problem: ProblemDetails): void {
  res.status(problem.status).type('application/problem+json').send(JSON.stringify(problem));
}

export const routeNotFound: RequestHandler = () => {
  throw new HttpError('ROUTE_NOT_FOUND');
};

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const requestId = String(req.id);
    const context = { instance: req.originalUrl.split('?')[0] ?? '/', requestId };

    if (error instanceof HttpError) {
      sendProblem(
        res,
        buildProblem(error.code, { ...context, ...(error.fieldErrors ? { errors: error.fieldErrors } : {}) }),
      );
      return;
    }

    if (error instanceof DomainError) {
      const problem = buildProblem(error.code, { ...context, detail: error.message });
      if (problem.status >= 500) logger.warn({ err: error, requestId }, error.code);
      sendProblem(res, problem);
      return;
    }

    // Express marca con `status` 4xx las peticiones mal formadas (p. ej. una URL mal codificada).
    if (error instanceof Error && 'status' in error && error.status === 400) {
      sendProblem(res, buildProblem('VALIDATION_FAILED', context));
      return;
    }

    logger.error({ err: error, requestId }, 'Error no controlado');
    sendProblem(res, buildProblem('INTERNAL_ERROR', context));
  };
}
