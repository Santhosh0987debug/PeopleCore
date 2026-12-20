import {
  API_ERROR_CODES,
  leaveCalculationSchema,
  type LeaveCalculation,
  type LeaveRequestCancelInput,
  type LeaveRequestCreateInput,
  type LeaveRequestDecisionInput,
  type LeaveRequestDetailData,
  type LeaveRequestListData,
  type LeaveRequestListQuery,
  type LeaveRequestPreviewData,
  type LeaveRequestPreviewInput,
  type LeaveSelfRequestListQuery,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { conflict, isUniqueConstraintError, lockOrganization, notFound } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import { findScheduleForEmployeeDate } from '../attendance/common.js';
import { formatIsoDateUtc, parseIsoDateUtc } from '../attendance/time.js';
import { roundDays } from './calculation.js';
import {
  leaveRequestInclude,
  loadAttendanceConflicts,
  loadLeaveEmployee,
  loadLinkedLeaveEmployee,
  pagination,
  selfAccessDenied,
  toLeaveRequest,
  type LeaveEmployeeRecord,
  type LeaveRequestRow,
} from './common.js';
import { prepareLeaveCalculation, type PreparedLeaveCalculation } from './context.js';
import { computeLeaveBalanceProjection, recomputeLeaveBalance } from './balance-service.js';

export interface LeaveRequestService {
  preview: (
    access: OrganizationAccess,
    input: LeaveRequestPreviewInput,
    options: { self: boolean },
  ) => Promise<LeaveRequestPreviewData>;
  create: (
    access: OrganizationAccess,
    input: LeaveRequestCreateInput,
    options: { self: boolean },
  ) => Promise<LeaveRequestDetailData>;
  submit: (
    access: OrganizationAccess,
    requestId: string,
    options: { self: boolean },
  ) => Promise<LeaveRequestDetailData>;
  approve: (
    access: OrganizationAccess,
    requestId: string,
    input: LeaveRequestDecisionInput,
  ) => Promise<LeaveRequestDetailData>;
  reject: (
    access: OrganizationAccess,
    requestId: string,
    input: LeaveRequestDecisionInput,
  ) => Promise<LeaveRequestDetailData>;
  cancel: (
    access: OrganizationAccess,
    requestId: string,
    input: LeaveRequestCancelInput,
    options: { self: boolean },
  ) => Promise<LeaveRequestDetailData>;
  approveCancellation: (
    access: OrganizationAccess,
    requestId: string,
    input: LeaveRequestDecisionInput,
  ) => Promise<LeaveRequestDetailData>;
  rejectCancellation: (
    access: OrganizationAccess,
    requestId: string,
    input: LeaveRequestDecisionInput,
  ) => Promise<LeaveRequestDetailData>;
  list: (access: OrganizationAccess, query: LeaveRequestListQuery) => Promise<LeaveRequestListData>;
  listSelf: (
    access: OrganizationAccess,
    query: LeaveSelfRequestListQuery,
  ) => Promise<LeaveRequestListData>;
  get: (access: OrganizationAccess, requestId: string) => Promise<LeaveRequestDetailData>;
  getSelf: (access: OrganizationAccess, requestId: string) => Promise<LeaveRequestDetailData>;
}

export interface LeaveRequestServiceOptions {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}

function parseCalculation(row: { calculation: Prisma.JsonValue }): LeaveCalculation {
  return leaveCalculationSchema.parse(row.calculation);
}

function requestOrderBy(
  query: Pick<LeaveRequestListQuery, 'sortBy' | 'sortDirection'>,
): Prisma.LeaveRequestOrderByWithRelationInput[] {
  const direction = query.sortDirection;

  switch (query.sortBy) {
    case 'startDate':
      return [{ startDate: direction }, { id: 'asc' }];
    case 'employeeName':
      return [
        { employee: { lastName: direction } },
        { employee: { firstName: direction } },
        { id: 'asc' },
      ];
    case 'status':
      return [{ status: direction }, { createdAt: 'desc' }, { id: 'asc' }];
    case 'submittedAt':
    default:
      return [{ submittedAt: direction }, { createdAt: direction }, { id: 'asc' }];
  }
}

function buildListWhere(
  access: OrganizationAccess,
  filters: {
    status?: LeaveRequestListQuery['status'];
    employeeId?: string | undefined;
    departmentId?: string | undefined;
    leaveTypeId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    search?: string | undefined;
  },
): Prisma.LeaveRequestWhereInput {
  const where: Prisma.LeaveRequestWhereInput = {
    organizationId: access.organizationId,
  };

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.employeeId) {
    where.employeeId = filters.employeeId;
  }

  if (filters.leaveTypeId) {
    where.leaveTypeId = filters.leaveTypeId;
  }

  if (filters.departmentId) {
    where.employee = { departmentId: filters.departmentId };
  }

  if (filters.from) {
    where.endDate = { gte: parseIsoDateUtc(filters.from) };
  }

  if (filters.to) {
    where.startDate = { lte: parseIsoDateUtc(filters.to) };
  }

  if (filters.search) {
    where.OR = [
      { employee: { firstName: { contains: filters.search, mode: 'insensitive' } } },
      { employee: { lastName: { contains: filters.search, mode: 'insensitive' } } },
      { employee: { employeeNumber: { contains: filters.search, mode: 'insensitive' } } },
      { leaveType: { name: { contains: filters.search, mode: 'insensitive' } } },
      { leaveType: { code: { contains: filters.search, mode: 'insensitive' } } },
      { reason: { contains: filters.search, mode: 'insensitive' } },
    ];
  }

  return where;
}

async function loadRequestRow(
  database: RbacDatabase,
  organizationId: string,
  requestId: string,
): Promise<LeaveRequestRow> {
  const row = await database.leaveRequest.findFirst({
    where: { id: requestId, organizationId },
    include: leaveRequestInclude,
  });

  if (!row) {
    notFound('Leave request');
  }

  return row;
}

async function detailFromRow(
  database: RbacDatabase,
  organizationId: string,
  row: LeaveRequestRow,
): Promise<LeaveRequestDetailData> {
  const conflicts = await loadAttendanceConflicts(database, organizationId, [
    { id: row.id, employeeId: row.employeeId, calculation: row.calculation },
  ]);

  return { request: toLeaveRequest(row, conflicts.get(row.id) ?? []) };
}

async function assertNoOverlap(
  database: RbacDatabase,
  input: {
    organizationId: string;
    employeeId: string;
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    isHalfDay: boolean;
    halfDayPeriod: 'MORNING' | 'AFTERNOON' | null;
    excludeRequestId?: string | undefined;
  },
): Promise<void> {
  const overlapping = await database.leaveRequest.findMany({
    where: {
      organizationId: input.organizationId,
      employeeId: input.employeeId,
      status: { in: ['PENDING', 'APPROVED'] },
      startDate: { lte: parseIsoDateUtc(input.endDate) },
      endDate: { gte: parseIsoDateUtc(input.startDate) },
      ...(input.excludeRequestId ? { id: { not: input.excludeRequestId } } : {}),
    },
    select: {
      id: true,
      leaveTypeId: true,
      startDate: true,
      endDate: true,
      isHalfDay: true,
      halfDayPeriod: true,
    },
  });

  const duplicate = overlapping.find(
    (request) =>
      request.leaveTypeId === input.leaveTypeId &&
      formatIsoDateUtc(request.startDate) === input.startDate &&
      formatIsoDateUtc(request.endDate) === input.endDate &&
      request.isHalfDay === input.isHalfDay &&
      (request.halfDayPeriod ?? null) === (input.halfDayPeriod ?? null),
  );

  if (duplicate) {
    conflict(
      API_ERROR_CODES.LEAVE_DUPLICATE_REQUEST,
      'An identical active leave request already exists for these dates.',
    );
  }

  if (overlapping.length > 0) {
    conflict(
      API_ERROR_CODES.LEAVE_OVERLAP,
      'This leave request overlaps another active leave request for the employee.',
    );
  }
}

async function assertSubmissionBalance(
  database: RbacDatabase,
  input: {
    organizationId: string;
    employeeId: string;
    leaveTypeId: string;
    leaveYear: string;
    totalDays: number;
    isPaid: boolean;
    allowNegativeBalance: boolean;
  },
): Promise<void> {
  if (!input.isPaid || input.allowNegativeBalance) {
    return;
  }

  const { projection } = await computeLeaveBalanceProjection(database, {
    organizationId: input.organizationId,
    employeeId: input.employeeId,
    leaveTypeId: input.leaveTypeId,
    leaveYear: input.leaveYear,
  });

  if (projection.remainingBalance < input.totalDays) {
    conflict(
      API_ERROR_CODES.LEAVE_INSUFFICIENT_BALANCE,
      `Only ${projection.remainingBalance} day(s) of this leave are available after pending requests.`,
    );
  }
}

async function insertUsageTransaction(
  transaction: Prisma.TransactionClient,
  input: {
    organizationId: string;
    actorUserId: string;
    requestId: string;
    employeeId: string;
    leaveTypeId: string;
    leaveYear: string;
    effectiveDate: string;
    totalDays: number;
    leaveTypeCode: string;
  },
): Promise<void> {
  const existing = await transaction.leaveBalanceTransaction.findFirst({
    where: {
      organizationId: input.organizationId,
      leaveRequestId: input.requestId,
      transactionType: 'LEAVE_USED',
    },
    select: { id: true },
  });

  if (existing) {
    conflict(
      API_ERROR_CODES.LEAVE_LEDGER_INVALID,
      'A leave usage ledger entry already exists for this request.',
    );
  }

  await transaction.leaveBalanceTransaction.create({
    data: {
      organizationId: input.organizationId,
      employeeId: input.employeeId,
      leaveTypeId: input.leaveTypeId,
      leaveRequestId: input.requestId,
      transactionType: 'LEAVE_USED',
      quantity: -input.totalDays,
      effectiveDate: parseIsoDateUtc(input.effectiveDate),
      leaveYear: input.leaveYear,
      reason: `Approved ${input.leaveTypeCode} leave`,
      actorUserId: input.actorUserId,
    },
  });
}

async function reverseUsageTransaction(
  transaction: Prisma.TransactionClient,
  input: {
    organizationId: string;
    actorUserId: string;
    requestId: string;
  },
): Promise<void> {
  const usage = await transaction.leaveBalanceTransaction.findFirst({
    where: {
      organizationId: input.organizationId,
      leaveRequestId: input.requestId,
      transactionType: 'LEAVE_USED',
    },
    select: {
      id: true,
      quantity: true,
      leaveYear: true,
      effectiveDate: true,
      employeeId: true,
      leaveTypeId: true,
    },
  });

  if (!usage) {
    conflict(
      API_ERROR_CODES.LEAVE_LEDGER_INVALID,
      'No approved leave usage was found to reverse for this request.',
    );
  }

  const existingReversal = await transaction.leaveBalanceTransaction.findFirst({
    where: {
      organizationId: input.organizationId,
      leaveRequestId: input.requestId,
      transactionType: 'LEAVE_REVERSAL',
    },
    select: { id: true },
  });

  if (existingReversal) {
    conflict(
      API_ERROR_CODES.LEAVE_LEDGER_INVALID,
      'The leave usage for this request has already been reversed.',
    );
  }

  await transaction.leaveBalanceTransaction.create({
    data: {
      organizationId: input.organizationId,
      employeeId: usage.employeeId,
      leaveTypeId: usage.leaveTypeId,
      leaveRequestId: input.requestId,
      transactionType: 'LEAVE_REVERSAL',
      quantity: Math.abs(Number(usage.quantity)),
      effectiveDate: usage.effectiveDate,
      leaveYear: usage.leaveYear,
      reason: 'Leave cancellation reversal',
      actorUserId: input.actorUserId,
      reversalOfTransactionId: usage.id,
    },
  });
}

async function syncLeaveAttendance(
  transaction: Prisma.TransactionClient,
  input: {
    organizationId: string;
    employeeId: string;
    requestId: string;
    leaveTypeName: string;
    workingDates: string[];
  },
): Promise<void> {
  if (input.workingDates.length === 0) {
    return;
  }

  const existing = await transaction.attendanceRecord.findMany({
    where: {
      organizationId: input.organizationId,
      employeeId: input.employeeId,
      attendanceDate: { in: input.workingDates.map((date) => parseIsoDateUtc(date)) },
    },
    select: { attendanceDate: true },
  });
  const occupied = new Set(existing.map((record) => formatIsoDateUtc(record.attendanceDate)));
  const rows: Prisma.AttendanceRecordCreateManyInput[] = [];

  for (const date of input.workingDates) {
    if (occupied.has(date)) {
      continue;
    }

    const schedule = await findScheduleForEmployeeDate(
      transaction,
      input.organizationId,
      input.employeeId,
      date,
    );

    rows.push({
      organizationId: input.organizationId,
      employeeId: input.employeeId,
      scheduleId: schedule?.id ?? null,
      leaveRequestId: input.requestId,
      attendanceDate: parseIsoDateUtc(date),
      checkInAt: null,
      checkOutAt: null,
      source: 'ADMIN',
      status: 'ON_LEAVE',
      workedMinutes: 0,
      breakMinutes: 0,
      lateMinutes: 0,
      notes: `Auto-created from approved ${input.leaveTypeName} leave.`,
    });
  }

  if (rows.length > 0) {
    // `skipDuplicates` keeps this safe if another writer creates the same
    // attendance day between the read above and this insert.
    await transaction.attendanceRecord.createMany({ data: rows, skipDuplicates: true });
  }
}

async function removeAutoLeaveAttendance(
  transaction: Prisma.TransactionClient,
  organizationId: string,
  requestId: string,
): Promise<void> {
  await transaction.attendanceRecord.deleteMany({
    where: {
      organizationId,
      leaveRequestId: requestId,
      source: 'ADMIN',
      status: 'ON_LEAVE',
      checkInAt: null,
      checkOutAt: null,
      workedMinutes: 0,
      breakMinutes: 0,
      lateMinutes: 0,
      corrections: { none: {} },
    },
  });
}

export function createLeaveRequestService({
  client,
  now = () => new Date(),
}: LeaveRequestServiceOptions): LeaveRequestService {
  async function resolveEmployee(
    database: RbacDatabase,
    access: OrganizationAccess,
    employeeId: string | undefined,
    self: boolean,
  ): Promise<LeaveEmployeeRecord> {
    if (self) {
      const linked = await loadLinkedLeaveEmployee(database, access);
      if (employeeId && employeeId !== linked.id) {
        selfAccessDenied();
      }
      return linked;
    }

    if (employeeId) {
      return loadLeaveEmployee(database, access.organizationId, employeeId);
    }

    return loadLinkedLeaveEmployee(database, access);
  }

  async function assertSelfOwnership(
    request: LeaveRequestRow,
    access: OrganizationAccess,
  ): Promise<void> {
    const linked = await loadLinkedLeaveEmployee(client, access);
    if (linked.id !== request.employeeId) {
      selfAccessDenied();
    }
  }

  async function assertNotSelfReview(
    transaction: Prisma.TransactionClient,
    access: OrganizationAccess,
    request: LeaveRequestRow,
  ): Promise<void> {
    const linked = await transaction.employee.findFirst({
      where: { organizationId: access.organizationId, userId: access.userId },
      select: { id: true },
    });

    if (linked?.id === request.employeeId) {
      conflict(
        API_ERROR_CODES.LEAVE_SELF_APPROVAL,
        'You cannot approve or review your own leave request.',
      );
    }
  }

  function autoApprovedStatus(prepared: PreparedLeaveCalculation): 'PENDING' | 'APPROVED' {
    return prepared.leaveType.requiresApproval ? 'PENDING' : 'APPROVED';
  }

  async function finalizeAutoApproval(
    transaction: Prisma.TransactionClient,
    access: OrganizationAccess,
    prepared: PreparedLeaveCalculation,
    requestId: string,
    employeeId: string,
    nowDate: Date,
  ): Promise<void> {
    await insertUsageTransaction(transaction, {
      organizationId: access.organizationId,
      actorUserId: access.userId,
      requestId,
      employeeId,
      leaveTypeId: prepared.leaveType.id,
      leaveYear: prepared.calculation.leaveYear,
      effectiveDate:
        prepared.calculation.workingDates[0] ??
        prepared.assignment.effectiveFrom.toISOString().slice(0, 10),
      totalDays: prepared.calculation.totalDays,
      leaveTypeCode: prepared.leaveType.code,
    });

    await recomputeLeaveBalance(transaction, {
      organizationId: access.organizationId,
      employeeId,
      leaveTypeId: prepared.leaveType.id,
      leaveYear: prepared.calculation.leaveYear,
    });

    await syncLeaveAttendance(transaction, {
      organizationId: access.organizationId,
      employeeId,
      requestId,
      leaveTypeName: prepared.leaveType.name,
      workingDates: prepared.calculation.workingDates,
    });

    await recordAuditEvent(transaction, {
      organizationId: access.organizationId,
      actorUserId: access.userId,
      action: AUDIT_ACTIONS.LEAVE_REQUEST_APPROVED,
      targetType: 'leave_request',
      targetId: requestId,
      metadata: {
        employeeId,
        leaveTypeId: prepared.leaveType.id,
        leaveYear: prepared.calculation.leaveYear,
        totalDays: prepared.calculation.totalDays,
        autoApproved: true,
        approvedAt: nowDate.toISOString(),
      },
    });
  }

  return {
    async preview(access, input, options) {
      const employee = await resolveEmployee(client, access, input.employeeId, options.self);
      const prepared = await prepareLeaveCalculation(client, access.organizationId, employee, {
        leaveTypeId: input.leaveTypeId,
        startDate: input.startDate,
        endDate: input.endDate,
        isHalfDay: input.isHalfDay,
        halfDayPeriod: input.halfDayPeriod,
      });
      const { projection, hasActivity } = await computeLeaveBalanceProjection(client, {
        organizationId: access.organizationId,
        employeeId: employee.id,
        leaveTypeId: prepared.leaveType.id,
        leaveYear: prepared.calculation.leaveYear,
      });
      const balanceRow = await client.leaveBalance.findUnique({
        where: {
          organizationId_employeeId_leaveTypeId_leaveYear: {
            organizationId: access.organizationId,
            employeeId: employee.id,
            leaveTypeId: prepared.leaveType.id,
            leaveYear: prepared.calculation.leaveYear,
          },
        },
        select: { id: true },
      });
      const projectedBalance = roundDays(
        projection.remainingBalance - prepared.calculation.totalDays,
      );
      const allowNegative = prepared.policy.allowNegativeBalance;
      const sufficientBalance =
        !prepared.leaveType.isPaid || allowNegative || projectedBalance >= 0;
      const warnings: string[] = [];

      if (!prepared.leaveType.isPaid) {
        warnings.push('This leave type is unpaid.');
      }

      if (!sufficientBalance) {
        warnings.push(
          `This request exceeds the remaining balance by ${Math.abs(projectedBalance)} day(s).`,
        );
      }

      if (allowNegative && projectedBalance < 0) {
        warnings.push('This policy allows the balance to go negative.');
      }

      if (input.isHalfDay) {
        warnings.push('Half-day request: the total is 0.5 day.');
      }

      if (prepared.calculation.excludedDates.length > 0) {
        warnings.push(
          `${prepared.calculation.excludedDates.length} holiday or weekly-off day(s) were excluded from the total.`,
        );
      }

      return {
        leaveType: prepared.calculation.leaveType,
        calculation: prepared.calculation,
        balance:
          balanceRow || hasActivity
            ? {
                availableBalance: projection.availableBalance,
                pendingBalance: projection.pendingBalance,
                remainingBalance: projection.remainingBalance,
              }
            : null,
        projectedBalance,
        sufficientBalance,
        requiresApproval: prepared.leaveType.requiresApproval,
        warnings,
      };
    },

    async create(access, input, options) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const employee = await resolveEmployee(
            transaction,
            access,
            input.employeeId,
            options.self,
          );
          const prepared = await prepareLeaveCalculation(
            transaction,
            access.organizationId,
            employee,
            {
              leaveTypeId: input.leaveTypeId,
              startDate: input.startDate,
              endDate: input.endDate,
              isHalfDay: input.isHalfDay,
              halfDayPeriod: input.halfDayPeriod,
            },
          );
          const nowDate = now();
          let status: 'DRAFT' | 'PENDING' | 'APPROVED' = 'DRAFT';

          if (input.submitNow) {
            await assertNoOverlap(transaction, {
              organizationId: access.organizationId,
              employeeId: employee.id,
              leaveTypeId: prepared.leaveType.id,
              startDate: input.startDate,
              endDate: input.endDate,
              isHalfDay: input.isHalfDay,
              halfDayPeriod: input.halfDayPeriod ?? null,
            });
            await assertSubmissionBalance(transaction, {
              organizationId: access.organizationId,
              employeeId: employee.id,
              leaveTypeId: prepared.leaveType.id,
              leaveYear: prepared.calculation.leaveYear,
              totalDays: prepared.calculation.totalDays,
              isPaid: prepared.leaveType.isPaid,
              allowNegativeBalance: prepared.policy.allowNegativeBalance,
            });
            status = autoApprovedStatus(prepared);
          }

          const created = await transaction.leaveRequest.create({
            data: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              leaveTypeId: prepared.leaveType.id,
              leavePolicyId: prepared.policy.id,
              startDate: parseIsoDateUtc(input.startDate),
              endDate: parseIsoDateUtc(input.endDate),
              totalDays: prepared.calculation.totalDays,
              isHalfDay: input.isHalfDay,
              halfDayPeriod: input.isHalfDay ? (input.halfDayPeriod ?? null) : null,
              reason: input.reason,
              status,
              calculation: prepared.calculation,
              createdById: access.userId,
              submittedById: input.submitNow ? access.userId : null,
              submittedAt: input.submitNow ? nowDate : null,
              reviewedAt: status === 'APPROVED' ? nowDate : null,
              reviewNote:
                status === 'APPROVED' ? 'Auto-approved by leave type configuration.' : null,
            },
            include: leaveRequestInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_REQUEST_CREATED,
            targetType: 'leave_request',
            targetId: created.id,
            metadata: {
              employeeId: employee.id,
              leaveTypeId: prepared.leaveType.id,
              leaveYear: prepared.calculation.leaveYear,
              totalDays: prepared.calculation.totalDays,
              startDate: input.startDate,
              endDate: input.endDate,
              submitNow: input.submitNow,
            },
          });

          if (input.submitNow) {
            await recordAuditEvent(transaction, {
              organizationId: access.organizationId,
              actorUserId: access.userId,
              action: AUDIT_ACTIONS.LEAVE_REQUEST_SUBMITTED,
              targetType: 'leave_request',
              targetId: created.id,
              metadata: {
                employeeId: employee.id,
                leaveTypeId: prepared.leaveType.id,
                leaveYear: prepared.calculation.leaveYear,
                totalDays: prepared.calculation.totalDays,
                status,
              },
            });
          }

          if (status === 'APPROVED') {
            await finalizeAutoApproval(
              transaction,
              access,
              prepared,
              created.id,
              employee.id,
              nowDate,
            );
          } else if (status === 'PENDING') {
            await recomputeLeaveBalance(transaction, {
              organizationId: access.organizationId,
              employeeId: employee.id,
              leaveTypeId: prepared.leaveType.id,
              leaveYear: prepared.calculation.leaveYear,
            });
          }

          return detailFromRow(transaction, access.organizationId, created);
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'leave_requests_active_duplicate')) {
          conflict(
            API_ERROR_CODES.LEAVE_DUPLICATE_REQUEST,
            'An identical active leave request already exists for these dates.',
          );
        }

        if (isUniqueConstraintError(error, 'transactionType')) {
          conflict(
            API_ERROR_CODES.LEAVE_LEDGER_INVALID,
            'Leave usage has already been recorded for this request.',
          );
        }

        throw error;
      }
    },

    async submit(access, requestId, options) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const existing = await loadRequestRow(transaction, access.organizationId, requestId);

          if (options.self) {
            const linked = await loadLinkedLeaveEmployee(transaction, access);
            if (linked.id !== existing.employeeId) {
              selfAccessDenied();
            }
          }

          if (existing.status !== 'DRAFT') {
            conflict(
              API_ERROR_CODES.LEAVE_REQUEST_NOT_DRAFT,
              'Only draft leave requests can be submitted.',
            );
          }

          const employee = await loadLeaveEmployee(
            transaction,
            access.organizationId,
            existing.employeeId,
          );
          const prepared = await prepareLeaveCalculation(
            transaction,
            access.organizationId,
            employee,
            {
              leaveTypeId: existing.leaveTypeId,
              startDate: formatIsoDateUtc(existing.startDate),
              endDate: formatIsoDateUtc(existing.endDate),
              isHalfDay: existing.isHalfDay,
              halfDayPeriod: existing.halfDayPeriod,
            },
          );

          await assertNoOverlap(transaction, {
            organizationId: access.organizationId,
            employeeId: employee.id,
            leaveTypeId: prepared.leaveType.id,
            startDate: formatIsoDateUtc(existing.startDate),
            endDate: formatIsoDateUtc(existing.endDate),
            isHalfDay: existing.isHalfDay,
            halfDayPeriod: existing.halfDayPeriod,
            excludeRequestId: existing.id,
          });
          await assertSubmissionBalance(transaction, {
            organizationId: access.organizationId,
            employeeId: employee.id,
            leaveTypeId: prepared.leaveType.id,
            leaveYear: prepared.calculation.leaveYear,
            totalDays: prepared.calculation.totalDays,
            isPaid: prepared.leaveType.isPaid,
            allowNegativeBalance: prepared.policy.allowNegativeBalance,
          });

          const nowDate = now();
          const status = autoApprovedStatus(prepared);

          const updated = await transaction.leaveRequest.update({
            where: { id: existing.id },
            data: {
              leavePolicyId: prepared.policy.id,
              totalDays: prepared.calculation.totalDays,
              calculation: prepared.calculation,
              status,
              submittedById: access.userId,
              submittedAt: nowDate,
              reviewedAt: status === 'APPROVED' ? nowDate : null,
              reviewNote:
                status === 'APPROVED' ? 'Auto-approved by leave type configuration.' : null,
            },
            include: leaveRequestInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_REQUEST_SUBMITTED,
            targetType: 'leave_request',
            targetId: updated.id,
            metadata: {
              employeeId: employee.id,
              leaveTypeId: prepared.leaveType.id,
              leaveYear: prepared.calculation.leaveYear,
              totalDays: prepared.calculation.totalDays,
              status,
            },
          });

          if (status === 'APPROVED') {
            await finalizeAutoApproval(
              transaction,
              access,
              prepared,
              updated.id,
              employee.id,
              nowDate,
            );
          } else {
            await recomputeLeaveBalance(transaction, {
              organizationId: access.organizationId,
              employeeId: employee.id,
              leaveTypeId: prepared.leaveType.id,
              leaveYear: prepared.calculation.leaveYear,
            });
          }

          return detailFromRow(transaction, access.organizationId, updated);
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'leave_requests_active_duplicate')) {
          conflict(
            API_ERROR_CODES.LEAVE_DUPLICATE_REQUEST,
            'An identical active leave request already exists for these dates.',
          );
        }

        throw error;
      }
    },

    async approve(access, requestId, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const existing = await loadRequestRow(transaction, access.organizationId, requestId);

          if (existing.status !== 'PENDING') {
            conflict(
              API_ERROR_CODES.LEAVE_REQUEST_NOT_PENDING,
              'Only pending leave requests can be approved.',
            );
          }

          await assertNotSelfReview(transaction, access, existing);

          const calculation = parseCalculation(existing);
          const isPaid = calculation.leaveType.isPaid;
          const allowNegative = calculation.policy?.allowNegativeBalance ?? false;
          const { projection } = await computeLeaveBalanceProjection(transaction, {
            organizationId: access.organizationId,
            employeeId: existing.employeeId,
            leaveTypeId: existing.leaveTypeId,
            leaveYear: calculation.leaveYear,
          });

          if (isPaid && !allowNegative && projection.availableBalance < calculation.totalDays) {
            conflict(
              API_ERROR_CODES.LEAVE_INSUFFICIENT_BALANCE,
              `Only ${projection.availableBalance} day(s) of this leave are available to approve.`,
            );
          }

          const nowDate = now();
          const updated = await transaction.leaveRequest.update({
            where: { id: existing.id },
            data: {
              status: 'APPROVED',
              reviewedById: access.userId,
              reviewedAt: nowDate,
              reviewNote: input.reviewNote ?? null,
            },
            include: leaveRequestInclude,
          });

          await insertUsageTransaction(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            requestId: updated.id,
            employeeId: updated.employeeId,
            leaveTypeId: updated.leaveTypeId,
            leaveYear: calculation.leaveYear,
            effectiveDate: calculation.workingDates[0] ?? formatIsoDateUtc(updated.startDate),
            totalDays: calculation.totalDays,
            leaveTypeCode: updated.leaveType.code,
          });

          await recomputeLeaveBalance(transaction, {
            organizationId: access.organizationId,
            employeeId: updated.employeeId,
            leaveTypeId: updated.leaveTypeId,
            leaveYear: calculation.leaveYear,
          });

          await syncLeaveAttendance(transaction, {
            organizationId: access.organizationId,
            employeeId: updated.employeeId,
            requestId: updated.id,
            leaveTypeName: updated.leaveType.name,
            workingDates: calculation.workingDates,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_REQUEST_APPROVED,
            targetType: 'leave_request',
            targetId: updated.id,
            metadata: {
              employeeId: updated.employeeId,
              leaveTypeId: updated.leaveTypeId,
              leaveYear: calculation.leaveYear,
              totalDays: calculation.totalDays,
              autoApproved: false,
              approvedAt: nowDate.toISOString(),
            },
          });

          return detailFromRow(transaction, access.organizationId, updated);
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'transactionType')) {
          conflict(
            API_ERROR_CODES.LEAVE_LEDGER_INVALID,
            'Leave usage has already been recorded for this request.',
          );
        }

        throw error;
      }
    },

    async reject(access, requestId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);

        const existing = await loadRequestRow(transaction, access.organizationId, requestId);

        if (existing.status !== 'PENDING') {
          conflict(
            API_ERROR_CODES.LEAVE_REQUEST_NOT_PENDING,
            'Only pending leave requests can be rejected.',
          );
        }

        const nowDate = now();
        const updated = await transaction.leaveRequest.update({
          where: { id: existing.id },
          data: {
            status: 'REJECTED',
            reviewedById: access.userId,
            reviewedAt: nowDate,
            reviewNote: input.reviewNote ?? null,
          },
          include: leaveRequestInclude,
        });

        const calculation = parseCalculation(updated);

        await recomputeLeaveBalance(transaction, {
          organizationId: access.organizationId,
          employeeId: updated.employeeId,
          leaveTypeId: updated.leaveTypeId,
          leaveYear: calculation.leaveYear,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.LEAVE_REQUEST_REJECTED,
          targetType: 'leave_request',
          targetId: updated.id,
          metadata: {
            employeeId: updated.employeeId,
            leaveTypeId: updated.leaveTypeId,
            leaveYear: calculation.leaveYear,
            totalDays: calculation.totalDays,
            rejectedAt: nowDate.toISOString(),
          },
        });

        return detailFromRow(transaction, access.organizationId, updated);
      });
    },

    async cancel(access, requestId, input, options) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const existing = await loadRequestRow(transaction, access.organizationId, requestId);

          if (options.self) {
            const linked = await loadLinkedLeaveEmployee(transaction, access);
            if (linked.id !== existing.employeeId) {
              selfAccessDenied();
            }
          }

          const calculation = parseCalculation(existing);
          const nowDate = now();

          if (existing.status === 'DRAFT' || existing.status === 'PENDING') {
            const previousStatus = existing.status;
            const updated = await transaction.leaveRequest.update({
              where: { id: existing.id },
              data: {
                status: 'CANCELLED',
                cancelledAt: nowDate,
                cancellationReason: input.reason,
              },
              include: leaveRequestInclude,
            });

            if (previousStatus === 'PENDING') {
              await recomputeLeaveBalance(transaction, {
                organizationId: access.organizationId,
                employeeId: updated.employeeId,
                leaveTypeId: updated.leaveTypeId,
                leaveYear: calculation.leaveYear,
              });
            }

            await recordAuditEvent(transaction, {
              organizationId: access.organizationId,
              actorUserId: access.userId,
              action: AUDIT_ACTIONS.LEAVE_REQUEST_CANCELLED,
              targetType: 'leave_request',
              targetId: updated.id,
              metadata: {
                employeeId: updated.employeeId,
                leaveTypeId: updated.leaveTypeId,
                leaveYear: calculation.leaveYear,
                totalDays: calculation.totalDays,
                previousStatus,
                direct: true,
                cancelledAt: nowDate.toISOString(),
              },
            });

            return detailFromRow(transaction, access.organizationId, updated);
          }

          if (existing.status !== 'APPROVED') {
            conflict(
              API_ERROR_CODES.LEAVE_REQUEST_NOT_CANCELLABLE,
              'This leave request can no longer be cancelled.',
            );
          }

          const requiresCancellationApproval =
            calculation.policy?.requiresCancellationApproval ?? true;

          if (requiresCancellationApproval) {
            if (existing.cancellationStatus === 'PENDING') {
              conflict(
                API_ERROR_CODES.LEAVE_REQUEST_NOT_CANCELLABLE,
                'A cancellation request is already pending for this leave.',
              );
            }

            const updated = await transaction.leaveRequest.update({
              where: { id: existing.id },
              data: {
                cancellationStatus: 'PENDING',
                cancellationReason: input.reason,
                cancellationRequestedAt: nowDate,
                cancellationRequestedById: access.userId,
                cancellationReviewedAt: null,
                cancellationReviewedById: null,
                cancellationReviewNote: null,
              },
              include: leaveRequestInclude,
            });

            await recordAuditEvent(transaction, {
              organizationId: access.organizationId,
              actorUserId: access.userId,
              action: AUDIT_ACTIONS.LEAVE_CANCELLATION_REQUESTED,
              targetType: 'leave_request',
              targetId: updated.id,
              metadata: {
                employeeId: updated.employeeId,
                leaveTypeId: updated.leaveTypeId,
                leaveYear: calculation.leaveYear,
                totalDays: calculation.totalDays,
                requestedAt: nowDate.toISOString(),
              },
            });

            return detailFromRow(transaction, access.organizationId, updated);
          }

          const updated = await transaction.leaveRequest.update({
            where: { id: existing.id },
            data: {
              status: 'CANCELLED',
              cancelledAt: nowDate,
              cancellationStatus: 'APPROVED',
              cancellationReason: input.reason,
              cancellationRequestedAt: nowDate,
              cancellationRequestedById: access.userId,
              cancellationReviewedAt: nowDate,
              cancellationReviewedById: access.userId,
              cancellationReviewNote:
                'Cancellation does not require approval under the assigned policy.',
            },
            include: leaveRequestInclude,
          });

          await reverseUsageTransaction(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            requestId: updated.id,
          });
          await removeAutoLeaveAttendance(transaction, access.organizationId, updated.id);
          await recomputeLeaveBalance(transaction, {
            organizationId: access.organizationId,
            employeeId: updated.employeeId,
            leaveTypeId: updated.leaveTypeId,
            leaveYear: calculation.leaveYear,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_REQUEST_CANCELLED,
            targetType: 'leave_request',
            targetId: updated.id,
            metadata: {
              employeeId: updated.employeeId,
              leaveTypeId: updated.leaveTypeId,
              leaveYear: calculation.leaveYear,
              totalDays: calculation.totalDays,
              previousStatus: 'APPROVED',
              direct: true,
              cancelledAt: nowDate.toISOString(),
            },
          });

          return detailFromRow(transaction, access.organizationId, updated);
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'transactionType')) {
          conflict(
            API_ERROR_CODES.LEAVE_LEDGER_INVALID,
            'The leave usage for this request has already been reversed.',
          );
        }

        throw error;
      }
    },

    async approveCancellation(access, requestId, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const existing = await loadRequestRow(transaction, access.organizationId, requestId);

          if (existing.status !== 'APPROVED' || existing.cancellationStatus !== 'PENDING') {
            conflict(
              API_ERROR_CODES.LEAVE_CANCELLATION_NOT_PENDING,
              'There is no pending cancellation request for this leave.',
            );
          }

          await assertNotSelfReview(transaction, access, existing);

          const calculation = parseCalculation(existing);
          const nowDate = now();
          const updated = await transaction.leaveRequest.update({
            where: { id: existing.id },
            data: {
              status: 'CANCELLED',
              cancelledAt: nowDate,
              cancellationStatus: 'APPROVED',
              cancellationReviewedAt: nowDate,
              cancellationReviewedById: access.userId,
              cancellationReviewNote: input.reviewNote ?? null,
            },
            include: leaveRequestInclude,
          });

          await reverseUsageTransaction(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            requestId: updated.id,
          });
          await removeAutoLeaveAttendance(transaction, access.organizationId, updated.id);
          await recomputeLeaveBalance(transaction, {
            organizationId: access.organizationId,
            employeeId: updated.employeeId,
            leaveTypeId: updated.leaveTypeId,
            leaveYear: calculation.leaveYear,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_CANCELLATION_APPROVED,
            targetType: 'leave_request',
            targetId: updated.id,
            metadata: {
              employeeId: updated.employeeId,
              leaveTypeId: updated.leaveTypeId,
              leaveYear: calculation.leaveYear,
              totalDays: calculation.totalDays,
              approvedAt: nowDate.toISOString(),
            },
          });

          return detailFromRow(transaction, access.organizationId, updated);
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'transactionType')) {
          conflict(
            API_ERROR_CODES.LEAVE_LEDGER_INVALID,
            'The leave usage for this request has already been reversed.',
          );
        }

        throw error;
      }
    },

    async rejectCancellation(access, requestId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);

        const existing = await loadRequestRow(transaction, access.organizationId, requestId);

        if (existing.status !== 'APPROVED' || existing.cancellationStatus !== 'PENDING') {
          conflict(
            API_ERROR_CODES.LEAVE_CANCELLATION_NOT_PENDING,
            'There is no pending cancellation request for this leave.',
          );
        }

        await assertNotSelfReview(transaction, access, existing);

        const nowDate = now();
        const updated = await transaction.leaveRequest.update({
          where: { id: existing.id },
          data: {
            cancellationStatus: 'REJECTED',
            cancellationReviewedAt: nowDate,
            cancellationReviewedById: access.userId,
            cancellationReviewNote: input.reviewNote ?? null,
          },
          include: leaveRequestInclude,
        });

        const calculation = parseCalculation(updated);

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.LEAVE_CANCELLATION_REJECTED,
          targetType: 'leave_request',
          targetId: updated.id,
          metadata: {
            employeeId: updated.employeeId,
            leaveTypeId: updated.leaveTypeId,
            leaveYear: calculation.leaveYear,
            reviewedAt: nowDate.toISOString(),
          },
        });

        return detailFromRow(transaction, access.organizationId, updated);
      });
    },

    async list(access, query) {
      const where = buildListWhere(access, query);
      const offset = (query.page - 1) * query.pageSize;
      const [total, rows] = await Promise.all([
        client.leaveRequest.count({ where }),
        client.leaveRequest.findMany({
          where,
          include: leaveRequestInclude,
          orderBy: requestOrderBy(query),
          skip: offset,
          take: query.pageSize,
        }),
      ]);
      const conflicts = await loadAttendanceConflicts(
        client,
        access.organizationId,
        rows.map((row) => ({
          id: row.id,
          employeeId: row.employeeId,
          calculation: row.calculation,
        })),
      );

      return {
        requests: rows.map((row) => toLeaveRequest(row, conflicts.get(row.id) ?? [])),
        pagination: pagination(query.page, query.pageSize, total),
      };
    },

    async listSelf(access, query) {
      const employee = await loadLinkedLeaveEmployee(client, access);
      const where: Prisma.LeaveRequestWhereInput = {
        organizationId: access.organizationId,
        employeeId: employee.id,
        ...(query.status ? { status: query.status } : {}),
        ...(query.leaveTypeId ? { leaveTypeId: query.leaveTypeId } : {}),
      };
      const offset = (query.page - 1) * query.pageSize;
      const [total, rows] = await Promise.all([
        client.leaveRequest.count({ where }),
        client.leaveRequest.findMany({
          where,
          include: leaveRequestInclude,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: offset,
          take: query.pageSize,
        }),
      ]);
      const conflicts = await loadAttendanceConflicts(
        client,
        access.organizationId,
        rows.map((row) => ({
          id: row.id,
          employeeId: row.employeeId,
          calculation: row.calculation,
        })),
      );

      return {
        requests: rows.map((row) => toLeaveRequest(row, conflicts.get(row.id) ?? [])),
        pagination: pagination(query.page, query.pageSize, total),
      };
    },

    async get(access, requestId) {
      const row = await loadRequestRow(client, access.organizationId, requestId);
      return detailFromRow(client, access.organizationId, row);
    },

    async getSelf(access, requestId) {
      const row = await loadRequestRow(client, access.organizationId, requestId);
      await assertSelfOwnership(row, access);
      return detailFromRow(client, access.organizationId, row);
    },
  };
}

// Exported for report and test helpers that need the same overlap semantics.
export async function loadLeaveRequestForEmployee(
  database: RbacDatabase,
  organizationId: string,
  requestId: string,
): Promise<LeaveRequestRow> {
  return loadRequestRow(database, organizationId, requestId);
}
