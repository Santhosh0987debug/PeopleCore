import { API_ERROR_CODES } from '@peoplecore/shared';
import type { RequestHandler } from 'express';
import { ApiError } from '../http/api-error.js';

export const notFoundHandler: RequestHandler = (request, _response, next) => {
  next(
    new ApiError(
      404,
      API_ERROR_CODES.NOT_FOUND,
      `No route matches ${request.method} ${request.originalUrl}.`,
    ),
  );
};
