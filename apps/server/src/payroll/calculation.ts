import type {
  EmployeeReference,
  EmploymentStatus,
  EmploymentType,
  PayrollCalculation,
  PayrollCalculationLine,
  PayrollRoundingMode,
  PayrollPolicy,
  PayrollPayBasis,
} from '@peoplecore/shared';
import { daysBetweenIsoDates } from '../attendance/time.js';

/**
 * Deterministic, decimal-safe payroll calculation engine.
 *
 * All money math is performed with BigInt values scaled by 10^8. Numbers only
 * cross the boundary when reading inputs and when rounding final component
 * lines/totals to the policy's currency precision. Statutory rates are never
 * baked in: only the components configured on the employee's salary structures
 * are evaluated.
 */

export class PayrollCalculationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'PayrollCalculationError';
    this.code = code;
  }
}

const SCALE_DIGITS = 8;
const SCALE = 100_000_000n;
const PERCENT_DIVISOR = 100n * SCALE;

export type PayrollComponentConfig = {
  id: string;
  code: string;
  name: string;
  type: 'EARNING' | 'DEDUCTION';
  calculationType: 'FIXED' | 'PERCENTAGE';
  amount: string | number;
  percentage: string | number;
  percentageBase: 'BASIC' | 'GROSS_EARNINGS' | null;
  isBasic: boolean;
  prorationEligible: boolean;
  appliesToEmploymentTypes: EmploymentType[];
  sequence: number;
  isActive: boolean;
  notes?: string | null;
};

export type PayrollStructureConfig = {
  id: string;
  name: string;
  code: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  components: PayrollComponentConfig[];
};

export type PayrollCompensationSegmentInput = {
  compensationId: string;
  monthlySalary: string | number;
  effectiveFrom: string;
  effectiveTo: string | null;
  structure: PayrollStructureConfig;
};

export type PayrollAttendanceInput = {
  attendanceDate: string;
  status: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'ON_LEAVE' | 'HOLIDAY' | 'WEEKLY_OFF';
  lateMinutes: number;
};

export type PayrollLeaveInput = {
  id: string;
  isPaid: boolean;
  isHalfDay: boolean;
  workingDates: string[];
};

export type PayrollPolicyConfig = Pick<
  PayrollPolicy,
  | 'currency'
  | 'currencyPrecision'
  | 'roundingMode'
  | 'frequency'
  | 'payBasis'
  | 'fixedMonthDays'
  | 'absenceDeductionEnabled'
  | 'lateDeductionEnabled'
  | 'lateGraceMinutes'
  | 'lateOccurrencesPerDay'
  | 'unpaidLeaveDeductionEnabled'
>;

export type PayrollEmployeeConfig = {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  status: EmploymentStatus;
  employmentType: EmploymentType;
  joiningDate: string;
  employmentEndDate: string | null;
  department: { id: string; name: string; code: string; isActive: boolean };
};

export type PayrollCalculationInput = {
  employee: PayrollEmployeeConfig;
  period: { startDate: string; endDate: string; payDate: string };
  policy: PayrollPolicyConfig;
  segments: PayrollCompensationSegmentInput[];
  attendanceRecords: PayrollAttendanceInput[];
  leaveRequests: PayrollLeaveInput[];
};

export function parseDecimalToScaled(value: string | number): bigint {
  const raw = typeof value === 'number' ? formatPlainNumber(value) : value.trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(raw)) {
    throw new PayrollCalculationError('PAYROLL_POLICY_INVALID', `Invalid decimal value: ${raw}.`);
  }
  const negative = raw.startsWith('-');
  const unsigned = raw.replace(/^[+-]/, '');
  const [whole = '0', fraction = ''] = unsigned.split('.');
  const padded = `${fraction}${'0'.repeat(SCALE_DIGITS)}`.slice(0, SCALE_DIGITS);
  const scaled = BigInt(whole || '0') * SCALE + BigInt(padded || '0');
  return negative ? -scaled : scaled;
}

function formatPlainNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new PayrollCalculationError('PAYROLL_POLICY_INVALID', 'Invalid numeric value.');
  }
  const raw = String(value);
  if (!raw.includes('e') && !raw.includes('E')) {
    return raw;
  }
  return value.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
}

export function roundScaled(value: bigint, precision: number, mode: PayrollRoundingMode): bigint {
  const targetFactor = 10n ** BigInt(SCALE_DIGITS - precision);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const quotient = absolute / targetFactor;
  const remainder = absolute % targetFactor;

  let rounded = quotient;
  if (remainder !== 0n) {
    const doubled = remainder * 2n;
    if (mode === 'FLOOR') {
      rounded = negative ? quotient + 1n : quotient;
    } else if (mode === 'CEIL') {
      rounded = negative ? quotient : quotient + 1n;
    } else if (doubled > targetFactor) {
      rounded = quotient + 1n;
    } else if (doubled === targetFactor) {
      if (mode === 'HALF_UP') {
        rounded = quotient + 1n;
      } else if (mode === 'HALF_EVEN') {
        rounded = quotient % 2n === 0n ? quotient : quotient + 1n;
      }
    }
  }

  return (negative ? -rounded : rounded) * targetFactor;
}

export function scaledToNumber(value: bigint, precision: number): number {
  const factor = 10n ** BigInt(SCALE_DIGITS - precision);
  const rounded = value / factor;
  const negative = rounded < 0n;
  const absolute = negative ? -rounded : rounded;
  const divisor = 10n ** BigInt(precision);
  const whole = absolute / divisor;
  const fraction = absolute % divisor;
  const text =
    precision === 0 ? `${whole}` : `${whole}.${fraction.toString().padStart(precision, '0')}`;
  const result = Number(text);
  return negative ? -result : result;
}

function multiplyDivide(a: bigint, b: bigint, divisor: bigint): bigint {
  return (a * b) / divisor;
}

function addIsoDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function inclusiveDays(start: string, end: string): number {
  return daysBetweenIsoDates(start, end) + 1;
}

function maxIso(a: string, b: string): string {
  return a >= b ? a : b;
}

function minIso(a: string, b: string): string {
  return a <= b ? a : b;
}

function assertPolicy(policy: PayrollPolicyConfig): void {
  if (
    !/^[A-Z]{3}$/.test(policy.currency) ||
    policy.currencyPrecision < 0 ||
    policy.currencyPrecision > 4 ||
    policy.fixedMonthDays < 1 ||
    policy.fixedMonthDays > 31 ||
    policy.lateOccurrencesPerDay < 1
  ) {
    throw new PayrollCalculationError(
      'PAYROLL_POLICY_INVALID',
      'The payroll policy contains invalid currency, precision, or pay-basis settings.',
    );
  }
}

interface ClippedSegment {
  compensationId: string;
  structure: PayrollStructureConfig;
  monthlySalary: bigint;
  start: string;
  end: string;
  days: number;
  baseUnits: bigint;
  unpaidUnits: bigint;
}

interface DeductionDate {
  units: bigint;
  reason: string;
}

/**
 * Calculate one employee's payroll for one period. Throws
 * PayrollCalculationError for invalid/missing compensation or structures; the
 * caller can surface these as validation issues in previews or block runs.
 */
export function calculatePayroll(input: PayrollCalculationInput): PayrollCalculation {
  const { policy, employee, period } = input;
  assertPolicy(policy);

  const employedStart = maxIso(period.startDate, employee.joiningDate);
  const employedEnd = minIso(period.endDate, employee.employmentEndDate ?? period.endDate);
  if (employedStart > employedEnd) {
    throw new PayrollCalculationError(
      'PAYROLL_INVALID_COMPENSATION',
      'The employee is not employed during this payroll period.',
    );
  }

  const periodDays = inclusiveDays(period.startDate, period.endDate);
  if (periodDays <= 0) {
    throw new PayrollCalculationError('PAYROLL_POLICY_INVALID', 'The payroll period is invalid.');
  }

  const employedDays = inclusiveDays(employedStart, employedEnd);
  const denominatorDays = policy.payBasis === 'FIXED_30_DAYS' ? policy.fixedMonthDays : periodDays;
  const fullPeriod = employedStart === period.startDate && employedEnd === period.endDate;
  const employedUnits =
    policy.payBasis === 'FIXED_30_DAYS' && fullPeriod
      ? denominatorDays
      : policy.payBasis === 'FIXED_30_DAYS'
        ? Math.min(employedDays, denominatorDays)
        : employedDays;

  if (input.segments.length === 0) {
    throw new PayrollCalculationError(
      'PAYROLL_MISSING_COMPENSATION',
      'No compensation is assigned for the payroll period.',
    );
  }

  const orderedSegments = [...input.segments].sort((a, b) =>
    a.effectiveFrom.localeCompare(b.effectiveFrom),
  );
  const clippedSegments: ClippedSegment[] = [];

  for (const segment of orderedSegments) {
    const segmentStart = maxIso(employedStart, segment.effectiveFrom);
    const segmentEnd = minIso(employedEnd, segment.effectiveTo ?? employedEnd);
    if (segmentStart > segmentEnd) {
      continue;
    }

    if (!segment.structure.isActive) {
      throw new PayrollCalculationError(
        'PAYROLL_INVALID_COMPENSATION',
        `Salary structure ${segment.structure.code} is inactive.`,
      );
    }

    if (
      segment.structure.effectiveFrom > segmentStart ||
      (segment.structure.effectiveTo !== null && segment.structure.effectiveTo < segmentEnd)
    ) {
      throw new PayrollCalculationError(
        'PAYROLL_INVALID_COMPENSATION',
        `Salary structure ${segment.structure.code} is not effective for the assigned period.`,
      );
    }

    const salary = parseDecimalToScaled(segment.monthlySalary);
    if (salary <= 0n) {
      throw new PayrollCalculationError(
        'PAYROLL_INVALID_COMPENSATION',
        'Monthly salary must be greater than zero.',
      );
    }

    const days = inclusiveDays(segmentStart, segmentEnd);
    const baseUnits = multiplyDivide(
      BigInt(days) * SCALE,
      BigInt(employedUnits) * SCALE,
      BigInt(employedDays) * SCALE,
    );

    clippedSegments.push({
      compensationId: segment.compensationId,
      structure: segment.structure,
      monthlySalary: salary,
      start: segmentStart,
      end: segmentEnd,
      days,
      baseUnits,
      unpaidUnits: 0n,
    });
  }

  if (clippedSegments.length === 0) {
    throw new PayrollCalculationError(
      'PAYROLL_MISSING_COMPENSATION',
      'No compensation covers the employee within the payroll period.',
    );
  }

  // Require continuous, non-overlapping coverage across all employed dates.
  let coverageCursor = employedStart;
  for (const segment of clippedSegments) {
    if (segment.start < coverageCursor) {
      throw new PayrollCalculationError(
        'PAYROLL_INVALID_COMPENSATION',
        'Compensation revisions overlap within the payroll period.',
      );
    }
    if (segment.start > coverageCursor) {
      throw new PayrollCalculationError(
        'PAYROLL_MISSING_COMPENSATION',
        `Compensation does not cover ${coverageCursor} to ${addIsoDays(segment.start, -1)}.`,
      );
    }
    coverageCursor = addIsoDays(segment.end, 1);
  }
  if (coverageCursor <= employedEnd) {
    throw new PayrollCalculationError(
      'PAYROLL_MISSING_COMPENSATION',
      `Compensation does not cover ${coverageCursor} to ${employedEnd}.`,
    );
  }

  const inRange = (date: string): boolean => date >= employedStart && date <= employedEnd;
  const leaveDates = new Set<string>();
  const deductionDates = new Map<string, DeductionDate>();
  const addDateDeduction = (date: string, units: bigint, reason: string): void => {
    if (!inRange(date)) {
      return;
    }
    const existing = deductionDates.get(date);
    if (existing) {
      if (units > existing.units) {
        deductionDates.set(date, { units, reason });
      }
      return;
    }
    deductionDates.set(date, { units, reason });
  };

  let paidLeaveDayUnits = 0n;
  let unpaidLeaveDayUnits = 0n;
  let sawUnpaidLeave = false;

  for (const leave of input.leaveRequests) {
    const unitsPerDate = leave.isHalfDay ? SCALE / 2n : SCALE;
    for (const date of leave.workingDates) {
      if (!inRange(date)) {
        continue;
      }
      leaveDates.add(date);
      if (leave.isPaid) {
        paidLeaveDayUnits += unitsPerDate;
      } else {
        unpaidLeaveDayUnits += unitsPerDate;
        sawUnpaidLeave = true;
        if (policy.unpaidLeaveDeductionEnabled) {
          const dayUnits = leave.isHalfDay ? SCALE / 2n : SCALE;
          addDateDeduction(date, dayUnits, 'UNPAID_LEAVE');
        }
      }
    }
  }

  let presentDays = 0;
  let rawAbsentDays = 0;
  let rawHalfDays = 0;
  let holidayDays = 0;
  let weeklyOffDays = 0;
  let lateOccurrences = 0;

  for (const record of input.attendanceRecords) {
    if (!inRange(record.attendanceDate)) {
      continue;
    }
    switch (record.status) {
      case 'PRESENT':
        presentDays += 1;
        break;
      case 'LATE':
        presentDays += 1;
        break;
      case 'HALF_DAY':
        rawHalfDays += 1;
        if (
          policy.absenceDeductionEnabled &&
          !deductionDates.has(record.attendanceDate) &&
          !leaveDates.has(record.attendanceDate)
        ) {
          addDateDeduction(record.attendanceDate, SCALE / 2n, 'HALF_DAY_ATTENDANCE');
        }
        break;
      case 'ABSENT':
        rawAbsentDays += 1;
        if (
          policy.absenceDeductionEnabled &&
          !deductionDates.has(record.attendanceDate) &&
          !leaveDates.has(record.attendanceDate)
        ) {
          addDateDeduction(record.attendanceDate, SCALE, 'ABSENT_ATTENDANCE');
        }
        break;
      case 'HOLIDAY':
        holidayDays += 1;
        break;
      case 'WEEKLY_OFF':
        weeklyOffDays += 1;
        break;
      case 'ON_LEAVE':
        break;
    }
  }

  // Late occurrences are counted after all per-date deductions are known so the
  // result is independent of attendance record ordering.
  if (policy.lateDeductionEnabled) {
    const qualifyingLateDates = new Set<string>();
    for (const record of input.attendanceRecords) {
      if (
        record.status === 'LATE' &&
        inRange(record.attendanceDate) &&
        record.lateMinutes > policy.lateGraceMinutes &&
        !deductionDates.has(record.attendanceDate) &&
        !leaveDates.has(record.attendanceDate)
      ) {
        qualifyingLateDates.add(record.attendanceDate);
      }
    }
    lateOccurrences = qualifyingLateDates.size;
  }

  const lateBlocks =
    policy.lateDeductionEnabled && lateOccurrences > 0
      ? Math.floor(lateOccurrences / policy.lateOccurrencesPerDay)
      : 0;
  const lateDeductedDayUnits = BigInt(lateBlocks) * (SCALE / 2n);

  const warnings: string[] = [];
  if (input.attendanceRecords.length === 0) {
    warnings.push('No attendance records were found for the employed period.');
  }
  if (sawUnpaidLeave && !policy.unpaidLeaveDeductionEnabled) {
    warnings.push('Unpaid leave was found but unpaid-leave deduction is disabled in the policy.');
  }
  if (policy.lateDeductionEnabled && lateOccurrences > 0 && lateBlocks === 0) {
    warnings.push(
      `Late attendance (${lateOccurrences} occurrence${lateOccurrences === 1 ? '' : 's'}) did not reach the policy threshold of ${policy.lateOccurrencesPerDay}.`,
    );
  }

  // Allocate per-date deductions to whichever compensation segment contains the date.
  for (const [date, deduction] of deductionDates) {
    const segment = clippedSegments.find((entry) => date >= entry.start && date <= entry.end);
    if (!segment) {
      continue;
    }
    const proportional =
      policy.payBasis === 'FIXED_30_DAYS' && segment.days > 0
        ? multiplyDivide(deduction.units, segment.baseUnits, BigInt(segment.days) * SCALE)
        : deduction.units;
    segment.unpaidUnits += proportional;
  }

  // Late-attendance blocks are not tied to a date; allocate across segments by base units.
  if (lateDeductedDayUnits > 0n) {
    const totalBaseUnits = clippedSegments.reduce((sum, segment) => sum + segment.baseUnits, 0n);
    for (const segment of clippedSegments) {
      if (totalBaseUnits === 0n) {
        break;
      }
      segment.unpaidUnits += multiplyDivide(
        lateDeductedDayUnits,
        segment.baseUnits,
        totalBaseUnits,
      );
    }
  }

  // Cap each segment's unpaid units at its base units so payable units never go negative.
  let totalUnpaidUnits = 0n;
  for (const segment of clippedSegments) {
    if (segment.unpaidUnits > segment.baseUnits) {
      segment.unpaidUnits = segment.baseUnits;
    }
    totalUnpaidUnits += segment.unpaidUnits;
  }
  const totalBaseUnits = clippedSegments.reduce((sum, segment) => sum + segment.baseUnits, 0n);
  const payableUnits = totalBaseUnits > totalUnpaidUnits ? totalBaseUnits - totalUnpaidUnits : 0n;
  const denominatorUnits = BigInt(denominatorDays) * SCALE;

  type LineSeed = Omit<PayrollCalculationLine, 'amount' | 'baseAmount'>;
  type StoredLine = PayrollCalculationLine & { exactAmount: bigint; exactBase: bigint };
  const earningLines = new Map<string, StoredLine>();
  const deductionLines = new Map<string, StoredLine>();

  const addLine = (
    map: Map<string, StoredLine>,
    key: string,
    seed: LineSeed,
    exactAmount: bigint,
    exactBase: bigint,
  ): void => {
    const existing = map.get(key);
    const totalAmount = (existing?.exactAmount ?? 0n) + exactAmount;
    const totalBase = (existing?.exactBase ?? 0n) + exactBase;
    const amount = scaledToNumber(
      roundScaled(totalAmount, policy.currencyPrecision, policy.roundingMode),
      policy.currencyPrecision,
    );
    const baseAmount =
      seed.calculationType === 'PERCENTAGE'
        ? scaledToNumber(
            roundScaled(totalBase, policy.currencyPrecision, policy.roundingMode),
            policy.currencyPrecision,
          )
        : null;
    if (existing) {
      existing.exactAmount = totalAmount;
      existing.exactBase = totalBase;
      existing.amount = amount;
      existing.baseAmount = baseAmount;
      return;
    }
    map.set(key, {
      ...seed,
      amount,
      baseAmount,
      exactAmount: totalAmount,
      exactBase: totalBase,
    });
  };

  const usableSegments: Array<ClippedSegment & { ratio: bigint }> = [];

  for (const segment of clippedSegments) {
    const payable =
      segment.baseUnits > segment.unpaidUnits ? segment.baseUnits - segment.unpaidUnits : 0n;
    const ratio = multiplyDivide(payable, SCALE, denominatorUnits);

    const applicableComponents = segment.structure.components
      .filter(
        (component) =>
          component.isActive &&
          component.appliesToEmploymentTypes.includes(employee.employmentType),
      )
      .sort((a, b) => a.sequence - b.sequence || a.code.localeCompare(b.code));

    const activeBasic = applicableComponents.filter(
      (component) => component.isBasic && component.type === 'EARNING',
    );
    if (activeBasic.length !== 1) {
      throw new PayrollCalculationError(
        'SALARY_STRUCTURE_BASIC_REQUIRED',
        `Salary structure ${segment.structure.code} must have exactly one active basic earning component.`,
      );
    }
    usableSegments.push({ ...segment, ratio });

    const exactBasic = multiplyDivide(segment.monthlySalary, ratio, SCALE);
    let segmentEarningsExact = 0n;

    const segmentLines: Array<{
      component: PayrollComponentConfig;
      exactAmount: bigint;
      exactBase: bigint;
    }> = [];

    for (const component of applicableComponents) {
      if (component.type !== 'EARNING') {
        continue;
      }

      if (component.isBasic) {
        segmentLines.push({ component, exactAmount: exactBasic, exactBase: 0n });
        segmentEarningsExact += exactBasic;
        continue;
      }

      if (component.calculationType === 'FIXED') {
        const configured = parseDecimalToScaled(component.amount);
        const exact = component.prorationEligible
          ? multiplyDivide(configured, ratio, SCALE)
          : configured;
        segmentLines.push({ component, exactAmount: exact, exactBase: 0n });
        segmentEarningsExact += exact;
        continue;
      }

      if (component.percentageBase !== 'BASIC') {
        throw new PayrollCalculationError(
          'PAYROLL_INVALID_COMPENSATION',
          `Earning component ${component.code} must be a percentage of basic salary.`,
        );
      }
      const rate = parseDecimalToScaled(component.percentage);
      const exact = multiplyDivide(exactBasic, rate, PERCENT_DIVISOR);
      segmentLines.push({ component, exactAmount: exact, exactBase: exactBasic });
      segmentEarningsExact += exact;
    }

    for (const line of segmentLines) {
      const { component, exactAmount, exactBase } = line;
      addLine(
        earningLines,
        `EARNING:${component.code}`,
        {
          componentId: component.id,
          code: component.code,
          name: component.name,
          type: 'EARNING',
          calculationType: component.calculationType,
          rate: component.calculationType === 'PERCENTAGE' ? Number(component.percentage) : null,
          isBasic: component.isBasic,
          prorationEligible: component.prorationEligible,
          prorated: component.isBasic
            ? ratio < SCALE
            : component.calculationType === 'FIXED'
              ? component.prorationEligible && ratio < SCALE
              : true,
          sequence: component.sequence,
        },
        exactAmount,
        exactBase,
      );
    }

    for (const component of applicableComponents) {
      if (component.type !== 'DEDUCTION') {
        continue;
      }

      if (component.calculationType === 'FIXED') {
        const configured = parseDecimalToScaled(component.amount);
        const exact = component.prorationEligible
          ? multiplyDivide(configured, ratio, SCALE)
          : configured;
        addLine(
          deductionLines,
          `DEDUCTION:${component.code}`,
          {
            componentId: component.id,
            code: component.code,
            name: component.name,
            type: 'DEDUCTION',
            calculationType: 'FIXED',
            rate: null,
            isBasic: false,
            prorationEligible: component.prorationEligible,
            prorated: component.prorationEligible && ratio < SCALE,
            sequence: component.sequence,
          },
          exact,
          0n,
        );
        continue;
      }

      const baseExact =
        component.percentageBase === 'BASIC'
          ? exactBasic
          : component.percentageBase === 'GROSS_EARNINGS'
            ? segmentEarningsExact
            : null;
      if (baseExact === null) {
        throw new PayrollCalculationError(
          'PAYROLL_INVALID_COMPENSATION',
          `Deduction component ${component.code} has an invalid percentage base.`,
        );
      }
      const rate = parseDecimalToScaled(component.percentage);
      const exact = multiplyDivide(baseExact, rate, PERCENT_DIVISOR);
      addLine(
        deductionLines,
        `DEDUCTION:${component.code}`,
        {
          componentId: component.id,
          code: component.code,
          name: component.name,
          type: 'DEDUCTION',
          calculationType: 'PERCENTAGE',
          rate: Number(component.percentage),
          isBasic: false,
          prorationEligible: component.prorationEligible,
          prorated: true,
          sequence: component.sequence,
        },
        exact,
        baseExact,
      );
    }
  }

  const earnings = [...earningLines.values()]
    .sort(
      (a, b) =>
        Number(b.isBasic) - Number(a.isBasic) ||
        a.sequence - b.sequence ||
        a.code.localeCompare(b.code),
    )
    .map(({ exactAmount: _exactAmount, exactBase: _exactBase, ...line }) => line);
  const deductions = [...deductionLines.values()]
    .sort((a, b) => a.sequence - b.sequence || a.code.localeCompare(b.code))
    .map(({ exactAmount: _exactAmount, exactBase: _exactBase, ...line }) => line);

  const grossExact = earnings.reduce((sum, line) => sum + parseDecimalToScaled(line.amount), 0n);
  const deductionsExact = deductions.reduce(
    (sum, line) => sum + parseDecimalToScaled(line.amount),
    0n,
  );
  if (deductionsExact > grossExact) {
    warnings.push('Total deductions exceed gross earnings; net pay has been floored at zero.');
  }
  const netExact = grossExact > deductionsExact ? grossExact - deductionsExact : 0n;

  const employedDayUnits = BigInt(employedDays) * SCALE;
  const unpaidDayUnitsRaw =
    totalUnpaidUnits > 0n && employedUnits > 0
      ? multiplyDivide(totalUnpaidUnits, employedDayUnits, BigInt(employedUnits) * SCALE)
      : 0n;

  const toDaysNumber = (units: bigint): number => {
    const value = Number(units) / Number(SCALE);
    return Math.round(value * 100) / 100;
  };

  const employeeReference: EmployeeReference = {
    id: employee.id,
    employeeNumber: employee.employeeNumber,
    firstName: employee.firstName,
    lastName: employee.lastName,
    status: employee.status,
  };

  const result: PayrollCalculation = {
    version: 1,
    currency: policy.currency,
    precision: policy.currencyPrecision,
    roundingMode: policy.roundingMode,
    period: {
      startDate: period.startDate,
      endDate: period.endDate,
      payDate: period.payDate,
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
    employee: {
      ...employeeReference,
      department: employee.department,
      employmentType: employee.employmentType,
      joiningDate: employee.joiningDate,
      employmentEndDate: employee.employmentEndDate,
    },
    segments: usableSegments.map((segment) => ({
      compensationId: segment.compensationId,
      structureId: segment.structure.id,
      structureName: segment.structure.name,
      structureCode: segment.structure.code,
      effectiveFrom: segment.start,
      effectiveTo: segment.end,
      monthlySalary: scaledToNumber(
        roundScaled(segment.monthlySalary, policy.currencyPrecision, policy.roundingMode),
        policy.currencyPrecision,
      ),
      segmentDays: segment.days,
      segmentUnits: toDaysNumber(segment.baseUnits),
    })),
    attendance: {
      employedDays,
      presentDays,
      absentDays: rawAbsentDays,
      halfDays: rawHalfDays,
      lateOccurrences,
      lateDeductedDays: toDaysNumber(lateDeductedDayUnits),
      paidLeaveDays: toDaysNumber(paidLeaveDayUnits),
      unpaidLeaveDays: toDaysNumber(unpaidLeaveDayUnits),
      holidayDays,
      weeklyOffDays,
      unpaidDayUnits: toDaysNumber(unpaidDayUnitsRaw),
      payableDays: toDaysNumber(payableUnits),
      denominatorDays,
    },
    earnings,
    deductions,
    grossEarnings: scaledToNumber(grossExact, policy.currencyPrecision),
    totalDeductions: scaledToNumber(deductionsExact, policy.currencyPrecision),
    netPay: scaledToNumber(netExact, policy.currencyPrecision),
    warnings,
  };

  return result;
}

export function roundMoney(
  value: number,
  precision: number,
  mode: PayrollRoundingMode = 'HALF_UP',
): number {
  return scaledToNumber(roundScaled(parseDecimalToScaled(value), precision, mode), precision);
}

export type { PayrollPayBasis };
