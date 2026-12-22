import {
  membershipRoleUpdateInputSchema,
  organizationUpdateInputSchema,
  roleCreateInputSchema,
  roleUpdateInputSchema,
  uuidSchema,
  type MembershipRemovalData,
  type RoleRemovalData,
} from '@peoplecore/shared';
import { Router, type Request } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { sendSuccess } from '../http/respond.js';
import { createRequireAuth } from '../middleware/require-auth.js';
import {
  createRequireOrganization,
  requirePermission,
} from '../middleware/require-organization.js';
import { createOrganizationService } from '../rbac/organization-service.js';
import type { SessionService } from '../auth/types.js';
import { createAttendanceRouter } from './attendance.js';
import { createLeaveRouter } from './leave.js';
import { createPayrollRouter } from './payroll.js';
import { createStaffingRouter } from './staffing.js';

export interface OrganizationRouterOptions {
  client: PrismaClient;
  sessionService: SessionService;
  secureCookies: boolean;
  now?: (() => Date) | undefined;
}

function requireOrganizationContext(request: Request) {
  if (!request.organization) {
    throw new Error('Organization context was not resolved before the route handler.');
  }

  return request.organization;
}

function readRouteParam(request: Request, name: string): string {
  const value = request.params[name];
  if (typeof value === 'string') {
    return value;
  }
  return value?.[0] ?? '';
}

function readUuidParam(request: Request, name: string): string {
  return uuidSchema.parse(readRouteParam(request, name));
}

export function createOrganizationRouter({
  client,
  sessionService,
  secureCookies,
  now,
}: OrganizationRouterOptions): Router {
  const router = Router();
  const service = createOrganizationService({ client });
  const requireAuth = createRequireAuth({ sessionService, secureCookies });
  const requireOrganization = createRequireOrganization({ client });

  router.use(requireAuth);
  router.use('/current', requireOrganization);
  router.use('/current/leave', createLeaveRouter({ client, now }));
  router.use('/current/payroll', createPayrollRouter({ client, now }));
  router.use('/current', createStaffingRouter({ client }));
  router.use('/current/attendance', createAttendanceRouter({ client, now }));

  router.get('/current', requirePermission('organization.view'), async (request, response) => {
    const access = requireOrganizationContext(request);
    sendSuccess(request, response, await service.getContext(access));
  });

  router.patch('/current', requirePermission('organization.update'), async (request, response) => {
    const access = requireOrganizationContext(request);
    const input = organizationUpdateInputSchema.parse(request.body);
    sendSuccess(request, response, await service.updateOrganization(access, input));
  });

  router.get('/current/members', requirePermission('members.view'), async (request, response) => {
    const access = requireOrganizationContext(request);
    sendSuccess(request, response, await service.listMembers(access));
  });

  router.get(
    '/current/members/:membershipId',
    requirePermission('members.view'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      sendSuccess(
        request,
        response,
        await service.getMember(access, readUuidParam(request, 'membershipId')),
      );
    },
  );

  router.patch(
    '/current/members/:membershipId',
    requirePermission('members.manage'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const input = membershipRoleUpdateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await service.assignMemberRole(access, readUuidParam(request, 'membershipId'), input),
      );
    },
  );

  router.delete(
    '/current/members/:membershipId',
    requirePermission('members.manage'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const membershipId = readUuidParam(request, 'membershipId');
      await service.removeMember(access, membershipId);

      const data: MembershipRemovalData = {
        removed: true,
        membershipId,
      };
      sendSuccess(request, response, data);
    },
  );

  router.get('/current/roles', requirePermission('roles.view'), async (request, response) => {
    const access = requireOrganizationContext(request);
    sendSuccess(request, response, await service.listRoles(access));
  });

  router.post('/current/roles', requirePermission('roles.manage'), async (request, response) => {
    const access = requireOrganizationContext(request);
    const input = roleCreateInputSchema.parse(request.body);
    sendSuccess(request, response, await service.createRole(access, input), 201);
  });

  router.get(
    '/current/roles/:roleId',
    requirePermission('roles.view'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      sendSuccess(
        request,
        response,
        await service.getRole(access, readUuidParam(request, 'roleId')),
      );
    },
  );

  router.patch(
    '/current/roles/:roleId',
    requirePermission('roles.manage'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const input = roleUpdateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await service.updateRole(access, readUuidParam(request, 'roleId'), input),
      );
    },
  );

  router.delete(
    '/current/roles/:roleId',
    requirePermission('roles.manage'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const roleId = readUuidParam(request, 'roleId');
      await service.deleteRole(access, roleId);

      const data: RoleRemovalData = {
        deleted: true,
        roleId,
      };
      sendSuccess(request, response, data);
    },
  );

  return router;
}
