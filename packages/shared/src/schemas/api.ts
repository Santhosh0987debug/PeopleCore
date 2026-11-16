import { z } from 'zod';
import { isoDateTimeSchema } from './common.js';

export const responseMetaSchema = z.object({
  requestId: z.string().min(1).max(128),
  timestamp: isoDateTimeSchema,
});

export type ResponseMeta = z.infer<typeof responseMetaSchema>;

export const apiFieldIssueSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string().min(1),
  code: z.string().min(1),
});

export type ApiFieldIssue = z.infer<typeof apiFieldIssueSchema>;

export const apiErrorBodySchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional(),
});

export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

export const apiSuccessEnvelopeSchema = <T extends z.ZodType>(dataSchema: T) =>
  z.object({
    success: z.literal(true),
    data: dataSchema,
    meta: responseMetaSchema,
  });

export const apiFailureEnvelopeSchema = z.object({
  success: z.literal(false),
  error: apiErrorBodySchema,
  meta: responseMetaSchema,
});

export type ApiSuccessEnvelope<T> = {
  success: true;
  data: T;
  meta: ResponseMeta;
};

export type ApiFailureEnvelope = z.infer<typeof apiFailureEnvelopeSchema>;

export type ApiResult<T> = ApiSuccessEnvelope<T> | ApiFailureEnvelope;

export const API_ERROR_CODES = {
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  SERVICE_NOT_READY: 'SERVICE_NOT_READY',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  EMAIL_IN_USE: 'EMAIL_IN_USE',
  ORGANIZATION_SLUG_IN_USE: 'ORGANIZATION_SLUG_IN_USE',
  ROLE_KEY_IN_USE: 'ROLE_KEY_IN_USE',
  LAST_OWNER_PROTECTED: 'LAST_OWNER_PROTECTED',
  SYSTEM_ROLE_PROTECTED: 'SYSTEM_ROLE_PROTECTED',
  ROLE_IN_USE: 'ROLE_IN_USE',
  PERMISSION_ESCALATION: 'PERMISSION_ESCALATION',
  WORK_EMAIL_IN_USE: 'WORK_EMAIL_IN_USE',
  EMPLOYEE_NUMBER_CONFLICT: 'EMPLOYEE_NUMBER_CONFLICT',
  EMPLOYEE_SELF_MANAGER: 'EMPLOYEE_SELF_MANAGER',
  EMPLOYEE_MANAGER_CYCLE: 'EMPLOYEE_MANAGER_CYCLE',
  EMPLOYEE_MANAGER_INACTIVE: 'EMPLOYEE_MANAGER_INACTIVE',
  EMPLOYEE_DEPARTMENT_INACTIVE: 'EMPLOYEE_DEPARTMENT_INACTIVE',
  EMPLOYEE_JOB_TITLE_INACTIVE: 'EMPLOYEE_JOB_TITLE_INACTIVE',
  EMPLOYEE_TERMINATED: 'EMPLOYEE_TERMINATED',
  EMPLOYEE_TERMINATED_READ_ONLY: 'EMPLOYEE_TERMINATED_READ_ONLY',
  EMPLOYEE_NOT_TERMINATED: 'EMPLOYEE_NOT_TERMINATED',
  EMPLOYEE_DATE_RANGE_INVALID: 'EMPLOYEE_DATE_RANGE_INVALID',
  EMPLOYEE_USER_INVALID: 'EMPLOYEE_USER_INVALID',
  DEPARTMENT_CODE_IN_USE: 'DEPARTMENT_CODE_IN_USE',
  DEPARTMENT_IN_USE: 'DEPARTMENT_IN_USE',
  DEPARTMENT_INACTIVE: 'DEPARTMENT_INACTIVE',
  JOB_TITLE_CODE_IN_USE: 'JOB_TITLE_CODE_IN_USE',
  JOB_TITLE_IN_USE: 'JOB_TITLE_IN_USE',
  JOB_TITLE_INACTIVE: 'JOB_TITLE_INACTIVE',
  RATE_LIMITED: 'RATE_LIMITED',
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

export function createSuccessEnvelope<T>(data: T, meta: ResponseMeta): ApiSuccessEnvelope<T> {
  return {
    success: true,
    data,
    meta,
  };
}

export function createFailureEnvelope(error: ApiErrorBody, meta: ResponseMeta): ApiFailureEnvelope {
  return {
    success: false,
    error,
    meta,
  };
}
