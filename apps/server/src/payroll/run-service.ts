import {
  API_ERROR_CODES,
  type PayrollAdjustmentCreateInput,
  type PayrollAdjustmentReverseInput,
  type PayrollPaymentUpdateInput,
  type PayrollPreviewData,
  type PayrollRunCancelInput,
  type PayrollRunCreateData,
  type PayrollRunCreateInput,
  type PayrollRunDetailData,
  type PayrollRunListData,
  type PayrollRunListQuery,
  type PayrollRunRejectInput,
  type PayrollRunStatusInput,
  type PayrollRunExclusionInput,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { formatIsoDateUtc, parseIsoDateUtc } from '../attendance/time.js';
import { ApiError } from '../http/api-error.js';
import { conflict, lockOrganization, notFound } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import {
  adjustmentInclude,
  loadOrCreatePayrollPolicy,
  loadRunEmployees,
  loadRunRecord,
  payrollEmployeeSelect,
  toPayrollEmployeeSnapshot,
  toPayrollRunDetail,
  toPayrollRun,
  runInclude,
  type PayrollRunRecord,
} from './common.js';
import { parseDecimalToScaled, roundScaled, scaledToNumber } from './calculation.js';
import { buildRunPreview } from './run-calculation.js';

function pagination(page: number, pageSize: number, total: number) {
  return {
    page,
    pageSize,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function periodSnapshot(period: PayrollRunRecord['period']) {
  return {
    id: period.id,
    name: period.name,
    startDate: formatIsoDateUtc(period.startDate),
    endDate: formatIsoDateUtc(period.endDate),
    payDate: formatIsoDateUtc(period.payDate),
    frequency: period.frequency,
  };
}

async function loadDetail(
  database: RbacDatabase,
  organizationId: string,
  runId: string,
): Promise<PayrollRunDetailData> {
  const run = await loadRunRecord(database, organizationId, runId);
  const employees = await loadRunEmployees(database, organizationId, runId);
  return { run: toPayrollRunDetail(run, employees) };
}

async function findActorSelfEmployee(
  database: RbacDatabase,
  organizationId: string,
  userId: string,
): Promise<{ id: string } | null> {
  return database.employee.findFirst({
    where: { organizationId, userId },
    select: { id: true },
  });
}

async function actorIsOwner(
  database: RbacDatabase,
  organizationId: string,
  userId: string,
): Promise<boolean> {
  const membership = await database.membership.findFirst({
    where: { organizationId, userId, status: 'ACTIVE' },
    select: { role: { select: { key: true } } },
  });
  return membership?.role?.key === 'owner';
}

export interface PayrollRunService {
  create: (
    access: OrganizationAccess,
    input: PayrollRunCreateInput,
  ) => Promise<PayrollRunCreateData>;
  list: (access: OrganizationAccess, query: PayrollRunListQuery) => Promise<PayrollRunListData>;
  get: (access: OrganizationAccess, runId: string) => Promise<PayrollRunDetailData>;
  preview: (access: OrganizationAccess, runId: string) => Promise<PayrollPreviewData>;
  process: (access: OrganizationAccess, runId: string) => Promise<PayrollRunDetailData>;
  addExclusion: (
    access: OrganizationAccess,
    runId: string,
    input: PayrollRunExclusionInput,
  ) => Promise<PayrollRunDetailData>;
  removeExclusion: (
    access: OrganizationAccess,
    runId: string,
    employeeId: string,
  ) => Promise<PayrollRunDetailData>;
  review: (
    access: OrganizationAccess,
    runId: string,
    input: PayrollRunStatusInput,
  ) => Promise<PayrollRunDetailData>;
  reject: (
    access: OrganizationAccess,
    runId: string,
    input: PayrollRunRejectInput,
  ) => Promise<PayrollRunDetailData>;
  approve: (
    access: OrganizationAccess,
    runId: string,
    input: PayrollRunStatusInput,
  ) => Promise<PayrollRunDetailData>;
  cancel: (
    access: OrganizationAccess,
    runId: string,
    input: PayrollRunCancelInput,
  ) => Promise<PayrollRunDetailData>;
  updatePayments: (
    access: OrganizationAccess,
    runId: string,
    input: PayrollPaymentUpdateInput,
  ) => Promise<PayrollRunDetailData>;
  createAdjustment: (
    access: OrganizationAccess,
    runId: string,
    employeeId: string,
    input: PayrollAdjustmentCreateInput,
  ) => Promise<PayrollRunDetailData>;
  reverseAdjustment: (
    access: OrganizationAccess,
    runId: string,
    adjustmentId: string,
    input: PayrollAdjustmentReverseInput,
  ) => Promise<PayrollRunDetailData>;
}

export function createPayrollRunService({
  client,
  now = () => new Date(),
}: {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}): PayrollRunService {
  return {
    async create(access, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const period = await transaction.payrollPeriod.findFirst({
          where: { id: input.periodId, organizationId: access.organizationId },
          include: {
            runs: {
              orderBy: { runNumber: 'desc' },
              select: { id: true, status: true, runNumber: true },
            },
            createdBy: { select: { id: true, email: true, firstName: true, lastName: true } },
          },
        });
        if (!period) {
          notFound('Payroll period');
        }

        const active = period.runs.find((run) => run.status !== 'CANCELLED');
        if (active) {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_DUPLICATE,
            'This payroll period already has an active payroll run.',
          );
        }

        const policy = await loadOrCreatePayrollPolicy(transaction, access.organizationId);
        const runNumber = period.runs.reduce((max, run) => Math.max(max, run.runNumber), 0) + 1;
        const created = await transaction.payrollRun.create({
          data: {
            organizationId: access.organizationId,
            periodId: period.id,
            runNumber,
            status: 'DRAFT',
            currency: policy.currency,
            currencyPrecision: policy.currencyPrecision,
            roundingMode: policy.roundingMode,
            createdById: access.userId,
          },
          include: runInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_RUN_CREATED,
          targetType: 'payroll_run',
          targetId: created.id,
          metadata: {
            periodId: period.id,
            runNumber,
            startDate: formatIsoDateUtc(period.startDate),
            endDate: formatIsoDateUtc(period.endDate),
          },
        });

        return { run: toPayrollRun(created) };
      });
    },

    async list(access, query) {
      const where: Prisma.PayrollRunWhereInput = { organizationId: access.organizationId };
      if (query.periodId) {
        where.periodId = query.periodId;
      }
      if (query.status) {
        where.status = query.status;
      }
      const [total, rows] = await Promise.all([
        client.payrollRun.count({ where }),
        client.payrollRun.findMany({
          where,
          include: runInclude,
          orderBy: [{ createdAt: 'desc' }, { runNumber: 'desc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
      ]);
      return {
        runs: rows.map(toPayrollRun),
        pagination: pagination(query.page, query.pageSize, total),
      };
    },

    async get(access, runId) {
      return loadDetail(client, access.organizationId, runId);
    },

    async preview(access, runId) {
      const run = await loadRunRecord(client, access.organizationId, runId);
      if (run.status !== 'DRAFT' && run.status !== 'PROCESSING') {
        conflict(
          API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE,
          'Previews are available only for draft or processing runs.',
        );
      }
      const policy = await loadOrCreatePayrollPolicy(client, access.organizationId);
      const exclusions = run.exclusions.map((entry) => ({
        employeeId: entry.employeeId,
        reason: entry.reason,
      }));
      const built = await buildRunPreview(client, {
        organizationId: access.organizationId,
        period: run.period,
        policy,
        exclusions,
      });
      return built.preview;
    },

    async process(access, runId) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'DRAFT' && run.status !== 'PROCESSING') {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE,
            'Only draft or processing payroll runs can be calculated. Return reviewed runs to draft first.',
          );
        }
        if (run._count.payslips > 0) {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE,
            'Finalized payroll with payslips cannot be recalculated.',
          );
        }

        const policy = await loadOrCreatePayrollPolicy(transaction, access.organizationId);
        const exclusions = run.exclusions.map((entry) => ({
          employeeId: entry.employeeId,
          reason: entry.reason,
        }));
        const built = await buildRunPreview(transaction, {
          organizationId: access.organizationId,
          period: run.period,
          policy,
          exclusions,
        });

        if (!built.preview.canProcess) {
          const first = built.preview.errors[0];
          throw new ApiError(
            409,
            first?.code ?? API_ERROR_CODES.PAYROLL_RUN_NO_EMPLOYEES,
            first?.message ?? 'Payroll validation failed.',
            { issues: built.preview.errors },
          );
        }

        await transaction.payrollRunEmployee.deleteMany({
          where: { organizationId: access.organizationId, runId },
        });

        for (const entry of built.preview.employees) {
          if (!entry.included) {
            continue;
          }
          const calculation = built.calculations.get(entry.employee.id);
          if (!calculation) {
            continue;
          }
          await transaction.payrollRunEmployee.create({
            data: {
              organizationId: access.organizationId,
              runId,
              employeeId: entry.employee.id,
              calculation: toJson(calculation),
              payableDays: String(calculation.attendance.payableDays),
              denominatorDays: String(calculation.attendance.denominatorDays),
              grossEarnings: String(calculation.grossEarnings),
              totalDeductions: String(calculation.totalDeductions),
              netPay: String(calculation.netPay),
            },
          });
        }

        const previousVersion = run.calculationVersion;
        const nextVersion = previousVersion + 1;
        await transaction.payrollRun.update({
          where: { id: runId },
          data: {
            status: 'PROCESSING',
            currency: policy.currency,
            currencyPrecision: policy.currencyPrecision,
            roundingMode: policy.roundingMode,
            policySnapshot: toJson({
              currency: policy.currency,
              currencyPrecision: policy.currencyPrecision,
              roundingMode: policy.roundingMode,
              frequency: policy.frequency,
              payBasis: policy.payBasis,
              fixedMonthDays: policy.fixedMonthDays,
              absenceDeductionEnabled: policy.absenceDeductionEnabled,
              lateDeductionEnabled: policy.lateDeductionEnabled,
              lateGraceMinutes: policy.lateGraceMinutes,
              lateOccurrencesPerDay: policy.lateOccurrencesPerDay,
              unpaidLeaveDeductionEnabled: policy.unpaidLeaveDeductionEnabled,
            }),
            periodSnapshot: toJson(periodSnapshot(run.period)),
            totalGross: String(built.preview.totals.grossEarnings),
            totalDeductions: String(built.preview.totals.totalDeductions),
            totalNet: String(built.preview.totals.netPay),
            employeeCount: built.preview.totals.employeeCount,
            calculationVersion: nextVersion,
            processedById: access.userId,
            processedAt: now(),
            reviewedById: null,
            reviewedAt: null,
            reviewedNote: null,
            approvedById: null,
            approvedAt: null,
            approvalNote: null,
            rejectionReason: null,
          },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action:
            previousVersion === 0
              ? AUDIT_ACTIONS.PAYROLL_RUN_PROCESSED
              : AUDIT_ACTIONS.PAYROLL_RUN_RECALCULATED,
          targetType: 'payroll_run',
          targetId: runId,
          metadata: {
            runNumber: run.runNumber,
            calculationVersion: nextVersion,
            employeeCount: built.preview.totals.employeeCount,
            warningCount: built.preview.warnings.length,
          },
        });

        return loadDetail(transaction, access.organizationId, runId);
      });
    },

    async addExclusion(access, runId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'DRAFT') {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_NOT_EDITABLE,
            'Employees can only be excluded while the payroll run is in draft. Return it to draft first.',
          );
        }
        const employee = await transaction.employee.findFirst({
          where: { id: input.employeeId, organizationId: access.organizationId },
          select: payrollEmployeeSelect,
        });
        if (!employee) {
          notFound('Employee');
        }
        const existing = await transaction.payrollRunExclusion.findFirst({
          where: { runId, organizationId: access.organizationId, employeeId: input.employeeId },
          select: { id: true },
        });
        if (existing) {
          conflict(
            API_ERROR_CODES.PAYROLL_EMPLOYEE_ALREADY_EXCLUDED,
            'This employee is already excluded from the run.',
          );
        }
        await transaction.payrollRunExclusion.create({
          data: {
            organizationId: access.organizationId,
            runId,
            employeeId: input.employeeId,
            reason: input.reason,
            createdById: access.userId,
          },
        });
        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_EMPLOYEE_EXCLUDED,
          targetType: 'payroll_run',
          targetId: runId,
          metadata: { employeeId: employee.id, runNumber: run.runNumber },
        });
        return loadDetail(transaction, access.organizationId, runId);
      });
    },

    async removeExclusion(access, runId, employeeId) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'DRAFT') {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_NOT_EDITABLE,
            'Exclusions can only be changed while the payroll run is in draft.',
          );
        }
        const existing = await transaction.payrollRunExclusion.findFirst({
          where: { runId, organizationId: access.organizationId, employeeId },
        });
        if (!existing) {
          conflict(
            API_ERROR_CODES.PAYROLL_EMPLOYEE_NOT_EXCLUDED,
            'This employee is not excluded from the run.',
          );
        }
        await transaction.payrollRunExclusion.delete({ where: { id: existing.id } });
        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_EMPLOYEE_INCLUDED,
          targetType: 'payroll_run',
          targetId: runId,
          metadata: { employeeId, runNumber: run.runNumber },
        });
        return loadDetail(transaction, access.organizationId, runId);
      });
    },

    async review(access, runId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'PROCESSING') {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE,
            'Only processed payroll runs can be marked reviewed.',
          );
        }
        await transaction.payrollRun.update({
          where: { id: runId },
          data: {
            status: 'REVIEWED',
            reviewedById: access.userId,
            reviewedAt: now(),
            reviewedNote: input.note ?? null,
            rejectionReason: null,
          },
        });
        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_RUN_REVIEWED,
          targetType: 'payroll_run',
          targetId: runId,
          metadata: { runNumber: run.runNumber, employeeCount: run.employeeCount },
        });
        return loadDetail(transaction, access.organizationId, runId);
      });
    },

    async reject(access, runId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'PROCESSING' && run.status !== 'REVIEWED') {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE,
            'Only processing or reviewed payroll runs can be rejected back to draft.',
          );
        }
        await transaction.payrollRunEmployee.deleteMany({
          where: { organizationId: access.organizationId, runId },
        });
        await transaction.payrollRun.update({
          where: { id: runId },
          data: {
            status: 'DRAFT',
            rejectionReason: input.reason,
            totalGross: '0',
            totalDeductions: '0',
            totalNet: '0',
            employeeCount: 0,
            reviewedById: null,
            reviewedAt: null,
            reviewedNote: null,
            approvedById: null,
            approvedAt: null,
            approvalNote: null,
          },
        });
        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_RUN_REJECTED,
          targetType: 'payroll_run',
          targetId: runId,
          metadata: { runNumber: run.runNumber, reason: input.reason },
        });
        return loadDetail(transaction, access.organizationId, runId);
      });
    },

    async approve(access, runId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'REVIEWED') {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE,
            'Only reviewed payroll runs can be approved and finalized.',
          );
        }

        const owner = await actorIsOwner(transaction, access.organizationId, access.userId);
        if (!owner) {
          if (run.reviewedById === access.userId) {
            conflict(
              API_ERROR_CODES.PAYROLL_SELF_APPROVAL,
              'The user who reviewed a payroll run cannot also approve it.',
            );
          }
          const selfEmployee = await findActorSelfEmployee(
            transaction,
            access.organizationId,
            access.userId,
          );
          if (selfEmployee) {
            const ownEntry = await transaction.payrollRunEmployee.findFirst({
              where: { runId, organizationId: access.organizationId, employeeId: selfEmployee.id },
              select: { id: true },
            });
            if (ownEntry) {
              conflict(
                API_ERROR_CODES.PAYROLL_SELF_APPROVAL,
                'You cannot approve a payroll run that includes your own linked employee record.',
              );
            }
          }
        }

        const employees = await transaction.payrollRunEmployee.findMany({
          where: { runId, organizationId: access.organizationId },
          include: { employee: { select: payrollEmployeeSelect } },
          orderBy: [{ employee: { lastName: 'asc' } }, { employee: { firstName: 'asc' } }],
        });
        if (employees.length === 0) {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_NOT_CALCULATED,
            'Payroll must be processed before approval.',
          );
        }

        const periodStart = formatIsoDateUtc(run.period.startDate);
        const snapshotPeriod = periodSnapshot(run.period);

        for (const entry of employees) {
          const employeeSnapshot = toPayrollEmployeeSnapshot(entry.employee);
          const payslipNumber = `PS-${periodStart.replace(/-/g, '')}-R${run.runNumber}-${entry.employee.employeeNumber}`;
          await transaction.payslip.create({
            data: {
              organizationId: access.organizationId,
              runId,
              runEmployeeId: entry.id,
              employeeId: entry.employeeId,
              payslipNumber,
              periodStart: run.period.startDate,
              periodEnd: run.period.endDate,
              payDate: run.period.payDate,
              currency: run.currency,
              precision: run.currencyPrecision,
              grossEarnings: entry.grossEarnings,
              totalDeductions: entry.totalDeductions,
              netPay: entry.netPay,
              snapshot: toJson({
                calculation: entry.calculation,
                employee: employeeSnapshot,
                period: snapshotPeriod,
                runNumber: run.runNumber,
              }),
              issuedById: access.userId,
            },
          });
        }

        await transaction.payrollRun.update({
          where: { id: runId },
          data: {
            status: 'APPROVED',
            approvedById: access.userId,
            approvedAt: now(),
            approvalNote: input.note ?? null,
          },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_RUN_APPROVED,
          targetType: 'payroll_run',
          targetId: runId,
          metadata: {
            runNumber: run.runNumber,
            employeeCount: employees.length,
            payslipCount: employees.length,
          },
        });

        return loadDetail(transaction, access.organizationId, runId);
      });
    },

    async cancel(access, runId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'DRAFT' && run.status !== 'PROCESSING' && run.status !== 'REVIEWED') {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE,
            'Approved or paid payroll runs cannot be cancelled. Use adjustments and reversals for corrections.',
          );
        }
        await transaction.payrollRun.update({
          where: { id: runId },
          data: {
            status: 'CANCELLED',
            cancelledById: access.userId,
            cancelledAt: now(),
            cancellationReason: input.reason,
            reviewedById: null,
            reviewedAt: null,
            reviewedNote: null,
            approvedById: null,
            approvedAt: null,
            approvalNote: null,
          },
        });
        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_RUN_CANCELLED,
          targetType: 'payroll_run',
          targetId: runId,
          metadata: { runNumber: run.runNumber, reason: input.reason },
        });
        return loadDetail(transaction, access.organizationId, runId);
      });
    },

    async updatePayments(access, runId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'APPROVED') {
          conflict(
            API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE,
            'Payment details can only be recorded while the run is approved and awaiting payment.',
          );
        }
        const entries = await transaction.payrollRunEmployee.findMany({
          where: { organizationId: access.organizationId, runId },
          select: { id: true, employeeId: true, paymentStatus: true },
        });
        const byEmployee = new Map(entries.map((entry) => [entry.employeeId, entry]));
        const seenEmployees = new Set<string>();

        for (const item of input.payments) {
          if (seenEmployees.has(item.employeeId)) {
            conflict(
              API_ERROR_CODES.PAYROLL_PAYMENT_INVALID,
              'Each employee can appear only once in a bulk payment update.',
            );
          }
          seenEmployees.add(item.employeeId);
          const entry = byEmployee.get(item.employeeId);
          if (!entry) {
            conflict(
              API_ERROR_CODES.PAYROLL_PAYMENT_INVALID,
              'One or more employees are not part of this payroll run.',
            );
          }
          if (entry.paymentStatus === 'PAID' && item.paymentStatus !== 'PAID') {
            conflict(
              API_ERROR_CODES.PAYROLL_PAYMENT_INVALID,
              'A payment that is already marked paid cannot be reverted.',
            );
          }
          if (item.paymentStatus === 'PAID' && (!item.paymentDate || !item.paymentReference)) {
            conflict(
              API_ERROR_CODES.PAYROLL_PAYMENT_INVALID,
              'Paid entries require both a payment date and reference.',
            );
          }
          await transaction.payrollRunEmployee.update({
            where: { id: entry.id },
            data: {
              paymentStatus: item.paymentStatus,
              paymentDate: item.paymentDate ? parseIsoDateUtc(item.paymentDate) : null,
              paymentReference: item.paymentReference ?? null,
              paymentNotes: item.paymentNotes ?? null,
            },
          });
          entry.paymentStatus = item.paymentStatus;
        }

        const allPaid = entries.every((entry) => entry.paymentStatus === 'PAID');
        if (allPaid) {
          await transaction.payrollRun.update({
            where: { id: runId },
            data: { status: 'PAID' },
          });
        }

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_PAYMENT_UPDATED,
          targetType: 'payroll_run',
          targetId: runId,
          metadata: {
            runNumber: run.runNumber,
            updates: input.payments.map((item) => ({
              employeeId: item.employeeId,
              paymentStatus: item.paymentStatus,
            })),
            runPaid: allPaid,
          },
        });

        return loadDetail(transaction, access.organizationId, runId);
      });
    },

    async createAdjustment(access, runId, employeeId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'APPROVED' && run.status !== 'PAID') {
          conflict(
            API_ERROR_CODES.PAYROLL_ADJUSTMENT_NOT_ALLOWED,
            'Adjustments can only be recorded on approved or paid payroll runs.',
          );
        }
        const entry = await transaction.payrollRunEmployee.findFirst({
          where: { organizationId: access.organizationId, runId, employeeId },
        });
        if (!entry) {
          notFound('Payroll employee record');
        }

        const roundedAmount = roundScaled(
          parseDecimalToScaled(input.amount),
          run.currencyPrecision,
          run.roundingMode,
        );
        if (roundedAmount === 0n) {
          conflict(
            API_ERROR_CODES.PAYROLL_PAYMENT_INVALID,
            'The adjustment amount is too small to record at the payroll currency precision.',
          );
        }
        const signed = (input.type === 'EARNING' ? 1n : -1n) * roundedAmount;
        const nextAdjustments = parseDecimalToScaled(String(entry.adjustmentsNet)) + signed;
        const nextAdjustmentsNumber = scaledToNumber(nextAdjustments, run.currencyPrecision);
        const adjustedNet = parseDecimalToScaled(String(entry.netPay)) + nextAdjustments;
        if (adjustedNet < 0n) {
          conflict(
            API_ERROR_CODES.PAYROLL_ADJUSTMENT_NOT_ALLOWED,
            "A deduction adjustment cannot reduce an employee's adjusted net pay below zero.",
          );
        }

        await transaction.payrollRunEmployee.update({
          where: { id: entry.id },
          data: { adjustmentsNet: String(nextAdjustmentsNumber) },
        });
        const adjustment = await transaction.payrollAdjustment.create({
          data: {
            organizationId: access.organizationId,
            runId,
            runEmployeeId: entry.id,
            employeeId,
            type: input.type,
            amount: String(scaledToNumber(roundedAmount, run.currencyPrecision)),
            reason: input.reason,
            createdById: access.userId,
          },
          include: adjustmentInclude,
        });
        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_ADJUSTMENT_CREATED,
          targetType: 'payroll_adjustment',
          targetId: adjustment.id,
          metadata: {
            runId,
            runNumber: run.runNumber,
            employeeId,
            type: input.type,
          },
        });
        return loadDetail(transaction, access.organizationId, runId);
      });
    },

    async reverseAdjustment(access, runId, adjustmentId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const run = await loadRunRecord(transaction, access.organizationId, runId);
        if (run.status !== 'APPROVED' && run.status !== 'PAID') {
          conflict(
            API_ERROR_CODES.PAYROLL_ADJUSTMENT_NOT_ALLOWED,
            'Adjustments can only be reversed on approved or paid payroll runs.',
          );
        }
        const original = await transaction.payrollAdjustment.findFirst({
          where: { id: adjustmentId, organizationId: access.organizationId, runId },
        });
        if (!original) {
          notFound('Payroll adjustment');
        }
        if (original.reversalOfAdjustmentId !== null) {
          conflict(
            API_ERROR_CODES.PAYROLL_ADJUSTMENT_REVERSAL_INVALID,
            'A reversal entry cannot itself be reversed. Create a new adjustment instead.',
          );
        }
        if (original.status === 'REVERSED') {
          conflict(
            API_ERROR_CODES.PAYROLL_ADJUSTMENT_ALREADY_REVERSED,
            'This adjustment has already been reversed.',
          );
        }

        const entry = await transaction.payrollRunEmployee.findFirst({
          where: { id: original.runEmployeeId, organizationId: access.organizationId },
        });
        if (!entry) {
          notFound('Payroll employee record');
        }

        const reversalType = original.type === 'EARNING' ? 'DEDUCTION' : 'EARNING';
        const reversalAmount = roundScaled(
          parseDecimalToScaled(String(original.amount)),
          run.currencyPrecision,
          run.roundingMode,
        );
        const signed = (reversalType === 'EARNING' ? 1n : -1n) * reversalAmount;
        const nextAdjustments = parseDecimalToScaled(String(entry.adjustmentsNet)) + signed;
        const adjustedNet = parseDecimalToScaled(String(entry.netPay)) + nextAdjustments;
        if (adjustedNet < 0n) {
          conflict(
            API_ERROR_CODES.PAYROLL_ADJUSTMENT_REVERSAL_INVALID,
            "Reversing this adjustment would reduce the employee's adjusted net pay below zero.",
          );
        }
        await transaction.payrollRunEmployee.update({
          where: { id: entry.id },
          data: {
            adjustmentsNet: String(scaledToNumber(nextAdjustments, run.currencyPrecision)),
          },
        });
        await transaction.payrollAdjustment.update({
          where: { id: original.id },
          data: { status: 'REVERSED' },
        });
        const reversal = await transaction.payrollAdjustment.create({
          data: {
            organizationId: access.organizationId,
            runId,
            runEmployeeId: original.runEmployeeId,
            employeeId: original.employeeId,
            type: reversalType,
            amount: String(scaledToNumber(reversalAmount, run.currencyPrecision)),
            reason: `Reversal: ${input.reason}`,
            reversalOfAdjustmentId: original.id,
            createdById: access.userId,
          },
          include: adjustmentInclude,
        });
        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_ADJUSTMENT_REVERSED,
          targetType: 'payroll_adjustment',
          targetId: reversal.id,
          metadata: {
            runId,
            runNumber: run.runNumber,
            employeeId: original.employeeId,
            originalAdjustmentId: original.id,
            reversalAdjustmentId: reversal.id,
          },
        });
        return loadDetail(transaction, access.organizationId, runId);
      });
    },
  };
}
