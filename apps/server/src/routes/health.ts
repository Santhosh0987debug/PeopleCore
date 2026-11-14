import { performance } from 'node:perf_hooks';
import {
  API_ERROR_CODES,
  API_SERVICE_NAME,
  type HealthData,
  type ReadinessData,
  type ReadinessUnavailableDetails,
} from '@peoplecore/shared';
import { Router } from 'express';
import type { Logger } from 'pino';
import { sendFailure, sendSuccess } from '../http/respond.js';
import { withTimeout } from '../lib/timeout.js';

export interface HealthRouterOptions {
  checkDatabase: () => Promise<void>;
  readinessTimeoutMs: number;
  serviceVersion: string;
  logger: Logger;
}

export function createHealthRouter(options: HealthRouterOptions): Router {
  const router = Router();

  router.get('/health', (request, response) => {
    const data: HealthData = {
      status: 'ok',
      service: API_SERVICE_NAME,
      version: options.serviceVersion,
      uptimeSeconds: Number(process.uptime().toFixed(3)),
      timestamp: new Date().toISOString(),
    };

    sendSuccess(request, response, data);
  });

  router.get('/ready', async (request, response) => {
    const startedAt = performance.now();

    try {
      await withTimeout(
        options.checkDatabase(),
        options.readinessTimeoutMs,
        'Database readiness check timed out.',
      );

      const latencyMs = Number((performance.now() - startedAt).toFixed(1));
      const data: ReadinessData = {
        status: 'ready',
        checks: {
          database: {
            status: 'up',
            latencyMs,
          },
        },
        timestamp: new Date().toISOString(),
      };

      sendSuccess(request, response, data);
    } catch (error) {
      const latencyMs = Number((performance.now() - startedAt).toFixed(1));

      options.logger.warn(
        {
          err: error,
          requestId: request.requestId,
          latencyMs,
        },
        'Readiness check failed',
      );

      const details: ReadinessUnavailableDetails = {
        status: 'not_ready',
        checks: {
          database: {
            status: 'down',
            latencyMs,
          },
        },
      };

      sendFailure(
        request,
        response,
        {
          code: API_ERROR_CODES.SERVICE_NOT_READY,
          message: 'The API is not ready to serve traffic.',
          details,
        },
        503,
      );
    }
  });

  return router;
}
