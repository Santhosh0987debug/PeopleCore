import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().trim().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1)
    .refine((value) => /^postgres(?:ql)?:\/\//i.test(value), {
      error: 'DATABASE_URL must be a PostgreSQL connection string.',
    }),
  CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  READINESS_TIMEOUT_MS: z.coerce.number().int().min(100).max(30_000).default(2500),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  SERVICE_VERSION: z.string().trim().min(1).default('0.1.0'),
  SESSION_TTL_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 90)
    .default(24 * 7),
  SESSION_ROTATION_HOURS: z.coerce
    .number()
    .min(0)
    .max(24 * 30)
    .default(12),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(10),
  LOGIN_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
});

type ParsedEnvironment = z.infer<typeof environmentSchema>;

export type LogLevel = ParsedEnvironment['LOG_LEVEL'];

export interface ServerConfig {
  nodeEnv: ParsedEnvironment['NODE_ENV'];
  host: string;
  port: number;
  databaseUrl: string;
  corsOrigins: string[];
  logLevel: LogLevel;
  readinessTimeoutMs: number;
  shutdownTimeoutMs: number;
  databasePoolMax: number;
  serviceVersion: string;
  sessionTtlMs: number;
  sessionRotationMs: number;
  loginRateLimitMax: number;
  loginRateLimitWindowMs: number;
  trustProxy: boolean;
}

export class EnvironmentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EnvironmentValidationError';
  }
}

export function parseEnvironment(source: NodeJS.ProcessEnv = process.env): ServerConfig {
  const result = environmentSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
      .join('; ');

    throw new EnvironmentValidationError(`Invalid environment configuration: ${issues}`);
  }

  const { CORS_ORIGIN, ...environment } = result.data;
  const corsOrigins = CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (corsOrigins.length === 0) {
    throw new EnvironmentValidationError(
      'Invalid environment configuration: CORS_ORIGIN must contain at least one origin.',
    );
  }

  return {
    nodeEnv: environment.NODE_ENV,
    host: environment.HOST,
    port: environment.PORT,
    databaseUrl: environment.DATABASE_URL,
    corsOrigins,
    logLevel: environment.LOG_LEVEL,
    readinessTimeoutMs: environment.READINESS_TIMEOUT_MS,
    shutdownTimeoutMs: environment.SHUTDOWN_TIMEOUT_MS,
    databasePoolMax: environment.DATABASE_POOL_MAX,
    serviceVersion: environment.SERVICE_VERSION,
    sessionTtlMs: environment.SESSION_TTL_HOURS * 60 * 60 * 1000,
    sessionRotationMs: environment.SESSION_ROTATION_HOURS * 60 * 60 * 1000,
    loginRateLimitMax: environment.LOGIN_RATE_LIMIT_MAX,
    loginRateLimitWindowMs: environment.LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
    trustProxy: environment.TRUST_PROXY === 'true',
  };
}
