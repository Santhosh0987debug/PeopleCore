import type { PayrollPolicyData, PayrollPolicyUpdateInput } from '@peoplecore/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { lockOrganization } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess } from '../rbac/authorization.js';
import { loadOrCreatePayrollPolicy, toPayrollPolicy } from './common.js';

export interface PayrollPolicyService {
  get: (access: OrganizationAccess) => Promise<PayrollPolicyData>;
  update: (
    access: OrganizationAccess,
    input: PayrollPolicyUpdateInput,
  ) => Promise<PayrollPolicyData>;
}

export interface PayrollPolicyServiceOptions {
  client: PrismaClient;
}

export function createPayrollPolicyService({
  client,
}: PayrollPolicyServiceOptions): PayrollPolicyService {
  return {
    async get(access) {
      return { policy: await loadOrCreatePayrollPolicy(client, access.organizationId) };
    },

    async update(access, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        await loadOrCreatePayrollPolicy(transaction, access.organizationId);

        const updated = await transaction.payrollPolicy.update({
          where: { organizationId: access.organizationId },
          data: {
            ...(input.currency !== undefined ? { currency: input.currency } : {}),
            ...(input.currencyPrecision !== undefined
              ? { currencyPrecision: input.currencyPrecision }
              : {}),
            ...(input.roundingMode !== undefined ? { roundingMode: input.roundingMode } : {}),
            ...(input.frequency !== undefined ? { frequency: input.frequency } : {}),
            ...(input.payBasis !== undefined ? { payBasis: input.payBasis } : {}),
            ...(input.fixedMonthDays !== undefined ? { fixedMonthDays: input.fixedMonthDays } : {}),
            ...(input.absenceDeductionEnabled !== undefined
              ? { absenceDeductionEnabled: input.absenceDeductionEnabled }
              : {}),
            ...(input.lateDeductionEnabled !== undefined
              ? { lateDeductionEnabled: input.lateDeductionEnabled }
              : {}),
            ...(input.lateGraceMinutes !== undefined
              ? { lateGraceMinutes: input.lateGraceMinutes }
              : {}),
            ...(input.lateOccurrencesPerDay !== undefined
              ? { lateOccurrencesPerDay: input.lateOccurrencesPerDay }
              : {}),
            ...(input.unpaidLeaveDeductionEnabled !== undefined
              ? { unpaidLeaveDeductionEnabled: input.unpaidLeaveDeductionEnabled }
              : {}),
          },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.PAYROLL_POLICY_UPDATED,
          targetType: 'payroll_policy',
          targetId: access.organizationId,
          metadata: {
            fields: Object.keys(input).filter((key) => key in input),
            currency: updated.currency,
            currencyPrecision: updated.currencyPrecision,
          },
        });

        return { policy: toPayrollPolicy(updated) };
      });
    },
  };
}
