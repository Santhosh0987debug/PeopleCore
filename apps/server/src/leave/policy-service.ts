import {
  API_ERROR_CODES,
  type LeavePolicyAssignmentCreateInput,
  type LeavePolicyAssignmentDetailData,
  type LeavePolicyAssignmentEndInput,
  type LeavePolicyAssignmentListData,
  type LeavePolicyAssignmentListQuery,
  type LeavePolicyCreateInput,
  type LeavePolicyDetailData,
  type LeavePolicyListData,
  type LeavePolicyStatusInput,
  type LeavePolicyUpdateInput,
} from '@peoplecore/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { conflict, isUniqueConstraintError, lockOrganization, notFound } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import { formatIsoDateUtc, isoDateInTimeZone, parseIsoDateUtc } from '../attendance/time.js';
import {
  leaveEmployeeSelect,
  leavePolicyAssignmentInclude,
  leavePolicyWithCountsInclude,
  toLeavePolicy,
  toLeavePolicyAssignment,
  type LeavePolicyAssignmentRow,
  type LeavePolicyWithCountsRow,
} from './common.js';

export interface LeavePolicyService {
  list: (access: OrganizationAccess) => Promise<LeavePolicyListData>;
  get: (access: OrganizationAccess, policyId: string) => Promise<LeavePolicyDetailData>;
  create: (
    access: OrganizationAccess,
    input: LeavePolicyCreateInput,
  ) => Promise<LeavePolicyDetailData>;
  update: (
    access: OrganizationAccess,
    policyId: string,
    input: LeavePolicyUpdateInput,
  ) => Promise<LeavePolicyDetailData>;
  setStatus: (
    access: OrganizationAccess,
    policyId: string,
    input: LeavePolicyStatusInput,
  ) => Promise<LeavePolicyDetailData>;
  listAssignments: (
    access: OrganizationAccess,
    query: LeavePolicyAssignmentListQuery,
  ) => Promise<LeavePolicyAssignmentListData>;
  assign: (
    access: OrganizationAccess,
    policyId: string,
    input: LeavePolicyAssignmentCreateInput,
  ) => Promise<LeavePolicyAssignmentDetailData>;
  endAssignment: (
    access: OrganizationAccess,
    assignmentId: string,
    input: LeavePolicyAssignmentEndInput,
  ) => Promise<LeavePolicyAssignmentDetailData>;
}

export interface LeavePolicyServiceOptions {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}

async function loadPolicyWithCounts(
  database: RbacDatabase,
  organizationId: string,
  policyId: string,
): Promise<LeavePolicyWithCountsRow> {
  const row = await database.leavePolicy.findFirst({
    where: { id: policyId, organizationId },
    include: leavePolicyWithCountsInclude,
  });

  if (!row) {
    notFound('Leave policy');
  }

  return row;
}

async function loadPolicyAssignments(
  database: RbacDatabase,
  organizationId: string,
  policyId: string,
): Promise<LeavePolicyAssignmentRow[]> {
  return database.leavePolicyAssignment.findMany({
    where: { organizationId, leavePolicyId: policyId },
    include: leavePolicyAssignmentInclude,
    orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
  });
}

async function detailData(
  database: RbacDatabase,
  access: OrganizationAccess,
  policyId: string,
  todayIso: string,
): Promise<LeavePolicyDetailData> {
  const policy = await loadPolicyWithCounts(database, access.organizationId, policyId);
  const assignments = await loadPolicyAssignments(database, access.organizationId, policyId);

  return {
    policy: toLeavePolicy(policy, todayIso),
    assignments: assignments.map(toLeavePolicyAssignment),
  };
}

function validatePolicyRules(input: {
  carryForwardAllowed: boolean;
  maxCarryForwardDays: number;
  effectiveFrom: string;
  effectiveTo: string | null;
}): void {
  if (!input.carryForwardAllowed && input.maxCarryForwardDays > 0) {
    conflict(
      API_ERROR_CODES.LEAVE_CARRY_FORWARD_DISABLED,
      'Enable carry forward before setting a maximum carry-forward days value.',
    );
  }

  if (input.effectiveTo !== null && input.effectiveTo < input.effectiveFrom) {
    conflict(
      API_ERROR_CODES.LEAVE_POLICY_NOT_EFFECTIVE,
      'The policy effective end date cannot be before the effective start date.',
    );
  }
}

export function createLeavePolicyService({
  client,
  now = () => new Date(),
}: LeavePolicyServiceOptions): LeavePolicyService {
  return {
    async list(access) {
      const todayIso = isoDateInTimeZone(now(), access.organization.timezone);
      const rows = await client.leavePolicy.findMany({
        where: { organizationId: access.organizationId },
        include: leavePolicyWithCountsInclude,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });

      return { policies: rows.map((row) => toLeavePolicy(row, todayIso)) };
    },

    async get(access, policyId) {
      return detailData(
        client,
        access,
        policyId,
        isoDateInTimeZone(now(), access.organization.timezone),
      );
    },

    async create(access, input) {
      const todayIso = isoDateInTimeZone(now(), access.organization.timezone);
      const leaveType = await client.leaveType.findFirst({
        where: { id: input.leaveTypeId, organizationId: access.organizationId },
      });

      if (!leaveType) {
        notFound('Leave type');
      }

      if (!leaveType.isActive) {
        conflict(
          API_ERROR_CODES.LEAVE_TYPE_INACTIVE,
          'A policy cannot be created for an inactive leave type.',
        );
      }

      validatePolicyRules({
        carryForwardAllowed: input.carryForwardAllowed,
        maxCarryForwardDays: input.maxCarryForwardDays,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
      });

      try {
        const row = await client.$transaction(async (transaction) => {
          const created = await transaction.leavePolicy.create({
            data: {
              organizationId: access.organizationId,
              leaveTypeId: input.leaveTypeId,
              name: input.name,
              description: input.description ?? null,
              leaveYearStartMonth: input.leaveYearStartMonth,
              annualEntitlementDays: input.annualEntitlementDays,
              grantMethod: input.grantMethod,
              carryForwardAllowed: input.carryForwardAllowed,
              maxCarryForwardDays: input.maxCarryForwardDays,
              maxConsecutiveDays: input.maxConsecutiveDays,
              allowNegativeBalance: input.allowNegativeBalance,
              requiresCancellationApproval: input.requiresCancellationApproval,
              effectiveFrom: parseIsoDateUtc(input.effectiveFrom),
              effectiveTo: input.effectiveTo ? parseIsoDateUtc(input.effectiveTo) : null,
            },
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_POLICY_CREATED,
            targetType: 'leave_policy',
            targetId: created.id,
            metadata: {
              leaveTypeId: created.leaveTypeId,
              name: created.name,
              leaveYearStartMonth: created.leaveYearStartMonth,
              annualEntitlementDays: Number(created.annualEntitlementDays),
              effectiveFrom: input.effectiveFrom,
              effectiveTo: input.effectiveTo ?? null,
            },
          });

          return transaction.leavePolicy.findUniqueOrThrow({
            where: { id: created.id },
            include: leavePolicyWithCountsInclude,
          });
        });

        return {
          policy: toLeavePolicy(row, todayIso),
          assignments: [],
        };
      } catch (error) {
        if (isUniqueConstraintError(error, 'name')) {
          conflict(
            API_ERROR_CODES.LEAVE_POLICY_NAME_IN_USE,
            'A leave policy with this name already exists.',
          );
        }

        throw error;
      }
    },

    async update(access, policyId, input) {
      const todayIso = isoDateInTimeZone(now(), access.organization.timezone);
      const existing = await loadPolicyWithCounts(client, access.organizationId, policyId);
      const effectiveFrom = input.effectiveFrom ?? formatIsoDateUtc(existing.effectiveFrom);
      const effectiveTo =
        input.effectiveTo === undefined
          ? existing.effectiveTo
            ? formatIsoDateUtc(existing.effectiveTo)
            : null
          : input.effectiveTo;
      const carryForwardAllowed = input.carryForwardAllowed ?? existing.carryForwardAllowed;
      const maxCarryForwardDays = input.maxCarryForwardDays ?? Number(existing.maxCarryForwardDays);

      validatePolicyRules({
        carryForwardAllowed,
        maxCarryForwardDays,
        effectiveFrom,
        effectiveTo,
      });

      try {
        await client.$transaction(async (transaction) => {
          await transaction.leavePolicy.update({
            where: { id: existing.id },
            data: {
              ...(input.name === undefined ? {} : { name: input.name }),
              ...(input.description === undefined ? {} : { description: input.description }),
              ...(input.leaveYearStartMonth === undefined
                ? {}
                : { leaveYearStartMonth: input.leaveYearStartMonth }),
              ...(input.annualEntitlementDays === undefined
                ? {}
                : { annualEntitlementDays: input.annualEntitlementDays }),
              ...(input.grantMethod === undefined ? {} : { grantMethod: input.grantMethod }),
              ...(input.carryForwardAllowed === undefined
                ? {}
                : { carryForwardAllowed: input.carryForwardAllowed }),
              ...(input.maxCarryForwardDays === undefined
                ? {}
                : { maxCarryForwardDays: input.maxCarryForwardDays }),
              ...(input.maxConsecutiveDays === undefined
                ? {}
                : { maxConsecutiveDays: input.maxConsecutiveDays }),
              ...(input.allowNegativeBalance === undefined
                ? {}
                : { allowNegativeBalance: input.allowNegativeBalance }),
              ...(input.requiresCancellationApproval === undefined
                ? {}
                : { requiresCancellationApproval: input.requiresCancellationApproval }),
              ...(input.effectiveFrom === undefined
                ? {}
                : { effectiveFrom: parseIsoDateUtc(input.effectiveFrom) }),
              ...(input.effectiveTo === undefined
                ? {}
                : { effectiveTo: input.effectiveTo ? parseIsoDateUtc(input.effectiveTo) : null }),
            },
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_POLICY_UPDATED,
            targetType: 'leave_policy',
            targetId: existing.id,
            metadata: {
              leaveTypeId: existing.leaveTypeId,
              fields: Object.keys(input).filter(
                (key) => input[key as keyof LeavePolicyUpdateInput] !== undefined,
              ),
            },
          });
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'name')) {
          conflict(
            API_ERROR_CODES.LEAVE_POLICY_NAME_IN_USE,
            'A leave policy with this name already exists.',
          );
        }

        throw error;
      }

      return detailData(client, access, existing.id, todayIso);
    },

    async setStatus(access, policyId, input) {
      const todayIso = isoDateInTimeZone(now(), access.organization.timezone);
      const existing = await loadPolicyWithCounts(client, access.organizationId, policyId);

      if (!input.isActive) {
        const [activeAssignments, pendingRequests] = await Promise.all([
          client.leavePolicyAssignment.count({
            where: {
              organizationId: access.organizationId,
              leavePolicyId: existing.id,
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: parseIsoDateUtc(todayIso) } }],
            },
          }),
          client.leaveRequest.count({
            where: {
              organizationId: access.organizationId,
              leavePolicyId: existing.id,
              status: 'PENDING',
            },
          }),
        ]);

        if (activeAssignments > 0 || pendingRequests > 0) {
          conflict(
            API_ERROR_CODES.LEAVE_POLICY_IN_USE,
            'End the active assignments and resolve pending requests before deactivating this policy.',
          );
        }
      }

      const row = await client.$transaction(async (transaction) => {
        const updated = await transaction.leavePolicy.update({
          where: { id: existing.id },
          data: { isActive: input.isActive },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.LEAVE_POLICY_STATUS_CHANGED,
          targetType: 'leave_policy',
          targetId: updated.id,
          metadata: {
            leaveTypeId: updated.leaveTypeId,
            isActive: updated.isActive,
            changedAt: now().toISOString(),
          },
        });

        return transaction.leavePolicy.findUniqueOrThrow({
          where: { id: updated.id },
          include: leavePolicyWithCountsInclude,
        });
      });

      return {
        policy: toLeavePolicy(row, todayIso),
        assignments: (await loadPolicyAssignments(client, access.organizationId, existing.id)).map(
          toLeavePolicyAssignment,
        ),
      };
    },

    async listAssignments(access, query) {
      const todayIso = isoDateInTimeZone(now(), access.organization.timezone);
      const rows = await client.leavePolicyAssignment.findMany({
        where: {
          organizationId: access.organizationId,
          ...(query.employeeId ? { employeeId: query.employeeId } : {}),
          ...(query.leaveTypeId ? { leaveTypeId: query.leaveTypeId } : {}),
          ...(query.includeEnded
            ? {}
            : {
                OR: [{ effectiveTo: null }, { effectiveTo: { gte: parseIsoDateUtc(todayIso) } }],
              }),
        },
        include: leavePolicyAssignmentInclude,
        orderBy: [
          { employee: { lastName: 'asc' } },
          { employee: { firstName: 'asc' } },
          { effectiveFrom: 'desc' },
          { id: 'asc' },
        ],
      });

      return { assignments: rows.map(toLeavePolicyAssignment) };
    },

    async assign(access, policyId, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const policy = await transaction.leavePolicy.findFirst({
            where: { id: policyId, organizationId: access.organizationId },
            include: { leaveType: { select: { id: true, name: true, code: true, isPaid: true } } },
          });

          if (!policy) {
            notFound('Leave policy');
          }

          if (!policy.isActive) {
            conflict(API_ERROR_CODES.LEAVE_POLICY_INACTIVE, 'This leave policy is inactive.');
          }

          const employee = await transaction.employee.findFirst({
            where: { id: input.employeeId, organizationId: access.organizationId },
            select: leaveEmployeeSelect,
          });

          if (!employee) {
            notFound('Employee');
          }

          const effectiveFrom = input.effectiveFrom;
          const effectiveTo = input.effectiveTo ?? null;

          if (effectiveTo !== null && effectiveTo < effectiveFrom) {
            conflict(
              API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_INVALID_DATE_RANGE,
              'The assignment effective end date cannot be before the start date.',
            );
          }

          const policyFrom = formatIsoDateUtc(policy.effectiveFrom);
          const policyTo = policy.effectiveTo ? formatIsoDateUtc(policy.effectiveTo) : null;

          if (
            effectiveFrom < policyFrom ||
            (policyTo !== null && effectiveFrom > policyTo) ||
            (effectiveTo !== null && policyTo !== null && effectiveTo > policyTo)
          ) {
            conflict(
              API_ERROR_CODES.LEAVE_POLICY_NOT_EFFECTIVE,
              'The assignment dates must fall within the policy effective dates.',
            );
          }

          const joiningDate = formatIsoDateUtc(employee.joiningDate);
          const employmentEndDate = employee.employmentEndDate
            ? formatIsoDateUtc(employee.employmentEndDate)
            : null;

          if (
            effectiveFrom < joiningDate ||
            (employmentEndDate !== null && effectiveFrom > employmentEndDate) ||
            (effectiveTo !== null && employmentEndDate !== null && effectiveTo > employmentEndDate)
          ) {
            conflict(
              API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_OUTSIDE_EMPLOYMENT,
              'The assignment dates must fall within the employee employment dates.',
            );
          }

          const openUpperBound = new Date('9999-12-31T00:00:00.000Z');
          const overlapping = await transaction.leavePolicyAssignment.findFirst({
            where: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              leaveTypeId: policy.leaveTypeId,
              effectiveFrom: {
                lte: effectiveTo ? parseIsoDateUtc(effectiveTo) : openUpperBound,
              },
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: parseIsoDateUtc(effectiveFrom) } }],
            },
            select: { id: true },
          });

          if (overlapping) {
            conflict(
              API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_OVERLAP,
              'The employee already has an overlapping assignment for this leave type.',
            );
          }

          const created = await transaction.leavePolicyAssignment.create({
            data: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              leaveTypeId: policy.leaveTypeId,
              leavePolicyId: policy.id,
              effectiveFrom: parseIsoDateUtc(effectiveFrom),
              effectiveTo: effectiveTo ? parseIsoDateUtc(effectiveTo) : null,
            },
            include: leavePolicyAssignmentInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_POLICY_ASSIGNED,
            targetType: 'leave_policy_assignment',
            targetId: created.id,
            metadata: {
              employeeId: employee.id,
              leavePolicyId: policy.id,
              leaveTypeId: policy.leaveTypeId,
              effectiveFrom,
              effectiveTo,
            },
          });

          return { assignment: toLeavePolicyAssignment(created) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'effectiveFrom')) {
          conflict(
            API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_OVERLAP,
            'The employee already has an overlapping assignment for this leave type.',
          );
        }

        if (isUniqueConstraintError(error, 'leave_policy_assignments_one_open_per_type_key')) {
          conflict(
            API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_OVERLAP,
            'The employee already has an open assignment for this leave type.',
          );
        }

        throw error;
      }
    },

    async endAssignment(access, assignmentId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);

        const existing = await transaction.leavePolicyAssignment.findFirst({
          where: { id: assignmentId, organizationId: access.organizationId },
        });

        if (!existing) {
          notFound('Leave policy assignment');
        }

        if (existing.effectiveTo !== null) {
          conflict(
            API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_ALREADY_ENDED,
            'This policy assignment already has an end date.',
          );
        }

        const effectiveFrom = formatIsoDateUtc(existing.effectiveFrom);

        if (input.effectiveTo < effectiveFrom) {
          conflict(
            API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_INVALID_DATE_RANGE,
            'The assignment end date cannot be before the start date.',
          );
        }

        const updated = await transaction.leavePolicyAssignment.update({
          where: { id: existing.id },
          data: { effectiveTo: parseIsoDateUtc(input.effectiveTo) },
          include: leavePolicyAssignmentInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.LEAVE_POLICY_ASSIGNMENT_ENDED,
          targetType: 'leave_policy_assignment',
          targetId: updated.id,
          metadata: {
            employeeId: updated.employeeId,
            leavePolicyId: updated.leavePolicyId,
            leaveTypeId: updated.leaveTypeId,
            effectiveFrom,
            effectiveTo: input.effectiveTo,
          },
        });

        return { assignment: toLeavePolicyAssignment(updated) };
      });
    },
  };
}
