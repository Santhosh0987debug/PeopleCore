import {
  API_ERROR_CODES,
  type PayrollPeriodCreateInput,
  type PayrollPeriodDetailData,
  type PayrollPeriodListData,
} from '@peoplecore/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { formatIsoDateUtc, parseIsoDateUtc } from '../attendance/time.js';
import { conflict, lockOrganization, notFound } from '../people/common.js';
import { uniqueConstraintTarget } from '../lib/prisma-errors.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import {
  loadOrCreatePayrollPolicy,
  periodInclude,
  toPayrollPeriod,
  type PayrollPeriodRecord,
} from './common.js';

async function loadPeriod(
  database: RbacDatabase,
  organizationId: string,
  periodId: string,
): Promise<PayrollPeriodRecord> {
  const record = await database.payrollPeriod.findFirst({
    where: { id: periodId, organizationId },
    include: periodInclude,
  });
  if (!record) {
    notFound('Payroll period');
  }
  return record;
}

export interface PayrollPeriodService {
  list: (access: OrganizationAccess) => Promise<PayrollPeriodListData>;
  get: (access: OrganizationAccess, periodId: string) => Promise<PayrollPeriodDetailData>;
  create: (
    access: OrganizationAccess,
    input: PayrollPeriodCreateInput,
  ) => Promise<PayrollPeriodDetailData>;
}

export function createPayrollPeriodService({
  client,
}: {
  client: PrismaClient;
}): PayrollPeriodService {
  return {
    async list(access) {
      const rows = await client.payrollPeriod.findMany({
        where: { organizationId: access.organizationId },
        include: periodInclude,
        orderBy: [{ startDate: 'desc' }, { name: 'asc' }],
      });
      return { periods: rows.map(toPayrollPeriod) };
    },

    async get(access, periodId) {
      const record = await loadPeriod(client, access.organizationId, periodId);
      return { period: toPayrollPeriod(record) };
    },

    async create(access, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);
          const policy = await loadOrCreatePayrollPolicy(transaction, access.organizationId);

          const overlapping = await transaction.payrollPeriod.findFirst({
            where: {
              organizationId: access.organizationId,
              startDate: { lte: parseIsoDateUtc(input.endDate) },
              endDate: { gte: parseIsoDateUtc(input.startDate) },
            },
            orderBy: { startDate: 'asc' },
          });
          if (overlapping) {
            const sameRange =
              formatIsoDateUtc(overlapping.startDate) === input.startDate &&
              formatIsoDateUtc(overlapping.endDate) === input.endDate;
            conflict(
              sameRange
                ? API_ERROR_CODES.PAYROLL_PERIOD_DUPLICATE
                : API_ERROR_CODES.PAYROLL_PERIOD_OVERLAP,
              sameRange
                ? 'A payroll period with these dates already exists.'
                : `The dates overlap the existing payroll period "${overlapping.name}".`,
            );
          }

          const duplicateName = await transaction.payrollPeriod.findFirst({
            where: {
              organizationId: access.organizationId,
              name: input.name,
            },
            select: { id: true },
          });
          if (duplicateName) {
            conflict(
              API_ERROR_CODES.PAYROLL_PERIOD_DUPLICATE,
              'A payroll period with this name already exists.',
            );
          }

          const created = await transaction.payrollPeriod.create({
            data: {
              organizationId: access.organizationId,
              name: input.name,
              startDate: parseIsoDateUtc(input.startDate),
              endDate: parseIsoDateUtc(input.endDate),
              payDate: parseIsoDateUtc(input.payDate),
              frequency: input.frequency ?? policy.frequency,
              notes: input.notes ?? null,
              createdById: access.userId,
            },
            include: periodInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.PAYROLL_PERIOD_CREATED,
            targetType: 'payroll_period',
            targetId: created.id,
            metadata: {
              startDate: input.startDate,
              endDate: input.endDate,
              payDate: input.payDate,
              frequency: created.frequency,
            },
          });

          return { period: toPayrollPeriod(created) };
        });
      } catch (error) {
        const target = uniqueConstraintTarget(error);
        if (target?.includes('name')) {
          conflict(
            API_ERROR_CODES.PAYROLL_PERIOD_DUPLICATE,
            'A payroll period with this name already exists.',
          );
        }
        if (target?.includes('startDate')) {
          conflict(
            API_ERROR_CODES.PAYROLL_PERIOD_DUPLICATE,
            'A payroll period with these dates already exists.',
          );
        }
        throw error;
      }
    },
  };
}
