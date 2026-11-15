import { pino } from 'pino';
import { createApp } from './app.js';
import { createAuthModule } from './auth/index.js';
import { parseEnvironment } from './config/env.js';
import { loadEnvironment } from './config/load-env.js';
import { createDatabase } from './db/database.js';
import { createLogger } from './lib/logger.js';
import { seedRbac } from './rbac/seed.js';
import { createOrganizationRouter } from './routes/organizations.js';

export async function startServer(): Promise<void> {
  loadEnvironment();

  const config = parseEnvironment();
  const logger = createLogger(config.logLevel);
  const database = createDatabase({
    connectionString: config.databaseUrl,
    poolMax: config.databasePoolMax,
  });

  const seed = await seedRbac(database.client);
  logger.info(seed, 'Permission catalog and default organization roles ensured');

  const auth = createAuthModule({
    client: database.client,
    sessionTtlMs: config.sessionTtlMs,
    sessionRotationMs: config.sessionRotationMs,
  });

  const secureCookies = config.nodeEnv === 'production';
  const organizations = createOrganizationRouter({
    client: database.client,
    sessionService: auth.sessionService,
    secureCookies,
  });

  const app = createApp({
    logger,
    corsOrigins: config.corsOrigins,
    checkDatabase: database.checkHealth,
    readinessTimeoutMs: config.readinessTimeoutMs,
    serviceVersion: config.serviceVersion,
    trustProxy: config.trustProxy,
    auth: {
      authService: auth.authService,
      sessionService: auth.sessionService,
      secureCookies,
      loginRateLimit: {
        windowMs: config.loginRateLimitWindowMs,
        max: config.loginRateLimitMax,
      },
    },
    organizations,
  });

  const server = app.listen(config.port, config.host, () => {
    logger.info(
      {
        environment: config.nodeEnv,
        host: config.host,
        port: config.port,
        version: config.serviceVersion,
      },
      'PeopleCore API listening',
    );
  });

  server.on('error', (error) => {
    logger.fatal({ err: error }, 'HTTP server error');
    process.exit(1);
  });

  let shuttingDown = false;

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    logger.info({ signal }, 'Graceful shutdown started');

    const forceExitTimer = setTimeout(() => {
      logger.error(
        { timeoutMs: config.shutdownTimeoutMs },
        'Graceful shutdown timed out; forcing exit',
      );
      process.exit(1);
    }, config.shutdownTimeoutMs);
    forceExitTimer.unref();

    server.close((closeError) => {
      void (async () => {
        if (closeError) {
          logger.error({ err: closeError }, 'HTTP server closed with an error');
          process.exitCode = 1;
        }

        try {
          await database.disconnect();
          logger.info('Database connection closed');
        } catch (error) {
          logger.error({ err: error }, 'Failed to close the database connection');
          process.exitCode = 1;
        } finally {
          clearTimeout(forceExitTimer);
        }
      })();
    });

    server.closeIdleConnections();
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

try {
  await startServer();
} catch (error) {
  const fallbackLogger = pino({ level: 'error' });
  fallbackLogger.fatal({ err: error }, 'Failed to start PeopleCore API');
  process.exit(1);
}
