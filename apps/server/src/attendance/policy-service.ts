import {
  API_ERROR_CODES,
  type AttendancePolicy,
  type AttendancePolicyUpdateInput,
} from '@peoplecore/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess } from '../rbac/authorization.js';
import {
  ensureAttendancePolicy,
  readAttendancePolicyRow,
  toAttendancePolicy,
  toPolicyRule,
} from './common.js';
import { DEFAULT_ATTENDANCE_POLICY } from './common.js';

export interface AttendancePolicyService {
  get: (access: OrganizationAccess) => Promise<AttendancePolicy>;
  update: (
    access: OrganizationAccess,
    input: AttendancePolicyUpdateInput,
  ) => Promise<AttendancePolicy>;
}

export interface AttendancePolicyServiceOptions {
  client: PrismaClient;
}

export function createAttendancePolicyService({
  client,
}: AttendancePolicyServiceOptions): AttendancePolicyService {
  return {
    async get(access) {
      const existing = await readAttendancePolicyRow(client, access.organizationId);

      if (existing) {
        return toAttendancePolicy(existing);
      }

      const created = await client.$transaction((transaction) =>
        ensureAttendancePolicy(transaction, access.organizationId),
      );

      return toAttendancePolicy(created);
    },

    async update(access, input) {
      return client.$transaction(async (transaction) => {
        const current = await ensureAttendancePolicy(transaction, access.organizationId);
        const fullDayMinutes = input.fullDayMinutes ?? current.fullDayMinutes;
        const halfDayMinutes = input.halfDayMinutes ?? current.halfDayMinutes;

        if (halfDayMinutes > fullDayMinutes) {
          throw new ApiError(
            409,
            API_ERROR_CODES.ATTENDANCE_POLICY_INVALID,
            'The half-day threshold cannot exceed the full-day threshold.',
          );
        }

        const changes: Record<string, { from: number | boolean; to: number | boolean }> = {};

        if (input.fullDayMinutes !== undefined && input.fullDayMinutes !== current.fullDayMinutes) {
          changes.fullDayMinutes = { from: current.fullDayMinutes, to: input.fullDayMinutes };
        }

        if (input.halfDayMinutes !== undefined && input.halfDayMinutes !== current.halfDayMinutes) {
          changes.halfDayMinutes = { from: current.halfDayMinutes, to: input.halfDayMinutes };
        }

        if (
          input.allowSelfCheckInOnNonWorkingDays !== undefined &&
          input.allowSelfCheckInOnNonWorkingDays !== current.allowSelfCheckInOnNonWorkingDays
        ) {
          changes.allowSelfCheckInOnNonWorkingDays = {
            from: current.allowSelfCheckInOnNonWorkingDays,
            to: input.allowSelfCheckInOnNonWorkingDays,
          };
        }

        if (Object.keys(changes).length === 0) {
          return toAttendancePolicy(current);
        }

        const updated = await transaction.attendancePolicy.update({
          where: { organizationId: access.organizationId },
          data: {
            ...(input.fullDayMinutes === undefined ? {} : { fullDayMinutes: input.fullDayMinutes }),
            ...(input.halfDayMinutes === undefined ? {} : { halfDayMinutes: input.halfDayMinutes }),
            ...(input.allowSelfCheckInOnNonWorkingDays === undefined
              ? {}
              : { allowSelfCheckInOnNonWorkingDays: input.allowSelfCheckInOnNonWorkingDays }),
          },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.ATTENDANCE_POLICY_UPDATED,
          targetType: 'attendance_policy',
          targetId: access.organizationId,
          metadata: {
            changes,
            defaults: DEFAULT_ATTENDANCE_POLICY,
          },
        });

        return toAttendancePolicy(updated);
      });
    },
  };
}

export function policyRuleFromRow(
  row: {
    fullDayMinutes: number;
    halfDayMinutes: number;
    allowSelfCheckInOnNonWorkingDays: boolean;
  } | null,
) {
  return toPolicyRule(row ?? DEFAULT_ATTENDANCE_POLICY);
}
