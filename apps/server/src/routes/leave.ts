import {
  leaveBalanceAdjustmentInputSchema,
  leaveBalanceQuerySchema,
  leaveBalanceTransactionQuerySchema,
  leaveEmployeeListQuerySchema,
  leavePolicyAssignmentCreateInputSchema,
  leavePolicyAssignmentEndInputSchema,
  leavePolicyAssignmentListQuerySchema,
  leavePolicyCreateInputSchema,
  leavePolicyStatusInputSchema,
  leavePolicyUpdateInputSchema,
  leaveReportQuerySchema,
  leaveRequestCancelInputSchema,
  leaveRequestCreateInputSchema,
  leaveRequestDecisionInputSchema,
  leaveRequestListQuerySchema,
  leaveRequestPreviewInputSchema,
  leaveRequestSubmitInputSchema,
  leaveSelfRequestListQuerySchema,
  leaveTypeCreateInputSchema,
  leaveTypeStatusInputSchema,
  leaveTypeUpdateInputSchema,
  uuidSchema,
} from '@peoplecore/shared';
import { Router, type Request } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { sendSuccess } from '../http/respond.js';
import { requireAnyPermission, requirePermission } from '../middleware/require-organization.js';
import { createLeaveBalanceService } from '../leave/balance-service.js';
import { createLeaveEmployeeService } from '../leave/employee-service.js';
import { createLeavePolicyService } from '../leave/policy-service.js';
import { createLeaveReportService } from '../leave/report-service.js';
import { createLeaveRequestService } from '../leave/request-service.js';
import { createLeaveTypeService } from '../leave/type-service.js';

export interface LeaveRouterOptions {
  client: PrismaClient;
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

/**
 * Leave routes, mounted at `/api/organizations/current/leave`.
 * Authentication and active-membership resolution happen in the parent
 * organization router; every route applies its own permission check.
 */
export function createLeaveRouter({ client, now }: LeaveRouterOptions): Router {
  const router = Router();
  const types = createLeaveTypeService({ client, now });
  const policies = createLeavePolicyService({ client, now });
  const employees = createLeaveEmployeeService({ client });
  const balances = createLeaveBalanceService({ client, now });
  const requests = createLeaveRequestService({ client, now });
  const reports = createLeaveReportService({ client, now });

  const selfAny = requireAnyPermission('leave.self_view', 'leave.self_request');
  const typeViewAny = requireAnyPermission(
    'leave.view',
    'leave.manage',
    'leave.types.manage',
    'leave.policies.manage',
    'leave.requests.view',
    'leave.requests.create',
    'leave.requests.approve',
    'leave.self_view',
    'leave.self_request',
  );
  const policyViewAny = requireAnyPermission(
    'leave.view',
    'leave.manage',
    'leave.policies.manage',
    'leave.balances.view',
    'leave.balances.adjust',
    'leave.self_view',
    'leave.self_request',
  );
  const typeManageAny = requireAnyPermission('leave.types.manage', 'leave.manage');
  const policyManageAny = requireAnyPermission('leave.policies.manage', 'leave.manage');
  const employeeViewAny = requireAnyPermission(
    'leave.view',
    'leave.manage',
    'leave.requests.view',
    'leave.requests.create',
    'leave.requests.approve',
    'leave.balances.view',
    'leave.balances.adjust',
    'leave.policies.manage',
    'leave.reports.view',
  );
  const balanceViewAny = requireAnyPermission(
    'leave.balances.view',
    'leave.view',
    'leave.manage',
    'leave.balances.adjust',
  );
  const balanceAdjustAny = requireAnyPermission('leave.balances.adjust', 'leave.manage');
  const requestViewAny = requireAnyPermission(
    'leave.requests.view',
    'leave.view',
    'leave.manage',
    'leave.requests.approve',
  );
  const requestCreateAny = requireAnyPermission('leave.requests.create', 'leave.manage');
  const requestApproveAny = requireAnyPermission('leave.requests.approve', 'leave.manage');
  const requestCancelAny = requireAnyPermission('leave.requests.cancel', 'leave.manage');
  const reportViewAny = requireAnyPermission('leave.reports.view', 'leave.manage');

  // Self-service -----------------------------------------------------------

  router.get('/me/balances', selfAny, async (request, response) => {
    const query = leaveBalanceQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await balances.getSelfBalances(requireOrganizationContext(request), query),
    );
  });

  router.get('/me/transactions', selfAny, async (request, response) => {
    const query = leaveBalanceTransactionQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await balances.listSelfTransactions(requireOrganizationContext(request), query),
    );
  });

  router.get('/me/requests', selfAny, async (request, response) => {
    const query = leaveSelfRequestListQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await requests.listSelf(requireOrganizationContext(request), query),
    );
  });

  router.post(
    '/me/requests/preview',
    requirePermission('leave.self_request'),
    async (request, response) => {
      const input = leaveRequestPreviewInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await requests.preview(requireOrganizationContext(request), input, { self: true }),
      );
    },
  );

  router.post(
    '/me/requests',
    requirePermission('leave.self_request'),
    async (request, response) => {
      const input = leaveRequestCreateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await requests.create(requireOrganizationContext(request), input, { self: true }),
        201,
      );
    },
  );

  router.get('/me/requests/:requestId', selfAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await requests.getSelf(
        requireOrganizationContext(request),
        readUuidParam(request, 'requestId'),
      ),
    );
  });

  router.post(
    '/me/requests/:requestId/submit',
    requirePermission('leave.self_request'),
    async (request, response) => {
      leaveRequestSubmitInputSchema.parse(request.body ?? {});
      sendSuccess(
        request,
        response,
        await requests.submit(
          requireOrganizationContext(request),
          readUuidParam(request, 'requestId'),
          { self: true },
        ),
      );
    },
  );

  router.post(
    '/me/requests/:requestId/cancel',
    requirePermission('leave.self_request'),
    async (request, response) => {
      const input = leaveRequestCancelInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await requests.cancel(
          requireOrganizationContext(request),
          readUuidParam(request, 'requestId'),
          input,
          { self: true },
        ),
      );
    },
  );

  // Employees and configuration -------------------------------------------

  router.get('/employees', employeeViewAny, async (request, response) => {
    const query = leaveEmployeeListQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await employees.list(requireOrganizationContext(request), query),
    );
  });

  router.get('/types', typeViewAny, async (request, response) => {
    sendSuccess(request, response, await types.list(requireOrganizationContext(request)));
  });

  router.post('/types', typeManageAny, async (request, response) => {
    const input = leaveTypeCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await types.create(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/types/:typeId', typeViewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await types.get(requireOrganizationContext(request), readUuidParam(request, 'typeId')),
    );
  });

  router.patch('/types/:typeId', typeManageAny, async (request, response) => {
    const input = leaveTypeUpdateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await types.update(
        requireOrganizationContext(request),
        readUuidParam(request, 'typeId'),
        input,
      ),
    );
  });

  router.patch('/types/:typeId/status', typeManageAny, async (request, response) => {
    const input = leaveTypeStatusInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await types.setStatus(
        requireOrganizationContext(request),
        readUuidParam(request, 'typeId'),
        input,
      ),
    );
  });

  router.get('/policies', policyViewAny, async (request, response) => {
    sendSuccess(request, response, await policies.list(requireOrganizationContext(request)));
  });

  router.post('/policies', policyManageAny, async (request, response) => {
    const input = leavePolicyCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await policies.create(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/policies/:policyId', policyViewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await policies.get(requireOrganizationContext(request), readUuidParam(request, 'policyId')),
    );
  });

  router.patch('/policies/:policyId', policyManageAny, async (request, response) => {
    const input = leavePolicyUpdateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await policies.update(
        requireOrganizationContext(request),
        readUuidParam(request, 'policyId'),
        input,
      ),
    );
  });

  router.patch('/policies/:policyId/status', policyManageAny, async (request, response) => {
    const input = leavePolicyStatusInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await policies.setStatus(
        requireOrganizationContext(request),
        readUuidParam(request, 'policyId'),
        input,
      ),
    );
  });

  router.post('/policies/:policyId/assignments', policyManageAny, async (request, response) => {
    const input = leavePolicyAssignmentCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await policies.assign(
        requireOrganizationContext(request),
        readUuidParam(request, 'policyId'),
        input,
      ),
      201,
    );
  });

  router.get('/assignments', policyViewAny, async (request, response) => {
    const query = leavePolicyAssignmentListQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await policies.listAssignments(requireOrganizationContext(request), query),
    );
  });

  router.patch('/assignments/:assignmentId/end', policyManageAny, async (request, response) => {
    const input = leavePolicyAssignmentEndInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await policies.endAssignment(
        requireOrganizationContext(request),
        readUuidParam(request, 'assignmentId'),
        input,
      ),
    );
  });

  // Balances ---------------------------------------------------------------

  router.post('/balances/adjustments', balanceAdjustAny, async (request, response) => {
    const input = leaveBalanceAdjustmentInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await balances.adjust(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/balances/:employeeId', balanceViewAny, async (request, response) => {
    const query = leaveBalanceQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await balances.getEmployeeBalances(
        requireOrganizationContext(request),
        readUuidParam(request, 'employeeId'),
        query,
      ),
    );
  });

  router.get('/balances/:employeeId/transactions', balanceViewAny, async (request, response) => {
    const query = leaveBalanceTransactionQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await balances.listEmployeeTransactions(
        requireOrganizationContext(request),
        readUuidParam(request, 'employeeId'),
        query,
      ),
    );
  });

  // Requests ---------------------------------------------------------------

  router.get('/requests', requestViewAny, async (request, response) => {
    const query = leaveRequestListQuerySchema.parse(request.query);
    sendSuccess(request, response, await requests.list(requireOrganizationContext(request), query));
  });

  router.post('/requests/preview', requestCreateAny, async (request, response) => {
    const input = leaveRequestPreviewInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await requests.preview(requireOrganizationContext(request), input, { self: false }),
    );
  });

  router.post('/requests', requestCreateAny, async (request, response) => {
    const input = leaveRequestCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await requests.create(requireOrganizationContext(request), input, { self: false }),
      201,
    );
  });

  router.get('/requests/:requestId', requestViewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await requests.get(requireOrganizationContext(request), readUuidParam(request, 'requestId')),
    );
  });

  router.post('/requests/:requestId/submit', requestCreateAny, async (request, response) => {
    leaveRequestSubmitInputSchema.parse(request.body ?? {});
    sendSuccess(
      request,
      response,
      await requests.submit(
        requireOrganizationContext(request),
        readUuidParam(request, 'requestId'),
        { self: false },
      ),
    );
  });

  router.post('/requests/:requestId/approve', requestApproveAny, async (request, response) => {
    const input = leaveRequestDecisionInputSchema.parse(request.body ?? {});
    sendSuccess(
      request,
      response,
      await requests.approve(
        requireOrganizationContext(request),
        readUuidParam(request, 'requestId'),
        input,
      ),
    );
  });

  router.post('/requests/:requestId/reject', requestApproveAny, async (request, response) => {
    const input = leaveRequestDecisionInputSchema.parse(request.body ?? {});
    sendSuccess(
      request,
      response,
      await requests.reject(
        requireOrganizationContext(request),
        readUuidParam(request, 'requestId'),
        input,
      ),
    );
  });

  router.post('/requests/:requestId/cancel', requestCancelAny, async (request, response) => {
    const input = leaveRequestCancelInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await requests.cancel(
        requireOrganizationContext(request),
        readUuidParam(request, 'requestId'),
        input,
        { self: false },
      ),
    );
  });

  router.post(
    '/requests/:requestId/cancellation/approve',
    requestApproveAny,
    async (request, response) => {
      const input = leaveRequestDecisionInputSchema.parse(request.body ?? {});
      sendSuccess(
        request,
        response,
        await requests.approveCancellation(
          requireOrganizationContext(request),
          readUuidParam(request, 'requestId'),
          input,
        ),
      );
    },
  );

  router.post(
    '/requests/:requestId/cancellation/reject',
    requestApproveAny,
    async (request, response) => {
      const input = leaveRequestDecisionInputSchema.parse(request.body ?? {});
      sendSuccess(
        request,
        response,
        await requests.rejectCancellation(
          requireOrganizationContext(request),
          readUuidParam(request, 'requestId'),
          input,
        ),
      );
    },
  );

  // Reports ----------------------------------------------------------------

  router.get('/reports/pending', reportViewAny, async (request, response) => {
    sendSuccess(request, response, await reports.pending(requireOrganizationContext(request)));
  });

  router.get('/reports/employees', reportViewAny, async (request, response) => {
    const query = leaveReportQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await reports.employees(requireOrganizationContext(request), query),
    );
  });

  router.get('/reports/departments', reportViewAny, async (request, response) => {
    const query = leaveReportQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await reports.departments(requireOrganizationContext(request), query),
    );
  });

  router.get('/reports/utilization', reportViewAny, async (request, response) => {
    const query = leaveReportQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await reports.utilization(requireOrganizationContext(request), query),
    );
  });

  return router;
}
