import type { ApiErrorBody, ResponseMeta } from '@peoplecore/shared';
import { createFailureEnvelope, createSuccessEnvelope } from '@peoplecore/shared';
import type { Request, Response } from 'express';

function createResponseMeta(request: Request): ResponseMeta {
  return {
    requestId: request.requestId,
    timestamp: new Date().toISOString(),
  };
}

export function sendSuccess<T>(
  request: Request,
  response: Response,
  data: T,
  statusCode = 200,
): void {
  response.status(statusCode).json(createSuccessEnvelope(data, createResponseMeta(request)));
}

export function sendFailure(
  request: Request,
  response: Response,
  error: ApiErrorBody,
  statusCode: number,
): void {
  response.status(statusCode).json(createFailureEnvelope(error, createResponseMeta(request)));
}
