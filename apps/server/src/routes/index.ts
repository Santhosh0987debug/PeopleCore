import { Router } from 'express';
import { createHealthRouter, type HealthRouterOptions } from './health.js';

export function createApiRouter(options: HealthRouterOptions): Router {
  const router = Router();

  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.use(createHealthRouter(options));

  return router;
}
