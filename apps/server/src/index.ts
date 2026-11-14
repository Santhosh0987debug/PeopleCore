import { pino } from 'pino';
import { createApp } from './app.js';
import { parseEnvironment } from './config/env.js';
import { loadEnvironment } from './config/load-env.js';
import { createDatabase } from './db/database.js';
import { createLogger } from './lib/logger.js';

export function startServer(): void {
  loadEnvironment();

  const config = parseEnvironment();
  const logger = createLogger(config.logLevel);
  const database = createDatabase({
    connectionString: config.databaseUrl,
    poolMax: config.databasePoolMax,
  });

  const app = createApp({
    logger,
    corsOrigins: config.corsOrigins,
    checkDatabase: database.checkHealth,
    readinessTimeoutMs: config.readinessTimeoutMs,
    serviceVersion: config.serviceVersion,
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
  startServer();
} catch (error) {
  const fallbackLogger = pino({ level: 'error' });
  fallbackLogger.fatal({ err: error }, 'Failed to start PeopleCore API');
  process.exit(1);
}
