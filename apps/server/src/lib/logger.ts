import { pino, type Logger } from 'pino';
import type { LogLevel } from '../config/env.js';

export function createLogger(level: LogLevel): Logger {
  return pino({
    level,
    base: {
      service: 'peoplecore-api',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
      censor: '[REDACTED]',
    },
  });
}
