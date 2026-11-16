import {
  departmentCreateInputSchema,
  departmentStatusInputSchema,
  departmentUpdateInputSchema,
  employeeCreateInputSchema,
  employeeListQuerySchema,
  employeeTerminateInputSchema,
  employeeUpdateInputSchema,
  jobTitleCreateInputSchema,
  jobTitleStatusInputSchema,
  jobTitleUpdateInputSchema,
  uuidSchema,
} from '@peoplecore/shared';
import { Router, type Request } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { sendSuccess } from '../http/respond.js';
import { requirePermission } from '../middleware/require-organization.js';
import { createDepartmentService } from '../people/department-service.js';
import { createEmployeeService } from '../people/employee-service.js';
import { createJobTitleService } from '../people/job-title-service.js';

export interface StaffingRouterOptions {
  client: PrismaClient;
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

/**
 * Employee, department, and job-title routes. This router is mounted under the
 * organization router so every request has already passed authentication and
 * active-membership resolution.
 */
export function createStaffingRouter({ client }: StaffingRouterOptions): Router {
  const router = Router();
  const employees = createEmployeeService({ client });
  const departments = createDepartmentService({ client });
  const jobTitles = createJobTitleService({ client });

  router.get('/employees', requirePermission('employees.view'), async (request, response) => {
    const access = requireOrganizationContext(request);
    const query = employeeListQuerySchema.parse(request.query);
    sendSuccess(request, response, await employees.list(access, query));
  });

  router.post('/employees', requirePermission('employees.create'), async (request, response) => {
    const access = requireOrganizationContext(request);
    const input = employeeCreateInputSchema.parse(request.body);
    sendSuccess(request, response, await employees.create(access, input), 201);
  });

  router.get(
    '/employees/:employeeId',
    requirePermission('employees.view'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      sendSuccess(
        request,
        response,
        await employees.get(access, readUuidParam(request, 'employeeId')),
      );
    },
  );

  router.patch(
    '/employees/:employeeId',
    requirePermission('employees.update'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const input = employeeUpdateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await employees.update(access, readUuidParam(request, 'employeeId'), input),
      );
    },
  );

  router.post(
    '/employees/:employeeId/terminate',
    requirePermission('employees.delete'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const input = employeeTerminateInputSchema.parse(request.body ?? {});
      sendSuccess(
        request,
        response,
        await employees.terminate(access, readUuidParam(request, 'employeeId'), input),
      );
    },
  );

  router.post(
    '/employees/:employeeId/restore',
    requirePermission('employees.update'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      sendSuccess(
        request,
        response,
        await employees.restore(access, readUuidParam(request, 'employeeId')),
      );
    },
  );

  router.get('/departments', requirePermission('employees.view'), async (request, response) => {
    const access = requireOrganizationContext(request);
    sendSuccess(request, response, await departments.list(access));
  });

  router.post(
    '/departments',
    requirePermission('departments.manage'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const input = departmentCreateInputSchema.parse(request.body);
      sendSuccess(request, response, await departments.create(access, input), 201);
    },
  );

  router.get(
    '/departments/:departmentId',
    requirePermission('employees.view'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      sendSuccess(
        request,
        response,
        await departments.get(access, readUuidParam(request, 'departmentId')),
      );
    },
  );

  router.patch(
    '/departments/:departmentId',
    requirePermission('departments.manage'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const input = departmentUpdateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await departments.update(access, readUuidParam(request, 'departmentId'), input),
      );
    },
  );

  router.post(
    '/departments/:departmentId/status',
    requirePermission('departments.manage'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const input = departmentStatusInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await departments.setStatus(access, readUuidParam(request, 'departmentId'), input),
      );
    },
  );

  router.get('/job-titles', requirePermission('employees.view'), async (request, response) => {
    const access = requireOrganizationContext(request);
    sendSuccess(request, response, await jobTitles.list(access));
  });

  router.post('/job-titles', requirePermission('job_titles.manage'), async (request, response) => {
    const access = requireOrganizationContext(request);
    const input = jobTitleCreateInputSchema.parse(request.body);
    sendSuccess(request, response, await jobTitles.create(access, input), 201);
  });

  router.get(
    '/job-titles/:jobTitleId',
    requirePermission('employees.view'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      sendSuccess(
        request,
        response,
        await jobTitles.get(access, readUuidParam(request, 'jobTitleId')),
      );
    },
  );

  router.patch(
    '/job-titles/:jobTitleId',
    requirePermission('job_titles.manage'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const input = jobTitleUpdateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await jobTitles.update(access, readUuidParam(request, 'jobTitleId'), input),
      );
    },
  );

  router.post(
    '/job-titles/:jobTitleId/status',
    requirePermission('job_titles.manage'),
    async (request, response) => {
      const access = requireOrganizationContext(request);
      const input = jobTitleStatusInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await jobTitles.setStatus(access, readUuidParam(request, 'jobTitleId'), input),
      );
    },
  );

  return router;
}
