import {
  API_ERROR_CODES,
  leaveCalculationSchema,
  type PayrollCalculation,
  type PayrollPolicy,
  type PayrollPreviewData,
  type PayrollValidationIssue,
} from '@peoplecore/shared';
import type { RbacDatabase } from '../rbac/authorization.js';
import { formatIsoDateUtc, parseIsoDateUtc } from '../attendance/time.js';
import {
  calculatePayroll,
  PayrollCalculationError,
  parseDecimalToScaled,
  scaledToNumber,
  type PayrollCompensationSegmentInput,
} from './calculation.js';
import {
  payrollEmployeeSelect,
  toPayrollEmployeeSnapshot,
  toPayrollPeriod,
  type PayrollPeriodRecord,
} from './common.js';

export interface RunPreviewBuild {
  preview: PayrollPreviewData;
  calculations: Map<string, PayrollCalculation>;
}

interface BuildRunPreviewOptions {
  organizationId: string;
  period: PayrollPeriodRecord;
  policy: PayrollPolicy;
  exclusions: Array<{ employeeId: string; reason: string }>;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function fallbackWorkingDates(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

/**
 * Build a payroll preview for a period without persisting any employee lines.
 * When invoked inside the processing transaction the same deterministic
 * engine output is written as the immutable run snapshot.
 */
export async function buildRunPreview(
  database: RbacDatabase,
  options: BuildRunPreviewOptions,
): Promise<RunPreviewBuild> {
  const { organizationId, period, policy, exclusions } = options;
  const periodStart = formatIsoDateUtc(period.startDate);
  const periodEnd = formatIsoDateUtc(period.endDate);
  const exclusionMap = new Map(exclusions.map((entry) => [entry.employeeId, entry.reason]));

  const employees = await database.employee.findMany({
    where: {
      organizationId,
      joiningDate: { lte: parseIsoDateUtc(periodEnd) },
      OR: [
        { employmentEndDate: null },
        { employmentEndDate: { gte: parseIsoDateUtc(periodStart) } },
      ],
    },
    select: payrollEmployeeSelect,
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
  });

  const employeeIds = employees.map((employee) => employee.id);
  const compensationRows = employeeIds.length
    ? await database.employeeCompensation.findMany({
        where: {
          organizationId,
          employeeId: { in: employeeIds },
          effectiveFrom: { lte: parseIsoDateUtc(periodEnd) },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: parseIsoDateUtc(periodStart) } }],
        },
        include: {
          salaryStructure: {
            include: {
              components: { orderBy: [{ sequence: 'asc' }, { code: 'asc' }] },
            },
          },
        },
        orderBy: { effectiveFrom: 'asc' },
      })
    : [];

  const attendanceRows = employeeIds.length
    ? await database.attendanceRecord.findMany({
        where: {
          organizationId,
          employeeId: { in: employeeIds },
          attendanceDate: {
            gte: parseIsoDateUtc(periodStart),
            lte: parseIsoDateUtc(periodEnd),
          },
        },
        select: {
          employeeId: true,
          attendanceDate: true,
          status: true,
          lateMinutes: true,
        },
      })
    : [];

  const leaveRows = employeeIds.length
    ? await database.leaveRequest.findMany({
        where: {
          organizationId,
          employeeId: { in: employeeIds },
          status: 'APPROVED',
          startDate: { lte: parseIsoDateUtc(periodEnd) },
          endDate: { gte: parseIsoDateUtc(periodStart) },
        },
        select: {
          id: true,
          employeeId: true,
          isHalfDay: true,
          startDate: true,
          endDate: true,
          calculation: true,
          leaveType: { select: { isPaid: true } },
        },
      })
    : [];

  const segmentsByEmployee = new Map<string, PayrollCompensationSegmentInput[]>();
  for (const row of compensationRows) {
    const list = segmentsByEmployee.get(row.employeeId) ?? [];
    list.push({
      compensationId: row.id,
      monthlySalary: Number(row.monthlySalary),
      effectiveFrom: formatIsoDateUtc(row.effectiveFrom),
      effectiveTo: row.effectiveTo ? formatIsoDateUtc(row.effectiveTo) : null,
      structure: {
        id: row.salaryStructure.id,
        name: row.salaryStructure.name,
        code: row.salaryStructure.code,
        effectiveFrom: formatIsoDateUtc(row.salaryStructure.effectiveFrom),
        effectiveTo: row.salaryStructure.effectiveTo
          ? formatIsoDateUtc(row.salaryStructure.effectiveTo)
          : null,
        isActive: row.salaryStructure.isActive,
        components: row.salaryStructure.components.map((component) => ({
          id: component.id,
          code: component.code,
          name: component.name,
          type: component.type,
          calculationType: component.calculationType,
          amount: Number(component.amount),
          percentage: Number(component.percentage),
          percentageBase: component.percentageBase,
          isBasic: component.isBasic,
          prorationEligible: component.prorationEligible,
          appliesToEmploymentTypes: component.appliesToEmploymentTypes,
          sequence: component.sequence,
          isActive: component.isActive,
          notes: component.notes,
        })),
      },
    });
    segmentsByEmployee.set(row.employeeId, list);
  }

  const attendanceByEmployee = new Map<
    string,
    Array<{
      attendanceDate: string;
      status: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'ON_LEAVE' | 'HOLIDAY' | 'WEEKLY_OFF';
      lateMinutes: number;
    }>
  >();
  for (const row of attendanceRows) {
    const list = attendanceByEmployee.get(row.employeeId) ?? [];
    list.push({
      attendanceDate: formatIsoDateUtc(row.attendanceDate),
      status: row.status,
      lateMinutes: row.lateMinutes,
    });
    attendanceByEmployee.set(row.employeeId, list);
  }

  const leaveByEmployee = new Map<
    string,
    Array<{ id: string; isPaid: boolean; isHalfDay: boolean; workingDates: string[] }>
  >();
  for (const row of leaveRows) {
    const parsed = leaveCalculationSchema.safeParse(row.calculation);
    const workingDates = parsed.success
      ? parsed.data.workingDates
      : fallbackWorkingDates(formatIsoDateUtc(row.startDate), formatIsoDateUtc(row.endDate));
    const list = leaveByEmployee.get(row.employeeId) ?? [];
    list.push({
      id: row.id,
      isPaid: row.leaveType.isPaid,
      isHalfDay: row.isHalfDay,
      workingDates,
    });
    leaveByEmployee.set(row.employeeId, list);
  }

  const previewEmployees: PayrollPreviewData['employees'] = [];
  const errors: PayrollValidationIssue[] = [];
  const warnings: PayrollValidationIssue[] = [];
  const calculations = new Map<string, PayrollCalculation>();

  for (const employee of employees) {
    const snapshot = toPayrollEmployeeSnapshot(employee);
    const fullName = `${employee.firstName} ${employee.lastName}`;
    const exclusionReason = exclusionMap.get(employee.id);

    if (exclusionReason !== undefined) {
      previewEmployees.push({
        employee: snapshot,
        included: false,
        exclusionReason,
        error: null,
        calculation: null,
      });
      continue;
    }

    try {
      const calculation = calculatePayroll({
        employee: {
          id: employee.id,
          employeeNumber: employee.employeeNumber,
          firstName: employee.firstName,
          lastName: employee.lastName,
          status: employee.status,
          employmentType: employee.employmentType,
          joiningDate: snapshot.joiningDate,
          employmentEndDate: snapshot.employmentEndDate,
          department: snapshot.department,
        },
        period: {
          startDate: periodStart,
          endDate: periodEnd,
          payDate: formatIsoDateUtc(period.payDate),
        },
        policy: {
          currency: policy.currency,
          currencyPrecision: policy.currencyPrecision,
          roundingMode: policy.roundingMode,
          frequency: policy.frequency,
          payBasis: policy.payBasis,
          fixedMonthDays: policy.fixedMonthDays,
          absenceDeductionEnabled: policy.absenceDeductionEnabled,
          lateDeductionEnabled: policy.lateDeductionEnabled,
          lateGraceMinutes: policy.lateGraceMinutes,
          lateOccurrencesPerDay: policy.lateOccurrencesPerDay,
          unpaidLeaveDeductionEnabled: policy.unpaidLeaveDeductionEnabled,
        },
        segments: segmentsByEmployee.get(employee.id) ?? [],
        attendanceRecords: attendanceByEmployee.get(employee.id) ?? [],
        leaveRequests: leaveByEmployee.get(employee.id) ?? [],
      });

      calculations.set(employee.id, calculation);
      previewEmployees.push({
        employee: snapshot,
        included: true,
        exclusionReason: null,
        error: null,
        calculation,
      });
      for (const warning of calculation.warnings) {
        warnings.push({
          employeeId: employee.id,
          employeeName: fullName,
          code: 'PAYROLL_WARNING',
          message: warning,
        });
      }
    } catch (error) {
      if (!(error instanceof PayrollCalculationError)) {
        throw error;
      }
      errors.push({
        employeeId: employee.id,
        employeeName: fullName,
        code: error.code,
        message: error.message,
      });
      previewEmployees.push({
        employee: snapshot,
        included: true,
        exclusionReason: null,
        error: error.message,
        calculation: null,
      });
    }
  }

  if (calculations.size === 0 && errors.length === 0) {
    errors.push({
      employeeId: null,
      employeeName: null,
      code: API_ERROR_CODES.PAYROLL_RUN_NO_EMPLOYEES,
      message: 'No included employees remain for this payroll period.',
    });
  }

  let grossSum = 0n;
  let deductionSum = 0n;
  let netSum = 0n;
  for (const calculation of calculations.values()) {
    grossSum += parseDecimalToScaled(calculation.grossEarnings);
    deductionSum += parseDecimalToScaled(calculation.totalDeductions);
    netSum += parseDecimalToScaled(calculation.netPay);
  }

  return {
    calculations,
    preview: {
      period: toPayrollPeriod(period),
      policy,
      employees: previewEmployees,
      errors,
      warnings,
      totals: {
        employeeCount: calculations.size,
        grossEarnings: scaledToNumber(grossSum, policy.currencyPrecision),
        totalDeductions: scaledToNumber(deductionSum, policy.currencyPrecision),
        netPay: scaledToNumber(netSum, policy.currencyPrecision),
      },
      canProcess: errors.length === 0 && calculations.size > 0,
    },
  };
}
