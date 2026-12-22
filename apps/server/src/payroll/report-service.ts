import {
  API_ERROR_CODES,
  payrollCalculationSchema,
  uuidSchema,
  type PayrollCalculation,
  type PayrollComponentsReportData,
  type PayrollDepartmentReportData,
  type PayrollEmployeeReportData,
  type PayrollPaymentReportData,
  type PayrollPaymentStatus,
  type PayrollReportQuery,
  type PayrollReportRunRow,
  type PayrollSummaryReportData,
  type PayrollComparisonReportData,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { formatIsoDateUtc, parseIsoDateUtc } from '../attendance/time.js';
import { ApiError } from '../http/api-error.js';
import type { OrganizationAccess } from '../rbac/authorization.js';
import { parseDecimalToScaled, scaledToNumber } from './calculation.js';

const OUTPUT_PRECISION = 4;
const out = (value: bigint): number => scaledToNumber(value, OUTPUT_PRECISION);

interface ReportEmployee {
  employeeId: string;
  paymentStatus: PayrollPaymentStatus;
  grossEarnings: bigint;
  totalDeductions: bigint;
  netPay: bigint;
  adjustmentsNet: bigint;
  adjustedNetPay: bigint;
  calculation: PayrollCalculation;
}

interface ReportRun {
  id: string;
  runNumber: number;
  periodId: string;
  periodName: string;
  startDate: string;
  endDate: string;
  payDate: string;
  status: PayrollReportRunRow['status'];
  grossEarnings: bigint;
  totalDeductions: bigint;
  netPay: bigint;
  employees: ReportEmployee[];
}

function parseRunIds(raw: string | undefined): string[] | undefined {
  if (!raw) {
    return undefined;
  }
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return undefined;
  }
  if (parts.length > 50) {
    throw new ApiError(
      400,
      API_ERROR_CODES.BAD_REQUEST,
      'Provide at most 50 payroll run IDs in a report filter.',
    );
  }
  return [...new Set(parts.map((part) => uuidSchema.parse(part)))];
}

function runRow(run: ReportRun): PayrollReportRunRow {
  const paidCount = run.employees.filter((entry) => entry.paymentStatus === 'PAID').length;
  return {
    runId: run.id,
    runNumber: run.runNumber,
    periodId: run.periodId,
    periodName: run.periodName,
    startDate: run.startDate,
    endDate: run.endDate,
    payDate: run.payDate,
    status: run.status,
    employeeCount: run.employees.length,
    grossEarnings: out(run.grossEarnings),
    totalDeductions: out(run.totalDeductions),
    netPay: out(run.netPay),
    paidCount,
    pendingCount: run.employees.length - paidCount,
  };
}

function sumBy<T>(items: T[], selector: (item: T) => bigint): bigint {
  return items.reduce((sum, item) => sum + selector(item), 0n);
}

export interface PayrollReportService {
  summary: (
    access: OrganizationAccess,
    query: PayrollReportQuery,
  ) => Promise<PayrollSummaryReportData>;
  employees: (
    access: OrganizationAccess,
    query: PayrollReportQuery,
  ) => Promise<PayrollEmployeeReportData>;
  departments: (
    access: OrganizationAccess,
    query: PayrollReportQuery,
  ) => Promise<PayrollDepartmentReportData>;
  components: (
    access: OrganizationAccess,
    query: PayrollReportQuery,
  ) => Promise<PayrollComponentsReportData>;
  payments: (
    access: OrganizationAccess,
    query: PayrollReportQuery,
  ) => Promise<PayrollPaymentReportData>;
  comparison: (
    access: OrganizationAccess,
    query: PayrollReportQuery,
  ) => Promise<PayrollComparisonReportData>;
}

export function createPayrollReportService({
  client,
}: {
  client: PrismaClient;
}): PayrollReportService {
  async function loadRuns(
    access: OrganizationAccess,
    query: PayrollReportQuery,
  ): Promise<ReportRun[]> {
    const runIds = parseRunIds(query.runIds);
    const where: Prisma.PayrollRunWhereInput = {
      organizationId: access.organizationId,
      status: { in: ['APPROVED', 'PAID'] },
    };
    if (query.periodId) {
      where.periodId = query.periodId;
    }
    if (runIds) {
      where.id = { in: runIds };
    }
    if (query.from || query.to) {
      where.period = {
        ...(query.from ? { endDate: { gte: parseIsoDateUtc(query.from) } } : {}),
        ...(query.to ? { startDate: { lte: parseIsoDateUtc(query.to) } } : {}),
      };
    }

    const records = await client.payrollRun.findMany({
      where,
      include: {
        period: {
          select: { id: true, name: true, startDate: true, endDate: true, payDate: true },
        },
        employees: {
          select: {
            employeeId: true,
            paymentStatus: true,
            grossEarnings: true,
            totalDeductions: true,
            netPay: true,
            adjustmentsNet: true,
            calculation: true,
          },
        },
      },
    });

    const runs = records.map((record) => {
      const employees: ReportEmployee[] = record.employees.map((entry) => {
        const calculation = payrollCalculationSchema.parse(entry.calculation);
        const netPay = parseDecimalToScaled(String(entry.netPay));
        const adjustmentsNet = parseDecimalToScaled(String(entry.adjustmentsNet));
        const adjusted = netPay + adjustmentsNet;
        return {
          employeeId: entry.employeeId,
          paymentStatus: entry.paymentStatus,
          grossEarnings: parseDecimalToScaled(String(entry.grossEarnings)),
          totalDeductions: parseDecimalToScaled(String(entry.totalDeductions)),
          netPay,
          adjustmentsNet,
          adjustedNetPay: adjusted < 0n ? 0n : adjusted,
          calculation,
        };
      });
      return {
        id: record.id,
        runNumber: record.runNumber,
        periodId: record.period.id,
        periodName: record.period.name,
        startDate: formatIsoDateUtc(record.period.startDate),
        endDate: formatIsoDateUtc(record.period.endDate),
        payDate: formatIsoDateUtc(record.period.payDate),
        status: record.status,
        grossEarnings: parseDecimalToScaled(String(record.totalGross)),
        totalDeductions: parseDecimalToScaled(String(record.totalDeductions)),
        netPay: parseDecimalToScaled(String(record.totalNet)),
        employees,
      } satisfies ReportRun;
    });

    return runs.sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        a.runNumber - b.runNumber ||
        a.id.localeCompare(b.id),
    );
  }

  return {
    async summary(access, query) {
      const runs = await loadRuns(access, query);
      const rows = runs.map(runRow);
      const entries = runs.flatMap((run) => run.employees);
      const paid = entries.filter((entry) => entry.paymentStatus === 'PAID');
      const pending = entries.filter((entry) => entry.paymentStatus !== 'PAID');
      return {
        rows,
        totals: {
          runs: runs.length,
          employees: entries.length,
          grossEarnings: out(sumBy(entries, (entry) => entry.grossEarnings)),
          totalDeductions: out(sumBy(entries, (entry) => entry.totalDeductions)),
          netPay: out(sumBy(entries, (entry) => entry.netPay)),
          paidAmount: out(sumBy(paid, (entry) => entry.adjustedNetPay)),
          pendingAmount: out(sumBy(pending, (entry) => entry.adjustedNetPay)),
        },
      };
    },

    async employees(access, query) {
      const runs = await loadRuns(access, query);
      const groups = new Map<
        string,
        {
          employee: PayrollCalculation['employee'];
          periods: number;
          grossEarnings: bigint;
          totalDeductions: bigint;
          netPay: bigint;
          paidAmount: bigint;
          pendingAmount: bigint;
        }
      >();

      for (const run of runs) {
        for (const entry of run.employees) {
          const existing = groups.get(entry.employeeId) ?? {
            employee: entry.calculation.employee,
            periods: 0,
            grossEarnings: 0n,
            totalDeductions: 0n,
            netPay: 0n,
            paidAmount: 0n,
            pendingAmount: 0n,
          };
          existing.periods += 1;
          existing.grossEarnings += entry.grossEarnings;
          existing.totalDeductions += entry.totalDeductions;
          existing.netPay += entry.netPay;
          if (entry.paymentStatus === 'PAID') {
            existing.paidAmount += entry.adjustedNetPay;
          } else {
            existing.pendingAmount += entry.adjustedNetPay;
          }
          groups.set(entry.employeeId, existing);
        }
      }

      const rows = [...groups.values()]
        .sort(
          (a, b) =>
            a.employee.lastName.localeCompare(b.employee.lastName) ||
            a.employee.firstName.localeCompare(b.employee.firstName) ||
            a.employee.employeeNumber.localeCompare(b.employee.employeeNumber),
        )
        .map((group) => ({
          employee: group.employee,
          periods: group.periods,
          grossEarnings: out(group.grossEarnings),
          totalDeductions: out(group.totalDeductions),
          netPay: out(group.netPay),
          paidAmount: out(group.paidAmount),
          pendingAmount: out(group.pendingAmount),
        }));

      return {
        rows,
        totals: {
          employees: rows.length,
          grossEarnings: out(sumBy([...groups.values()], (group) => group.grossEarnings)),
          totalDeductions: out(sumBy([...groups.values()], (group) => group.totalDeductions)),
          netPay: out(sumBy([...groups.values()], (group) => group.netPay)),
          paidAmount: out(sumBy([...groups.values()], (group) => group.paidAmount)),
          pendingAmount: out(sumBy([...groups.values()], (group) => group.pendingAmount)),
        },
      };
    },

    async departments(access, query) {
      const runs = await loadRuns(access, query);
      const allEmployees = new Set<string>();
      const groups = new Map<
        string,
        {
          department: PayrollCalculation['employee']['department'];
          employeeIds: Set<string>;
          grossEarnings: bigint;
          totalDeductions: bigint;
          netPay: bigint;
          paidAmount: bigint;
        }
      >();

      for (const run of runs) {
        for (const entry of run.employees) {
          allEmployees.add(entry.employeeId);
          const department = entry.calculation.employee.department;
          const existing = groups.get(department.id) ?? {
            department,
            employeeIds: new Set<string>(),
            grossEarnings: 0n,
            totalDeductions: 0n,
            netPay: 0n,
            paidAmount: 0n,
          };
          existing.employeeIds.add(entry.employeeId);
          existing.grossEarnings += entry.grossEarnings;
          existing.totalDeductions += entry.totalDeductions;
          existing.netPay += entry.netPay;
          if (entry.paymentStatus === 'PAID') {
            existing.paidAmount += entry.adjustedNetPay;
          }
          groups.set(department.id, existing);
        }
      }

      const groupsList = [...groups.values()].sort((a, b) =>
        a.department.name.localeCompare(b.department.name),
      );
      return {
        rows: groupsList.map((group) => ({
          department: group.department,
          employees: group.employeeIds.size,
          grossEarnings: out(group.grossEarnings),
          totalDeductions: out(group.totalDeductions),
          netPay: out(group.netPay),
          paidAmount: out(group.paidAmount),
        })),
        totals: {
          employees: allEmployees.size,
          grossEarnings: out(sumBy(groupsList, (group) => group.grossEarnings)),
          totalDeductions: out(sumBy(groupsList, (group) => group.totalDeductions)),
          netPay: out(sumBy(groupsList, (group) => group.netPay)),
          paidAmount: out(sumBy(groupsList, (group) => group.paidAmount)),
        },
      };
    },

    async components(access, query) {
      const runs = await loadRuns(access, query);
      const entries = runs.flatMap((run) => run.employees);
      const earnings = new Map<
        string,
        { code: string; name: string; amount: bigint; occurrences: number }
      >();
      const deductions = new Map<
        string,
        { code: string; name: string; amount: bigint; occurrences: number }
      >();

      for (const entry of entries) {
        for (const line of entry.calculation.earnings) {
          const group = earnings.get(line.code) ?? {
            code: line.code,
            name: line.name,
            amount: 0n,
            occurrences: 0,
          };
          group.amount += parseDecimalToScaled(line.amount);
          group.occurrences += 1;
          earnings.set(line.code, group);
        }
        for (const line of entry.calculation.deductions) {
          const group = deductions.get(line.code) ?? {
            code: line.code,
            name: line.name,
            amount: 0n,
            occurrences: 0,
          };
          group.amount += parseDecimalToScaled(line.amount);
          group.occurrences += 1;
          deductions.set(line.code, group);
        }
      }

      const toRows = (
        map: Map<string, { code: string; name: string; amount: bigint; occurrences: number }>,
      ) =>
        [...map.values()]
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((group) => ({
            code: group.code,
            name: group.name,
            amount: out(group.amount),
            occurrences: group.occurrences,
          }));

      return {
        earnings: toRows(earnings),
        deductions: toRows(deductions),
        totals: {
          grossEarnings: out(sumBy(entries, (entry) => entry.grossEarnings)),
          totalDeductions: out(sumBy(entries, (entry) => entry.totalDeductions)),
          netPay: out(sumBy(entries, (entry) => entry.netPay)),
        },
      };
    },

    async payments(access, query) {
      const runs = await loadRuns(access, query);
      const entries = runs.flatMap((run) => run.employees);
      const statuses: PayrollPaymentStatus[] = ['PENDING', 'FAILED', 'PAID'];
      const buckets = new Map<
        PayrollPaymentStatus,
        { employees: number; netPay: bigint; adjustedNetPay: bigint }
      >(statuses.map((status) => [status, { employees: 0, netPay: 0n, adjustedNetPay: 0n }]));
      for (const entry of entries) {
        const bucket = buckets.get(entry.paymentStatus);
        if (!bucket) {
          continue;
        }
        bucket.employees += 1;
        bucket.netPay += entry.netPay;
        bucket.adjustedNetPay += entry.adjustedNetPay;
      }
      const rows = statuses.map((status) => {
        const bucket = buckets.get(status) ?? {
          employees: 0,
          netPay: 0n,
          adjustedNetPay: 0n,
        };
        return {
          paymentStatus: status,
          employees: bucket.employees,
          netPay: out(bucket.netPay),
          adjustedNetPay: out(bucket.adjustedNetPay),
        };
      });
      const allBuckets = [...buckets.values()];
      return {
        rows,
        totals: {
          employees: entries.length,
          netPay: out(sumBy(allBuckets, (bucket) => bucket.netPay)),
          adjustedNetPay: out(sumBy(allBuckets, (bucket) => bucket.adjustedNetPay)),
        },
      };
    },

    async comparison(access, query) {
      const runs = await loadRuns(access, query);
      const rows = runs.map(runRow);
      const deltas: PayrollComparisonReportData['deltas'] = [];
      for (let index = 1; index < runs.length; index += 1) {
        const previous = runs[index - 1];
        const current = runs[index];
        if (!previous || !current) {
          continue;
        }
        deltas.push({
          fromRunId: previous.id,
          toRunId: current.id,
          grossDelta: out(current.grossEarnings - previous.grossEarnings),
          deductionsDelta: out(current.totalDeductions - previous.totalDeductions),
          netDelta: out(current.netPay - previous.netPay),
          employeeDelta: current.employees.length - previous.employees.length,
        });
      }
      return { rows, deltas };
    },
  };
}
