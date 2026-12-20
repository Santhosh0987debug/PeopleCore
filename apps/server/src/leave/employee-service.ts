import type { LeaveEmployeeListData, LeaveEmployeeListQuery } from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { OrganizationAccess } from '../rbac/authorization.js';
import { leaveEmployeeSelect, toLeaveEmployee } from './common.js';

export interface LeaveEmployeeService {
  list: (
    access: OrganizationAccess,
    query: LeaveEmployeeListQuery,
  ) => Promise<LeaveEmployeeListData>;
}

export interface LeaveEmployeeServiceOptions {
  client: PrismaClient;
}

export function createLeaveEmployeeService({
  client,
}: LeaveEmployeeServiceOptions): LeaveEmployeeService {
  return {
    async list(access, query) {
      const where: Prisma.EmployeeWhereInput = {
        organizationId: access.organizationId,
        ...(query.includeTerminated ? {} : { status: { not: 'TERMINATED' } }),
        ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      };

      if (query.search) {
        where.OR = [
          { firstName: { contains: query.search, mode: 'insensitive' } },
          { lastName: { contains: query.search, mode: 'insensitive' } },
          { employeeNumber: { contains: query.search, mode: 'insensitive' } },
          { workEmail: { contains: query.search, mode: 'insensitive' } },
        ];
      }

      const rows = await client.employee.findMany({
        where,
        select: leaveEmployeeSelect,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
      });

      return { employees: rows.map(toLeaveEmployee) };
    },
  };
}
