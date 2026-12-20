import {
  API_ERROR_CODES,
  type LeaveBalanceAdjustmentData,
  type LeaveBalanceAdjustmentInput,
  type LeaveBalanceListData,
  type LeaveBalanceQuery,
  type LeaveBalanceTransactionListData,
  type LeaveBalanceTransactionQuery,
} from '@peoplecore/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { conflict, isUniqueConstraintError, lockOrganization } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import { isoDateInTimeZone, parseIsoDateUtc } from '../attendance/time.js';
import { currentLeaveYearRange, leaveYearForDate, roundDays } from './calculation.js';
import {
  leaveBalanceInclude,
  leaveBalanceTransactionInclude,
  loadLeaveEmployee,
  loadLinkedLeaveEmployee,
  pagination,
  toLeaveBalance,
  toLeaveBalanceTransaction,
  toLeaveEmployee,
  toLeavePolicyAssignment,
  leavePolicyAssignmentInclude,
  type LeaveBalanceRow,
} from './common.js';
import { findLeaveTypeRow, resolvePolicyAssignmentForDate } from './context.js';

export interface LeaveBalanceProjection {
  openingBalance: number;
  grantedBalance: number;
  adjustedBalance: number;
  usedBalance: number;
  availableBalance: number;
  pendingBalance: number;
  remainingBalance: number;
}

export interface LeaveBalanceService {
  getEmployeeBalances: (
    access: OrganizationAccess,
    employeeId: string,
    query: LeaveBalanceQuery,
  ) => Promise<LeaveBalanceListData>;
  getSelfBalances: (
    access: OrganizationAccess,
    query: LeaveBalanceQuery,
  ) => Promise<LeaveBalanceListData>;
  listEmployeeTransactions: (
    access: OrganizationAccess,
    employeeId: string,
    query: LeaveBalanceTransactionQuery,
  ) => Promise<LeaveBalanceTransactionListData>;
  listSelfTransactions: (
    access: OrganizationAccess,
    query: LeaveBalanceTransactionQuery,
  ) => Promise<LeaveBalanceTransactionListData>;
  adjust: (
    access: OrganizationAccess,
    input: LeaveBalanceAdjustmentInput,
  ) => Promise<LeaveBalanceAdjustmentData>;
}

export interface LeaveBalanceServiceOptions {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}

/**
 * Recompute the balance projection from immutable ledger rows plus pending
 * requests. `grantedBalance` intentionally folds CARRY_FORWARD credits into
 * total granted days; the ledger keeps the original transaction types.
 */
export async function computeLeaveBalanceProjection(
  database: RbacDatabase,
  keys: {
    organizationId: string;
    employeeId: string;
    leaveTypeId: string;
    leaveYear: string;
  },
): Promise<{ projection: LeaveBalanceProjection; hasActivity: boolean }> {
  const [grouped, pendingRequests] = await Promise.all([
    database.leaveBalanceTransaction.groupBy({
      by: ['transactionType'],
      where: {
        organizationId: keys.organizationId,
        employeeId: keys.employeeId,
        leaveTypeId: keys.leaveTypeId,
        leaveYear: keys.leaveYear,
      },
      _sum: { quantity: true },
    }),
    database.leaveRequest.findMany({
      where: {
        organizationId: keys.organizationId,
        employeeId: keys.employeeId,
        leaveTypeId: keys.leaveTypeId,
        status: 'PENDING',
      },
      select: { totalDays: true, calculation: true },
    }),
  ]);

  const sums = new Map<string, number>();

  for (const row of grouped) {
    sums.set(row.transactionType, Number(row._sum.quantity ?? 0));
  }

  const opening = sums.get('OPENING') ?? 0;
  const grants = sums.get('GRANT') ?? 0;
  const carryForward = sums.get('CARRY_FORWARD') ?? 0;
  const adjustments = sums.get('ADJUSTMENT') ?? 0;
  const usedRaw = (sums.get('LEAVE_USED') ?? 0) + (sums.get('LEAVE_REVERSAL') ?? 0);

  const pending = pendingRequests
    .filter((request) => {
      const calculation = request.calculation as { leaveYear?: string } | null;
      return calculation?.leaveYear === keys.leaveYear;
    })
    .reduce((total, request) => total + Number(request.totalDays), 0);

  const granted = grants + carryForward;
  const used = -usedRaw;
  const available = opening + granted + adjustments - used;

  const projection: LeaveBalanceProjection = {
    openingBalance: roundDays(opening),
    grantedBalance: roundDays(granted),
    adjustedBalance: roundDays(adjustments),
    usedBalance: roundDays(used),
    availableBalance: roundDays(available),
    pendingBalance: roundDays(pending),
    remainingBalance: roundDays(available - pending),
  };

  return {
    projection,
    hasActivity: grouped.length > 0 || pending > 0,
  };
}

export async function recomputeLeaveBalance(
  database: RbacDatabase,
  keys: {
    organizationId: string;
    employeeId: string;
    leaveTypeId: string;
    leaveYear: string;
  },
): Promise<{ projection: LeaveBalanceProjection; row: LeaveBalanceRow }> {
  const { projection } = await computeLeaveBalanceProjection(database, keys);
  const { remainingBalance: _remainingBalance, ...storedProjection } = projection;

  const row = await database.leaveBalance.upsert({
    where: {
      organizationId_employeeId_leaveTypeId_leaveYear: {
        organizationId: keys.organizationId,
        employeeId: keys.employeeId,
        leaveTypeId: keys.leaveTypeId,
        leaveYear: keys.leaveYear,
      },
    },
    create: {
      organizationId: keys.organizationId,
      employeeId: keys.employeeId,
      leaveTypeId: keys.leaveTypeId,
      leaveYear: keys.leaveYear,
      ...storedProjection,
    },
    update: storedProjection,
    include: leaveBalanceInclude,
  });

  return { projection, row };
}

export function createLeaveBalanceService({
  client,
  now = () => new Date(),
}: LeaveBalanceServiceOptions): LeaveBalanceService {
  async function resolveDefaultLeaveYear(
    database: RbacDatabase,
    access: OrganizationAccess,
    employeeId: string,
  ): Promise<string> {
    const todayIso = isoDateInTimeZone(now(), access.organization.timezone);
    const assignment = await database.leavePolicyAssignment.findFirst({
      where: {
        organizationId: access.organizationId,
        employeeId,
        effectiveFrom: { lte: parseIsoDateUtc(todayIso) },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: parseIsoDateUtc(todayIso) } }],
      },
      include: { leavePolicy: { select: { leaveYearStartMonth: true } } },
      orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    });

    const startMonth = assignment?.leavePolicy.leaveYearStartMonth ?? 1;
    return currentLeaveYearRange(now(), access.organization.timezone, startMonth).label;
  }

  async function loadBalances(
    database: RbacDatabase,
    access: OrganizationAccess,
    employeeId: string,
    leaveYear: string,
  ): Promise<LeaveBalanceListData> {
    const employee = await loadLeaveEmployee(database, access.organizationId, employeeId);
    const [balances, assignments] = await Promise.all([
      database.leaveBalance.findMany({
        where: { organizationId: access.organizationId, employeeId, leaveYear },
        include: leaveBalanceInclude,
        orderBy: [{ leaveType: { name: 'asc' } }, { id: 'asc' }],
      }),
      database.leavePolicyAssignment.findMany({
        where: { organizationId: access.organizationId, employeeId },
        include: leavePolicyAssignmentInclude,
        orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    return {
      employee: toLeaveEmployee(employee),
      leaveYear,
      balances: balances.map(toLeaveBalance),
      assignments: assignments.map(toLeavePolicyAssignment),
    };
  }

  async function loadTransactions(
    database: RbacDatabase,
    access: OrganizationAccess,
    employeeId: string,
    query: LeaveBalanceTransactionQuery,
  ): Promise<LeaveBalanceTransactionListData> {
    await loadLeaveEmployee(database, access.organizationId, employeeId);
    const leaveYear =
      query.leaveYear ?? (await resolveDefaultLeaveYear(database, access, employeeId));
    const where = {
      organizationId: access.organizationId,
      employeeId,
      leaveYear,
      ...(query.leaveTypeId ? { leaveTypeId: query.leaveTypeId } : {}),
    };
    const offset = (query.page - 1) * query.pageSize;

    const [total, rows, balanceRows] = await Promise.all([
      database.leaveBalanceTransaction.count({ where }),
      database.leaveBalanceTransaction.findMany({
        where,
        include: leaveBalanceTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: offset,
        take: query.pageSize,
      }),
      database.leaveBalance.findMany({
        where: {
          organizationId: access.organizationId,
          employeeId,
          leaveYear,
          ...(query.leaveTypeId ? { leaveTypeId: query.leaveTypeId } : {}),
        },
        include: leaveBalanceInclude,
        orderBy: [{ leaveType: { name: 'asc' } }, { id: 'asc' }],
      }),
    ]);

    return {
      balance: balanceRows.length === 1 && balanceRows[0] ? toLeaveBalance(balanceRows[0]) : null,
      transactions: rows.map(toLeaveBalanceTransaction),
      pagination: pagination(query.page, query.pageSize, total),
    };
  }

  return {
    async getEmployeeBalances(access, employeeId, query) {
      const leaveYear =
        query.leaveYear ?? (await resolveDefaultLeaveYear(client, access, employeeId));
      return loadBalances(client, access, employeeId, leaveYear);
    },

    async getSelfBalances(access, query) {
      const employee = await loadLinkedLeaveEmployee(client, access);
      const leaveYear =
        query.leaveYear ?? (await resolveDefaultLeaveYear(client, access, employee.id));
      return loadBalances(client, access, employee.id, leaveYear);
    },

    async listEmployeeTransactions(access, employeeId, query) {
      return loadTransactions(client, access, employeeId, query);
    },

    async listSelfTransactions(access, query) {
      const employee = await loadLinkedLeaveEmployee(client, access);
      return loadTransactions(client, access, employee.id, query);
    },

    async adjust(access, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const employee = await loadLeaveEmployee(
            transaction,
            access.organizationId,
            input.employeeId,
          );
          const leaveType = await findLeaveTypeRow(
            transaction,
            access.organizationId,
            input.leaveTypeId,
          );
          const assignment = await resolvePolicyAssignmentForDate(
            transaction,
            access.organizationId,
            employee.id,
            leaveType.id,
            input.effectiveDate,
          );
          const policy = assignment.leavePolicy;
          const leaveYear = leaveYearForDate(input.effectiveDate, policy.leaveYearStartMonth).label;

          if (input.transactionType === 'OPENING') {
            if (input.quantity <= 0) {
              conflict(
                API_ERROR_CODES.LEAVE_LEDGER_INVALID,
                'An opening balance must be a positive number of days.',
              );
            }

            const existingOpening = await transaction.leaveBalanceTransaction.findFirst({
              where: {
                organizationId: access.organizationId,
                employeeId: employee.id,
                leaveTypeId: leaveType.id,
                leaveYear,
                transactionType: 'OPENING',
              },
              select: { id: true },
            });

            if (existingOpening) {
              conflict(
                API_ERROR_CODES.LEAVE_OPENING_BALANCE_EXISTS,
                'An opening balance already exists for this employee, leave type, and leave year.',
              );
            }
          }

          if (
            (input.transactionType === 'GRANT' || input.transactionType === 'CARRY_FORWARD') &&
            input.quantity <= 0
          ) {
            conflict(
              API_ERROR_CODES.LEAVE_LEDGER_INVALID,
              'Grants and carry-forward entries must be positive numbers of days.',
            );
          }

          if (input.transactionType === 'CARRY_FORWARD') {
            if (!policy.carryForwardAllowed) {
              conflict(
                API_ERROR_CODES.LEAVE_CARRY_FORWARD_DISABLED,
                'Carry forward is not enabled for this leave policy.',
              );
            }

            const cap = Number(policy.maxCarryForwardDays);

            if (cap > 0 && input.quantity > cap) {
              conflict(
                API_ERROR_CODES.LEAVE_CARRY_FORWARD_LIMIT,
                `Carry forward for this policy is limited to ${cap} day(s).`,
              );
            }
          }

          if (input.transactionType === 'ADJUSTMENT' && input.quantity === 0) {
            conflict(
              API_ERROR_CODES.LEAVE_LEDGER_INVALID,
              'An adjustment must change the balance by a non-zero number of days.',
            );
          }

          const created = await transaction.leaveBalanceTransaction.create({
            data: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              leaveTypeId: leaveType.id,
              leaveRequestId: null,
              transactionType: input.transactionType,
              quantity: input.quantity,
              effectiveDate: parseIsoDateUtc(input.effectiveDate),
              leaveYear,
              reason: input.reason,
              actorUserId: access.userId,
            },
            include: leaveBalanceTransactionInclude,
          });

          const { projection, row } = await recomputeLeaveBalance(transaction, {
            organizationId: access.organizationId,
            employeeId: employee.id,
            leaveTypeId: leaveType.id,
            leaveYear,
          });

          if (!policy.allowNegativeBalance && projection.availableBalance < 0) {
            conflict(
              API_ERROR_CODES.LEAVE_NEGATIVE_BALANCE_BLOCKED,
              'This adjustment would make the available balance negative, which the policy does not allow.',
            );
          }

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_BALANCE_ADJUSTED,
            targetType: 'leave_balance',
            targetId: row.id,
            metadata: {
              employeeId: employee.id,
              leaveTypeId: leaveType.id,
              leaveYear,
              transactionType: input.transactionType,
              quantity: input.quantity,
              effectiveDate: input.effectiveDate,
              availableBalance: projection.availableBalance,
            },
          });

          return {
            transaction: toLeaveBalanceTransaction(created),
            balance: toLeaveBalance(row),
          };
        });
      } catch (error) {
        if (
          isUniqueConstraintError(error, 'leave_balance_transactions_one_opening_key') ||
          isUniqueConstraintError(error, 'transactionType')
        ) {
          conflict(
            API_ERROR_CODES.LEAVE_OPENING_BALANCE_EXISTS,
            'An opening balance already exists for this employee, leave type, and leave year.',
          );
        }

        throw error;
      }
    },
  };
}
