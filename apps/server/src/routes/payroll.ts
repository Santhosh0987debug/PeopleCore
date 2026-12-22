import {
  employeeCompensationCreateInputSchema,
  employeeCompensationEndInputSchema,
  employeeCompensationListQuerySchema,
  payrollAdjustmentCreateInputSchema,
  payrollAdjustmentReverseInputSchema,
  payrollPaymentUpdateInputSchema,
  payrollPeriodCreateInputSchema,
  payrollPolicyUpdateInputSchema,
  payrollReportQuerySchema,
  payrollRunCancelInputSchema,
  payrollRunCreateInputSchema,
  payrollRunExclusionInputSchema,
  payrollRunListQuerySchema,
  payrollRunRejectInputSchema,
  payrollRunStatusInputSchema,
  payslipListQuerySchema,
  salaryStructureCreateInputSchema,
  salaryStructureStatusInputSchema,
  salaryStructureUpdateInputSchema,
  uuidSchema,
} from '@peoplecore/shared';
import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { sendSuccess } from '../http/respond.js';
import { requireAnyPermission, requirePermission } from '../middleware/require-organization.js';
import { createEmployeeCompensationService } from '../payroll/compensation-service.js';
import { createPayrollPeriodService } from '../payroll/period-service.js';
import { createPayslipService } from '../payroll/payslip-service.js';
import { createPayrollPolicyService } from '../payroll/policy-service.js';
import { renderPayslipHtml, renderPayslipPdf } from '../payroll/pdf.js';
import { createPayrollReportService } from '../payroll/report-service.js';
import { createPayrollRunService } from '../payroll/run-service.js';
import { createSalaryStructureService } from '../payroll/structure-service.js';
import type { PayslipDetail } from '@peoplecore/shared';

export interface PayrollRouterOptions {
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

function sendPdf(request: Request, response: Response, payslip: PayslipDetail) {
  const organization = requireOrganizationContext(request);
  const buffer = renderPayslipPdf(payslip, organization.organization.name);
  const filename = `payslip-${payslip.payslipNumber.replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`;
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  response.setHeader('Cache-Control', 'private, no-store');
  response.send(buffer);
}

function sendPrintableHtml(request: Request, response: Response, payslip: PayslipDetail) {
  const organization = requireOrganizationContext(request);
  const html = renderPayslipHtml(payslip, organization.organization.name);
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.setHeader('Cache-Control', 'private, no-store');
  response.send(html);
}

/**
 * Payroll routes, mounted at `/api/organizations/current/payroll`.
 * Authentication and active-membership resolution happen in the parent
 * organization router; every route applies its own granular permission check
 * and services scope all reads/writes to the active organization.
 */
export function createPayrollRouter({ client, now }: PayrollRouterOptions): Router {
  const router = Router();
  const policies = createPayrollPolicyService({ client });
  const structures = createSalaryStructureService({ client, now });
  const compensations = createEmployeeCompensationService({ client });
  const periods = createPayrollPeriodService({ client });
  const runs = createPayrollRunService({ client, now });
  const payslips = createPayslipService({ client });
  const reports = createPayrollReportService({ client });

  const policyViewAny = requireAnyPermission(
    'payroll.view',
    'payroll.manage',
    'salary_structures.manage',
    'employee_compensation.view',
    'employee_compensation.manage',
    'payroll.process',
    'payroll.reports.view',
  );
  const policyManageAny = requirePermission('payroll.manage');

  const structureViewAny = requireAnyPermission(
    'salary_structures.manage',
    'payroll.view',
    'payroll.manage',
    'employee_compensation.view',
    'employee_compensation.manage',
  );
  const structureManageAny = requirePermission('salary_structures.manage');

  const compensationViewAny = requireAnyPermission(
    'employee_compensation.view',
    'employee_compensation.manage',
    'payroll.manage',
  );
  const compensationManageAny = requirePermission('employee_compensation.manage');

  const runViewAny = requireAnyPermission(
    'payroll.view',
    'payroll.manage',
    'payroll.process',
    'payroll.review',
    'payroll.approve',
    'payroll.pay',
  );
  const runManageAny = requireAnyPermission('payroll.manage', 'payroll.process');
  const previewAny = requireAnyPermission('payroll.manage', 'payroll.process', 'payroll.review');
  const processAny = requirePermission('payroll.process');
  const reviewAny = requirePermission('payroll.review');
  const approveAny = requirePermission('payroll.approve');
  const cancelAny = requireAnyPermission('payroll.manage', 'payroll.process');
  const payAny = requirePermission('payroll.pay');
  const adjustAny = requirePermission('payroll.manage');
  const reportAny = requireAnyPermission('payroll.reports.view', 'payroll.manage');

  const payslipViewAny = requireAnyPermission(
    'payroll.view',
    'payroll.manage',
    'payroll.process',
    'payroll.review',
    'payroll.approve',
    'payroll.pay',
  );
  const selfPayslipAny = requirePermission('payroll.self_view');

  // Organization payroll policy -------------------------------------------

  router.get('/policy', policyViewAny, async (request, response) => {
    sendSuccess(request, response, await policies.get(requireOrganizationContext(request)));
  });

  router.patch('/policy', policyManageAny, async (request, response) => {
    const input = payrollPolicyUpdateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await policies.update(requireOrganizationContext(request), input),
    );
  });

  // Salary structures -------------------------------------------------------

  router.get('/salary-structures', structureViewAny, async (request, response) => {
    sendSuccess(request, response, await structures.list(requireOrganizationContext(request)));
  });

  router.post('/salary-structures', structureManageAny, async (request, response) => {
    const input = salaryStructureCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await structures.create(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/salary-structures/:structureId', structureViewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await structures.get(
        requireOrganizationContext(request),
        readUuidParam(request, 'structureId'),
      ),
    );
  });

  router.patch('/salary-structures/:structureId', structureManageAny, async (request, response) => {
    const input = salaryStructureUpdateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await structures.update(
        requireOrganizationContext(request),
        readUuidParam(request, 'structureId'),
        input,
      ),
    );
  });

  router.patch(
    '/salary-structures/:structureId/status',
    structureManageAny,
    async (request, response) => {
      const input = salaryStructureStatusInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await structures.setStatus(
          requireOrganizationContext(request),
          readUuidParam(request, 'structureId'),
          input,
        ),
      );
    },
  );

  // Employee compensation ---------------------------------------------------

  router.get('/employee-compensations', compensationViewAny, async (request, response) => {
    const query = employeeCompensationListQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await compensations.list(requireOrganizationContext(request), query),
    );
  });

  router.post('/employee-compensations', compensationManageAny, async (request, response) => {
    const input = employeeCompensationCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await compensations.create(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/employee-compensations/options', compensationViewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await compensations.listEmployees(requireOrganizationContext(request)),
    );
  });

  router.get(
    '/employee-compensations/:compensationId',
    compensationViewAny,
    async (request, response) => {
      sendSuccess(
        request,
        response,
        await compensations.get(
          requireOrganizationContext(request),
          readUuidParam(request, 'compensationId'),
        ),
      );
    },
  );

  router.patch(
    '/employee-compensations/:compensationId/end',
    compensationManageAny,
    async (request, response) => {
      const input = employeeCompensationEndInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await compensations.end(
          requireOrganizationContext(request),
          readUuidParam(request, 'compensationId'),
          input,
        ),
      );
    },
  );

  // Payroll periods ---------------------------------------------------------

  router.get('/periods', runViewAny, async (request, response) => {
    sendSuccess(request, response, await periods.list(requireOrganizationContext(request)));
  });

  router.post('/periods', policyManageAny, async (request, response) => {
    const input = payrollPeriodCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await periods.create(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/periods/:periodId', runViewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await periods.get(requireOrganizationContext(request), readUuidParam(request, 'periodId')),
    );
  });

  // Payroll runs ------------------------------------------------------------

  router.get('/runs', runViewAny, async (request, response) => {
    const query = payrollRunListQuerySchema.parse(request.query);
    sendSuccess(request, response, await runs.list(requireOrganizationContext(request), query));
  });

  router.post('/runs', runManageAny, async (request, response) => {
    const input = payrollRunCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await runs.create(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/runs/:runId', runViewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await runs.get(requireOrganizationContext(request), readUuidParam(request, 'runId')),
    );
  });

  router.get('/runs/:runId/preview', previewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await runs.preview(requireOrganizationContext(request), readUuidParam(request, 'runId')),
    );
  });

  router.post('/runs/:runId/process', processAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await runs.process(requireOrganizationContext(request), readUuidParam(request, 'runId')),
    );
  });

  router.post('/runs/:runId/recalculate', processAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await runs.process(requireOrganizationContext(request), readUuidParam(request, 'runId')),
    );
  });

  router.post('/runs/:runId/exclusions', runManageAny, async (request, response) => {
    const input = payrollRunExclusionInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await runs.addExclusion(
        requireOrganizationContext(request),
        readUuidParam(request, 'runId'),
        input,
      ),
      201,
    );
  });

  router.delete('/runs/:runId/exclusions/:employeeId', runManageAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await runs.removeExclusion(
        requireOrganizationContext(request),
        readUuidParam(request, 'runId'),
        readUuidParam(request, 'employeeId'),
      ),
    );
  });

  router.post('/runs/:runId/review', reviewAny, async (request, response) => {
    const input = payrollRunStatusInputSchema.parse(request.body ?? {});
    sendSuccess(
      request,
      response,
      await runs.review(
        requireOrganizationContext(request),
        readUuidParam(request, 'runId'),
        input,
      ),
    );
  });

  router.post('/runs/:runId/reject', reviewAny, async (request, response) => {
    const input = payrollRunRejectInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await runs.reject(
        requireOrganizationContext(request),
        readUuidParam(request, 'runId'),
        input,
      ),
    );
  });

  router.post('/runs/:runId/approve', approveAny, async (request, response) => {
    const input = payrollRunStatusInputSchema.parse(request.body ?? {});
    sendSuccess(
      request,
      response,
      await runs.approve(
        requireOrganizationContext(request),
        readUuidParam(request, 'runId'),
        input,
      ),
    );
  });

  router.post('/runs/:runId/cancel', cancelAny, async (request, response) => {
    const input = payrollRunCancelInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await runs.cancel(
        requireOrganizationContext(request),
        readUuidParam(request, 'runId'),
        input,
      ),
    );
  });

  router.patch('/runs/:runId/payments', payAny, async (request, response) => {
    const input = payrollPaymentUpdateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await runs.updatePayments(
        requireOrganizationContext(request),
        readUuidParam(request, 'runId'),
        input,
      ),
    );
  });

  router.post(
    '/runs/:runId/employees/:employeeId/adjustments',
    adjustAny,
    async (request, response) => {
      const input = payrollAdjustmentCreateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await runs.createAdjustment(
          requireOrganizationContext(request),
          readUuidParam(request, 'runId'),
          readUuidParam(request, 'employeeId'),
          input,
        ),
        201,
      );
    },
  );

  router.post(
    '/runs/:runId/adjustments/:adjustmentId/reverse',
    adjustAny,
    async (request, response) => {
      const input = payrollAdjustmentReverseInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await runs.reverseAdjustment(
          requireOrganizationContext(request),
          readUuidParam(request, 'runId'),
          readUuidParam(request, 'adjustmentId'),
          input,
        ),
      );
    },
  );

  // Payslips (self-service) -------------------------------------------------

  router.get('/me/payslips', selfPayslipAny, async (request, response) => {
    const query = payslipListQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await payslips.listSelf(requireOrganizationContext(request), query),
    );
  });

  router.get('/me/payslips/:payslipId', selfPayslipAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await payslips.getSelf(
        requireOrganizationContext(request),
        readUuidParam(request, 'payslipId'),
      ),
    );
  });

  router.get('/me/payslips/:payslipId/pdf', selfPayslipAny, async (request, response) => {
    const detail = await payslips.getSelf(
      requireOrganizationContext(request),
      readUuidParam(request, 'payslipId'),
    );
    sendPdf(request, response, detail.payslip);
  });

  router.get('/me/payslips/:payslipId/print', selfPayslipAny, async (request, response) => {
    const detail = await payslips.getSelf(
      requireOrganizationContext(request),
      readUuidParam(request, 'payslipId'),
    );
    sendPrintableHtml(request, response, detail.payslip);
  });

  // Payslips (authorized administrators) ------------------------------------

  router.get('/payslips', payslipViewAny, async (request, response) => {
    const query = payslipListQuerySchema.parse(request.query);
    sendSuccess(request, response, await payslips.list(requireOrganizationContext(request), query));
  });

  router.get('/payslips/:payslipId', payslipViewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await payslips.get(requireOrganizationContext(request), readUuidParam(request, 'payslipId')),
    );
  });

  router.get('/payslips/:payslipId/pdf', payslipViewAny, async (request, response) => {
    const detail = await payslips.get(
      requireOrganizationContext(request),
      readUuidParam(request, 'payslipId'),
    );
    sendPdf(request, response, detail.payslip);
  });

  router.get('/payslips/:payslipId/print', payslipViewAny, async (request, response) => {
    const detail = await payslips.get(
      requireOrganizationContext(request),
      readUuidParam(request, 'payslipId'),
    );
    sendPrintableHtml(request, response, detail.payslip);
  });

  // Reports -----------------------------------------------------------------

  router.get('/reports/summary', reportAny, async (request, response) => {
    const query = payrollReportQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await reports.summary(requireOrganizationContext(request), query),
    );
  });

  router.get('/reports/employees', reportAny, async (request, response) => {
    const query = payrollReportQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await reports.employees(requireOrganizationContext(request), query),
    );
  });

  router.get('/reports/departments', reportAny, async (request, response) => {
    const query = payrollReportQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await reports.departments(requireOrganizationContext(request), query),
    );
  });

  router.get('/reports/components', reportAny, async (request, response) => {
    const query = payrollReportQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await reports.components(requireOrganizationContext(request), query),
    );
  });

  router.get('/reports/payments', reportAny, async (request, response) => {
    const query = payrollReportQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await reports.payments(requireOrganizationContext(request), query),
    );
  });

  router.get('/reports/comparison', reportAny, async (request, response) => {
    const query = payrollReportQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await reports.comparison(requireOrganizationContext(request), query),
    );
  });

  return router;
}
