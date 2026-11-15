import cors from 'cors';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { createErrorHandler } from './middleware/error-handler.js';
import { notFoundHandler } from './middleware/not-found.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import type { AuthRouterOptions } from './routes/auth.js';
import { createApiRouter } from './routes/index.js';

export interface CreateAppOptions {
  logger: Logger;
  corsOrigins: string[];
  checkDatabase: () => Promise<void>;
  readinessTimeoutMs: number;
  serviceVersion: string;
  auth: AuthRouterOptions;
  organizations: Router;
  trustProxy?: boolean;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();
  const allowsWildcardOrigin = options.corsOrigins.includes('*');

  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy ?? false);

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: allowsWildcardOrigin ? '*' : options.corsOrigins,
      credentials: !allowsWildcardOrigin,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
      maxAge: 86_400,
    }),
  );

  app.use(
    pinoHttp({
      logger: options.logger,
      genReqId: (request) => request.requestId,
      autoLogging: {
        ignore: (request) => request.url === '/api/health' || request.url === '/api/ready',
      },
      customLogLevel: (_request, response, error) => {
        if (error || response.statusCode >= 500) {
          return 'error';
        }
        if (response.statusCode >= 400) {
          return 'warn';
        }
        return 'info';
      },
      customSuccessMessage: (request, response) =>
        `${request.method ?? 'HTTP'} ${request.url ?? ''} completed with ${response.statusCode}`,
      serializers: {
        req(request: IncomingMessage) {
          return {
            id: request.id,
            method: request.method,
            url: request.url,
          };
        },
        res(response: ServerResponse) {
          return {
            statusCode: response.statusCode,
          };
        },
      },
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use('/api', createApiRouter(options));
  app.use(notFoundHandler);
  app.use(createErrorHandler(options.logger));

  return app;
}
