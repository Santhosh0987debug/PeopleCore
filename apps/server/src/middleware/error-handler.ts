import type { ErrorRequestHandler } from 'express';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import {
  API_ERROR_CODES,
  toValidationIssues,
  type ApiErrorBody,
  type ApiFieldIssue,
} from '@peoplecore/shared';
import { ApiError } from '../http/api-error.js';
import { sendFailure } from '../http/respond.js';

function buildErrorBody(code: string, message: string, details?: unknown): ApiErrorBody {
  if (details === undefined) {
    return { code, message };
  }

  return { code, message, details };
}

function isJsonParseError(error: unknown): boolean {
  if (!(error instanceof SyntaxError)) {
    return false;
  }

  const candidate = error as SyntaxError & { status?: unknown; type?: unknown };
  return candidate.status === 400 || candidate.type === 'entity.parse.failed';
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    if (error instanceof ApiError) {
      sendFailure(
        request,
        response,
        buildErrorBody(error.code, error.message, error.details),
        error.statusCode,
      );
      return;
    }

    if (error instanceof ZodError) {
      const issues: ApiFieldIssue[] = toValidationIssues(error);
      sendFailure(
        request,
        response,
        buildErrorBody(API_ERROR_CODES.VALIDATION_ERROR, 'The request is invalid.', { issues }),
        422,
      );
      return;
    }

    if (isJsonParseError(error)) {
      sendFailure(
        request,
        response,
        buildErrorBody(API_ERROR_CODES.BAD_REQUEST, 'The request body is not valid JSON.'),
        400,
      );
      return;
    }

    logger.error(
      {
        err: error,
        requestId: request.requestId,
        method: request.method,
        url: request.originalUrl,
      },
      'Unhandled request error',
    );

    sendFailure(
      request,
      response,
      buildErrorBody(
        API_ERROR_CODES.INTERNAL_ERROR,
        'An unexpected error occurred. Please try again later.',
      ),
      500,
    );
  };
}
