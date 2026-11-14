import { z } from 'zod';
import { isoDateTimeSchema } from './common.js';

export const API_SERVICE_NAME = 'peoplecore-api' as const;

export const healthDataSchema = z.object({
  status: z.literal('ok'),
  service: z.literal(API_SERVICE_NAME),
  version: z.string().min(1),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: isoDateTimeSchema,
});

export type HealthData = z.infer<typeof healthDataSchema>;

export const dependencyStatusSchema = z.enum(['up', 'down']);

export const dependencyCheckSchema = z.object({
  status: dependencyStatusSchema,
  latencyMs: z.number().nonnegative(),
});

export type DependencyCheck = z.infer<typeof dependencyCheckSchema>;

export const readinessChecksSchema = z.object({
  database: dependencyCheckSchema,
});

export type ReadinessChecks = z.infer<typeof readinessChecksSchema>;

export const readinessDataSchema = z.object({
  status: z.literal('ready'),
  checks: readinessChecksSchema,
  timestamp: isoDateTimeSchema,
});

export type ReadinessData = z.infer<typeof readinessDataSchema>;

export const readinessUnavailableDetailsSchema = z.object({
  status: z.literal('not_ready'),
  checks: readinessChecksSchema,
});

export type ReadinessUnavailableDetails = z.infer<typeof readinessUnavailableDetailsSchema>;
