import type { z } from 'zod';

export interface ValidationIssue {
  path: Array<string | number>;
  message: string;
  code: string;
}

export type ValidationResult<T> =
  | {
      success: true;
      data: T;
    }
  | {
      success: false;
      issues: ValidationIssue[];
    };

export function toValidationIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map((part) => (typeof part === 'number' ? part : String(part))),
    message: issue.message,
    code: issue.code,
  }));
}

/**
 * Framework-agnostic request validation helper. It deliberately returns a result
 * object rather than throwing so transport layers can map failures consistently.
 */
export function validateInput<T>(schema: z.ZodType<T>, input: unknown): ValidationResult<T> {
  const result = schema.safeParse(input);

  if (result.success) {
    return { success: true, data: result.data };
  }

  return {
    success: false,
    issues: toValidationIssues(result.error),
  };
}
