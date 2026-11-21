import {
  API_ERROR_CODES,
  type HolidayCreateInput,
  type HolidayDetailData,
  type HolidayListData,
  type HolidayListQuery,
  type HolidayUpdateInput,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { conflict, isUniqueConstraintError, notFound } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess } from '../rbac/authorization.js';
import { dateRangeFilter, findHolidayRow, holidayInclude, toHoliday } from './common.js';
import { formatIsoDateUtc, parseIsoDateUtc } from './time.js';

export interface HolidayService {
  list: (access: OrganizationAccess, query: HolidayListQuery) => Promise<HolidayListData>;
  get: (access: OrganizationAccess, holidayId: string) => Promise<HolidayDetailData>;
  create: (access: OrganizationAccess, input: HolidayCreateInput) => Promise<HolidayDetailData>;
  update: (
    access: OrganizationAccess,
    holidayId: string,
    input: HolidayUpdateInput,
  ) => Promise<HolidayDetailData>;
}

export interface HolidayServiceOptions {
  client: PrismaClient;
}

async function assertDepartment(
  database: Prisma.TransactionClient,
  organizationId: string,
  departmentId: string,
): Promise<void> {
  const department = await database.department.findFirst({
    where: { id: departmentId, organizationId },
    select: { id: true },
  });

  if (!department) {
    notFound('Department');
  }
}

/**
 * Enforce duplicate-date protection in addition to the partial unique indexes.
 * A department-scoped holiday may share a date with a holiday in a different
 * department, but never with an organization-wide holiday or the same
 * department.
 */
async function assertHolidayDateAvailable(
  transaction: Prisma.TransactionClient,
  organizationId: string,
  date: string,
  departmentId: string | null,
  excludeHolidayId?: string,
): Promise<void> {
  const sameDate = await transaction.holiday.findMany({
    where: {
      organizationId,
      date: parseIsoDateUtc(date),
      ...(excludeHolidayId === undefined ? {} : { id: { not: excludeHolidayId } }),
    },
    select: { id: true, departmentId: true },
  });

  const conflicting = sameDate.some((holiday) => {
    if (departmentId === null) {
      return true;
    }

    return holiday.departmentId === null || holiday.departmentId === departmentId;
  });

  if (conflicting) {
    conflict(
      API_ERROR_CODES.HOLIDAY_DATE_IN_USE,
      'A holiday already exists for this date and scope.',
    );
  }
}

export function createHolidayService({ client }: HolidayServiceOptions): HolidayService {
  return {
    async list(access, query) {
      const where: Prisma.HolidayWhereInput = {
        organizationId: access.organizationId,
      };
      const date = dateRangeFilter(query.from, query.to);

      if (date) {
        where.date = date;
      }

      if (query.departmentId) {
        where.OR = [{ departmentId: null }, { departmentId: query.departmentId }];
      }

      const holidays = await client.holiday.findMany({
        where,
        include: holidayInclude,
        orderBy: [{ date: 'asc' }, { name: 'asc' }],
      });

      return { holidays: holidays.map(toHoliday) };
    },

    async get(access, holidayId) {
      return { holiday: toHoliday(await findHolidayRow(client, access.organizationId, holidayId)) };
    },

    async create(access, input) {
      try {
        return await client.$transaction(async (transaction) => {
          if (input.departmentId) {
            await assertDepartment(transaction, access.organizationId, input.departmentId);
          }

          await assertHolidayDateAvailable(
            transaction,
            access.organizationId,
            input.date,
            input.departmentId ?? null,
          );

          const holiday = await transaction.holiday.create({
            data: {
              organizationId: access.organizationId,
              name: input.name,
              date: parseIsoDateUtc(input.date),
              description: input.description ?? null,
              departmentId: input.departmentId ?? null,
            },
            include: holidayInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.HOLIDAY_CREATED,
            targetType: 'holiday',
            targetId: holiday.id,
            metadata: {
              name: holiday.name,
              date: formatIsoDateUtc(holiday.date),
              departmentId: holiday.departmentId,
            },
          });

          return { holiday: toHoliday(holiday) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'date')) {
          conflict(
            API_ERROR_CODES.HOLIDAY_DATE_IN_USE,
            'A holiday already exists for this date and scope.',
          );
        }

        throw error;
      }
    },

    async update(access, holidayId, input) {
      try {
        return await client.$transaction(async (transaction) => {
          const current = await transaction.holiday.findFirst({
            where: { id: holidayId, organizationId: access.organizationId },
            include: holidayInclude,
          });

          if (!current) {
            notFound('Holiday');
          }

          const departmentId =
            input.departmentId === undefined ? current.departmentId : input.departmentId;
          const date = input.date ?? formatIsoDateUtc(current.date);

          if (departmentId) {
            await assertDepartment(transaction, access.organizationId, departmentId);
          }

          if (date !== formatIsoDateUtc(current.date) || departmentId !== current.departmentId) {
            await assertHolidayDateAvailable(
              transaction,
              access.organizationId,
              date,
              departmentId,
              holidayId,
            );
          }

          const changes: Record<string, { from: unknown; to: unknown }> = {};

          if (input.name !== undefined && input.name !== current.name) {
            changes.name = { from: current.name, to: input.name };
          }

          if (date !== formatIsoDateUtc(current.date)) {
            changes.date = { from: formatIsoDateUtc(current.date), to: date };
          }

          if (input.description !== undefined && input.description !== current.description) {
            changes.description = { from: current.description, to: input.description };
          }

          if (departmentId !== current.departmentId) {
            changes.departmentId = { from: current.departmentId, to: departmentId };
          }

          if (Object.keys(changes).length === 0) {
            return { holiday: toHoliday(current) };
          }

          const updated = await transaction.holiday.update({
            where: { id: holidayId },
            data: {
              ...(input.name === undefined ? {} : { name: input.name }),
              ...(input.date === undefined ? {} : { date: parseIsoDateUtc(date) }),
              ...(input.description === undefined ? {} : { description: input.description }),
              ...(input.departmentId === undefined ? {} : { departmentId: input.departmentId }),
            },
            include: holidayInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.HOLIDAY_UPDATED,
            targetType: 'holiday',
            targetId: updated.id,
            metadata: {
              name: updated.name,
              changes: changes as Prisma.InputJsonValue,
            },
          });

          return { holiday: toHoliday(updated) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'date')) {
          conflict(
            API_ERROR_CODES.HOLIDAY_DATE_IN_USE,
            'A holiday already exists for this date and scope.',
          );
        }

        throw error;
      }
    },
  };
}
