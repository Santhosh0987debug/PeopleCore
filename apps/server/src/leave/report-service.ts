import {
  leaveCalculationSchema,
  type LeaveDepartmentReportData,
  type LeaveEmployeeReportData,
  type LeavePendingReportData,
  type LeaveReportQuery,
  type LeaveUtilizationReportData,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { toDepartmentSummary } from '../people/common.js';
import type { OrganizationAccess } from '../rbac/authorization.js';
import { isoDateInTimeZone, parseIsoDateUtc } from '../attendance/time.js';
import { roundDays } from './calculation.js';
import {
  leaveEmployeeSelect,
  leaveRequestInclude,
  leaveTypeSummarySelect,
  loadAttendanceConflicts,
  toLeaveEmployee,
  toLeaveRequest,
  toLeaveTypeSummary,
  type LeaveEmployeeRecord,
} from './common.js';

export interface LeaveReportService {
  employees: (
    access: OrganizationAccess,
    query: LeaveReportQuery,
  ) => Promise<LeaveEmployeeReportData>;
  departments: (
    access: OrganizationAccess,
    query: LeaveReportQuery,
  ) => Promise<LeaveDepartmentReportData>;
  utilization: (
    access: OrganizationAccess,
    query: LeaveReportQuery,
  ) => Promise<LeaveUtilizationReportData>;
  pending: (access: OrganizationAccess) => Promise<LeavePendingReportData>;
}

export interface LeaveReportServiceOptions {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}

type ReportRequestRow = Prisma.LeaveRequestGetPayload<{
  include: {
    employee: { select: typeof leaveEmployeeSelect };
    leaveType: { select: typeof leaveTypeSummarySelect };
  };
}>;

function daysWithinRange(
  request: {
    calculation: Prisma.JsonValue;
    totalDays: Prisma.Decimal;
    isHalfDay: boolean;
  },
  from: string,
  to: string,
): number {
  const parsed = leaveCalculationSchema.safeParse(request.calculation);

  if (parsed.success) {
    const perDay = request.isHalfDay ? 0.5 : 1;
    return parsed.data.workingDates.reduce(
      (total, date) => (date >= from && date <= to ? total + perDay : total),
      0,
    );
  }

  return Number(request.totalDays);
}

function reportWhere(
  access: OrganizationAccess,
  query: LeaveReportQuery,
): Prisma.LeaveRequestWhereInput {
  return {
    organizationId: access.organizationId,
    status: { in: ['APPROVED', 'PENDING'] },
    startDate: { lte: parseIsoDateUtc(query.to) },
    endDate: { gte: parseIsoDateUtc(query.from) },
    ...(query.leaveTypeId ? { leaveTypeId: query.leaveTypeId } : {}),
    ...(query.departmentId ? { employee: { departmentId: query.departmentId } } : {}),
  };
}

async function loadReportRows(
  client: PrismaClient,
  access: OrganizationAccess,
  query: LeaveReportQuery,
): Promise<ReportRequestRow[]> {
  return client.leaveRequest.findMany({
    where: reportWhere(access, query),
    include: {
      employee: { select: leaveEmployeeSelect },
      leaveType: { select: leaveTypeSummarySelect },
    },
    orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
  });
}

export function createLeaveReportService({
  client,
  now = () => new Date(),
}: LeaveReportServiceOptions): LeaveReportService {
  return {
    async employees(access, query) {
      const rows = await loadReportRows(client, access, query);
      const grouped = new Map<
        string,
        {
          employee: LeaveEmployeeRecord;
          approvedDays: number;
          pendingDays: number;
          approvedRequests: number;
          pendingRequests: number;
        }
      >();

      for (const row of rows) {
        const existing = grouped.get(row.employeeId) ?? {
          employee: row.employee,
          approvedDays: 0,
          pendingDays: 0,
          approvedRequests: 0,
          pendingRequests: 0,
        };
        const days = daysWithinRange(row, query.from, query.to);

        if (row.status === 'APPROVED') {
          existing.approvedDays += days;
          existing.approvedRequests += 1;
        } else if (row.status === 'PENDING') {
          existing.pendingDays += days;
          existing.pendingRequests += 1;
        }

        grouped.set(row.employeeId, existing);
      }

      return {
        from: query.from,
        to: query.to,
        rows: [...grouped.values()]
          .filter((row) => row.approvedDays > 0 || row.pendingDays > 0)
          .map((row) => ({
            employee: toLeaveEmployee(row.employee),
            approvedDays: roundDays(row.approvedDays),
            pendingDays: roundDays(row.pendingDays),
            approvedRequests: row.approvedRequests,
            pendingRequests: row.pendingRequests,
          }))
          .sort((left, right) => {
            const dayDifference = right.approvedDays - left.approvedDays;
            if (dayDifference !== 0) {
              return dayDifference;
            }
            const lastDifference = left.employee.lastName.localeCompare(right.employee.lastName);
            return lastDifference !== 0
              ? lastDifference
              : left.employee.firstName.localeCompare(right.employee.firstName);
          }),
      };
    },

    async departments(access, query) {
      const rows = await loadReportRows(client, access, query);
      const grouped = new Map<
        string,
        {
          employee: LeaveEmployeeRecord;
          approvedDays: number;
          pendingDays: number;
          employees: Set<string>;
        }
      >();

      for (const row of rows) {
        const departmentId = row.employee.departmentId;
        const existing = grouped.get(departmentId) ?? {
          employee: row.employee,
          approvedDays: 0,
          pendingDays: 0,
          employees: new Set<string>(),
        };
        const days = daysWithinRange(row, query.from, query.to);

        if (row.status === 'APPROVED') {
          existing.approvedDays += days;
        } else if (row.status === 'PENDING') {
          existing.pendingDays += days;
        }

        existing.employees.add(row.employeeId);
        grouped.set(departmentId, existing);
      }

      return {
        from: query.from,
        to: query.to,
        rows: [...grouped.values()]
          .filter((row) => row.approvedDays > 0 || row.pendingDays > 0)
          .map((row) => ({
            department: toDepartmentSummary(row.employee.department),
            approvedDays: roundDays(row.approvedDays),
            pendingDays: roundDays(row.pendingDays),
            employees: row.employees.size,
          }))
          .sort((left, right) => right.approvedDays - left.approvedDays),
      };
    },

    async utilization(access, query) {
      const rows = await loadReportRows(client, access, query);
      const grouped = new Map<
        string,
        {
          leaveType: ReportRequestRow['leaveType'];
          approvedDays: number;
          approvedRequests: number;
          employees: Set<string>;
        }
      >();

      for (const row of rows) {
        if (row.status !== 'APPROVED') {
          continue;
        }

        const existing = grouped.get(row.leaveTypeId) ?? {
          leaveType: row.leaveType,
          approvedDays: 0,
          approvedRequests: 0,
          employees: new Set<string>(),
        };
        existing.approvedDays += daysWithinRange(row, query.from, query.to);
        existing.approvedRequests += 1;
        existing.employees.add(row.employeeId);
        grouped.set(row.leaveTypeId, existing);
      }

      return {
        from: query.from,
        to: query.to,
        rows: [...grouped.values()]
          .filter((row) => row.approvedRequests > 0)
          .map((row) => ({
            leaveType: toLeaveTypeSummary(row.leaveType),
            approvedDays: roundDays(row.approvedDays),
            approvedRequests: row.approvedRequests,
            employees: row.employees.size,
          }))
          .sort((left, right) => right.approvedDays - left.approvedDays),
      };
    },

    async pending(access) {
      const asOf = isoDateInTimeZone(now(), access.organization.timezone);
      const rows = await client.leaveRequest.findMany({
        where: { organizationId: access.organizationId, status: 'PENDING' },
        include: leaveRequestInclude,
        orderBy: [{ submittedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      const conflicts = await loadAttendanceConflicts(
        client,
        access.organizationId,
        rows.map((row) => ({
          id: row.id,
          employeeId: row.employeeId,
          calculation: row.calculation,
        })),
      );

      const byType = new Map<
        string,
        { leaveType: ReportRequestRow['leaveType']; requests: number; days: number }
      >();
      const byDepartment = new Map<
        string,
        {
          employee: LeaveEmployeeRecord;
          requests: number;
          days: number;
        }
      >();
      let totalDays = 0;

      for (const row of rows) {
        const days = Number(row.totalDays);
        totalDays += days;

        const typeEntry = byType.get(row.leaveTypeId) ?? {
          leaveType: row.leaveType,
          requests: 0,
          days: 0,
        };
        typeEntry.requests += 1;
        typeEntry.days += days;
        byType.set(row.leaveTypeId, typeEntry);

        const departmentEntry = byDepartment.get(row.employee.departmentId) ?? {
          employee: row.employee,
          requests: 0,
          days: 0,
        };
        departmentEntry.requests += 1;
        departmentEntry.days += days;
        byDepartment.set(row.employee.departmentId, departmentEntry);
      }

      return {
        asOf,
        totals: {
          requests: rows.length,
          days: roundDays(totalDays),
        },
        byLeaveType: [...byType.values()]
          .map((entry) => ({
            leaveType: toLeaveTypeSummary(entry.leaveType),
            requests: entry.requests,
            days: roundDays(entry.days),
          }))
          .sort((left, right) => right.days - left.days),
        byDepartment: [...byDepartment.values()]
          .map((entry) => ({
            department: toDepartmentSummary(entry.employee.department),
            requests: entry.requests,
            days: roundDays(entry.days),
          }))
          .sort((left, right) => right.days - left.days),
        requests: rows.map((row) => toLeaveRequest(row, conflicts.get(row.id) ?? [])),
      };
    },
  };
}
