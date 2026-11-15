import { Router } from 'express';
import { createAuthRouter, type AuthRouterOptions } from './auth.js';
import { createHealthRouter, type HealthRouterOptions } from './health.js';

export interface ApiRouterOptions extends HealthRouterOptions {
  auth: AuthRouterOptions;
  organizations: Router;
}

export function createApiRouter(options: ApiRouterOptions): Router {
  const router = Router();

  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.use(createHealthRouter(options));
  router.use('/auth', createAuthRouter(options.auth));
  router.use('/organizations', options.organizations);

  return router;
}
