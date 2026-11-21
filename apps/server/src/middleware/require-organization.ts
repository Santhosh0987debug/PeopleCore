import { API_ERROR_CODES, type PermissionKey } from '@peoplecore/shared';
import type { RequestHandler } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import {
  assertPermission,
  loadOrganizationAccess,
  type OrganizationAccess,
} from '../rbac/authorization.js';

declare module 'express-serve-static-core' {
  interface Request {
    organization?: OrganizationAccess;
  }
}

export interface RequireOrganizationOptions {
  client: PrismaClient;
}

export function createRequireOrganization({ client }: RequireOrganizationOptions): RequestHandler {
  return async (request, _response, next) => {
    if (!request.auth) {
      throw new ApiError(
        401,
        API_ERROR_CODES.UNAUTHENTICATED,
        'Authentication is required to access this resource.',
      );
    }

    const organizationId = request.auth.data.activeOrganizationId;

    if (!organizationId) {
      throw new ApiError(
        403,
        API_ERROR_CODES.FORBIDDEN,
        'Select an organization before continuing.',
      );
    }

    const access = await loadOrganizationAccess(client, request.auth.data.user.id, organizationId);

    if (!access) {
      throw new ApiError(
        403,
        API_ERROR_CODES.FORBIDDEN,
        'You do not have access to the active organization.',
      );
    }

    request.organization = access;
    next();
  };
}

/**
 * Enforce a permission after the organization context has been resolved. The
 * API must never rely on the frontend hiding an action.
 */
export function requirePermission(permission: PermissionKey): RequestHandler {
  return (request, _response, next) => {
    if (!request.organization) {
      throw new ApiError(
        401,
        API_ERROR_CODES.UNAUTHENTICATED,
        'Authentication is required to access this resource.',
      );
    }

    assertPermission(request.organization, permission);
    next();
  };
}

/**
 * Allow a route when the actor holds any one of the listed permissions. The
 * service layer still performs record-level ownership checks for self-service
 * endpoints.
 */
export function requireAnyPermission(...permissions: PermissionKey[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.organization) {
      throw new ApiError(
        401,
        API_ERROR_CODES.UNAUTHENTICATED,
        'Authentication is required to access this resource.',
      );
    }

    if (permissions.some((permission) => request.organization?.permissions.has(permission))) {
      next();
      return;
    }

    throw new ApiError(
      403,
      API_ERROR_CODES.FORBIDDEN,
      'Your role does not include permission to perform this action.',
    );
  };
}
