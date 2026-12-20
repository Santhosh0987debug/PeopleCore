import {
  API_ERROR_CODES,
  type LeaveTypeCreateInput,
  type LeaveTypeDetailData,
  type LeaveTypeListData,
  type LeaveTypeStatusInput,
  type LeaveTypeUpdateInput,
} from '@peoplecore/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { conflict, isUniqueConstraintError, notFound } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import { isoDateInTimeZone, parseIsoDateUtc } from '../attendance/time.js';
import { leaveTypeWithCountsInclude, toLeaveType, type LeaveTypeWithCountsRow } from './common.js';

export interface LeaveTypeService {
  list: (access: OrganizationAccess) => Promise<LeaveTypeListData>;
  get: (access: OrganizationAccess, leaveTypeId: string) => Promise<LeaveTypeDetailData>;
  create: (access: OrganizationAccess, input: LeaveTypeCreateInput) => Promise<LeaveTypeDetailData>;
  update: (
    access: OrganizationAccess,
    leaveTypeId: string,
    input: LeaveTypeUpdateInput,
  ) => Promise<LeaveTypeDetailData>;
  setStatus: (
    access: OrganizationAccess,
    leaveTypeId: string,
    input: LeaveTypeStatusInput,
  ) => Promise<LeaveTypeDetailData>;
}

export interface LeaveTypeServiceOptions {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}

async function loadTypeRow(
  database: RbacDatabase,
  organizationId: string,
  leaveTypeId: string,
): Promise<LeaveTypeWithCountsRow> {
  const row = await database.leaveType.findFirst({
    where: { id: leaveTypeId, organizationId },
    include: leaveTypeWithCountsInclude,
  });

  if (!row) {
    notFound('Leave type');
  }

  return row;
}

export function createLeaveTypeService({
  client,
  now = () => new Date(),
}: LeaveTypeServiceOptions): LeaveTypeService {
  return {
    async list(access) {
      const rows = await client.leaveType.findMany({
        where: { organizationId: access.organizationId },
        include: leaveTypeWithCountsInclude,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });

      return { leaveTypes: rows.map(toLeaveType) };
    },

    async get(access, leaveTypeId) {
      const row = await loadTypeRow(client, access.organizationId, leaveTypeId);
      return { leaveType: toLeaveType(row) };
    },

    async create(access, input) {
      try {
        const row = await client.$transaction(async (transaction) => {
          const created = await transaction.leaveType.create({
            data: {
              organizationId: access.organizationId,
              name: input.name,
              code: input.code,
              description: input.description ?? null,
              isPaid: input.isPaid,
              allowHalfDay: input.allowHalfDay,
              requiresApproval: input.requiresApproval,
              applicableEmploymentTypes: input.applicableEmploymentTypes,
            },
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_TYPE_CREATED,
            targetType: 'leave_type',
            targetId: created.id,
            metadata: {
              code: created.code,
              name: created.name,
              isPaid: created.isPaid,
              allowHalfDay: created.allowHalfDay,
              requiresApproval: created.requiresApproval,
            },
          });

          return transaction.leaveType.findUniqueOrThrow({
            where: { id: created.id },
            include: leaveTypeWithCountsInclude,
          });
        });

        return { leaveType: toLeaveType(row) };
      } catch (error) {
        if (isUniqueConstraintError(error, 'code')) {
          conflict(
            API_ERROR_CODES.LEAVE_TYPE_CODE_IN_USE,
            'A leave type with this code already exists.',
          );
        }

        throw error;
      }
    },

    async update(access, leaveTypeId, input) {
      const existing = await loadTypeRow(client, access.organizationId, leaveTypeId);

      try {
        const row = await client.$transaction(async (transaction) => {
          const updated = await transaction.leaveType.update({
            where: { id: existing.id },
            data: {
              ...(input.name === undefined ? {} : { name: input.name }),
              ...(input.code === undefined ? {} : { code: input.code }),
              ...(input.description === undefined ? {} : { description: input.description }),
              ...(input.isPaid === undefined ? {} : { isPaid: input.isPaid }),
              ...(input.allowHalfDay === undefined ? {} : { allowHalfDay: input.allowHalfDay }),
              ...(input.requiresApproval === undefined
                ? {}
                : { requiresApproval: input.requiresApproval }),
              ...(input.applicableEmploymentTypes === undefined
                ? {}
                : { applicableEmploymentTypes: input.applicableEmploymentTypes }),
            },
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.LEAVE_TYPE_UPDATED,
            targetType: 'leave_type',
            targetId: updated.id,
            metadata: {
              codes: updated.code,
              fields: Object.keys(input).filter(
                (key) => input[key as keyof LeaveTypeUpdateInput] !== undefined,
              ),
            },
          });

          return transaction.leaveType.findUniqueOrThrow({
            where: { id: updated.id },
            include: leaveTypeWithCountsInclude,
          });
        });

        return { leaveType: toLeaveType(row) };
      } catch (error) {
        if (isUniqueConstraintError(error, 'code')) {
          conflict(
            API_ERROR_CODES.LEAVE_TYPE_CODE_IN_USE,
            'A leave type with this code already exists.',
          );
        }

        throw error;
      }
    },

    async setStatus(access, leaveTypeId, input) {
      const existing = await loadTypeRow(client, access.organizationId, leaveTypeId);

      if (!input.isActive) {
        const todayIso = isoDateInTimeZone(now(), access.organization.timezone);
        const [activeAssignments, pendingRequests] = await Promise.all([
          client.leavePolicyAssignment.count({
            where: {
              organizationId: access.organizationId,
              leaveTypeId: existing.id,
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: parseIsoDateUtc(todayIso) } }],
            },
          }),
          client.leaveRequest.count({
            where: {
              organizationId: access.organizationId,
              leaveTypeId: existing.id,
              status: 'PENDING',
            },
          }),
        ]);

        if (activeAssignments > 0 || pendingRequests > 0) {
          conflict(
            API_ERROR_CODES.LEAVE_TYPE_IN_USE,
            'End the active policy assignments and resolve pending requests before deactivating this leave type.',
          );
        }
      }

      const row = await client.$transaction(async (transaction) => {
        const updated = await transaction.leaveType.update({
          where: { id: existing.id },
          data: { isActive: input.isActive },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.LEAVE_TYPE_STATUS_CHANGED,
          targetType: 'leave_type',
          targetId: updated.id,
          metadata: {
            code: updated.code,
            isActive: updated.isActive,
            changedAt: now().toISOString(),
          },
        });

        return transaction.leaveType.findUniqueOrThrow({
          where: { id: updated.id },
          include: leaveTypeWithCountsInclude,
        });
      });

      return { leaveType: toLeaveType(row) };
    },
  };
}
