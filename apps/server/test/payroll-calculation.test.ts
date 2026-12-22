import { describe, expect, it } from 'vitest';
import {
  calculatePayroll,
  parseDecimalToScaled,
  PayrollCalculationError,
  roundMoney,
  roundScaled,
  scaledToNumber,
  type PayrollAttendanceInput,
  type PayrollCalculationInput,
  type PayrollComponentConfig,
  type PayrollLeaveInput,
  type PayrollPolicyConfig,
  type PayrollStructureConfig,
} from '../src/payroll/calculation.js';

const POLICY: PayrollPolicyConfig = {
  currency: 'INR',
  currencyPrecision: 2,
  roundingMode: 'HALF_UP',
  frequency: 'MONTHLY',
  payBasis: 'CALENDAR_DAYS',
  fixedMonthDays: 30,
  absenceDeductionEnabled: true,
  lateDeductionEnabled: false,
  lateGraceMinutes: 10,
  lateOccurrencesPerDay: 3,
  unpaidLeaveDeductionEnabled: true,
};

const EMPLOYEE = {
  id: '00000000-0000-0000-0000-000000000101',
  employeeNumber: 'EMP-0101',
  firstName: 'Ada',
  lastName: 'Lovelace',
  status: 'ACTIVE' as const,
  employmentType: 'FULL_TIME' as const,
  joiningDate: '2024-01-01',
  employmentEndDate: null,
  department: {
    id: '00000000-0000-0000-0000-000000000201',
    name: 'Engineering',
    code: 'ENG',
    isActive: true,
  },
};

const PERIOD = {
  startDate: '2026-06-01',
  endDate: '2026-06-30',
  payDate: '2026-07-01',
};

function component(
  overrides: Partial<PayrollComponentConfig> & Pick<PayrollComponentConfig, 'code' | 'name'>,
): PayrollComponentConfig {
  return {
    id: `component-${overrides.code}`,
    type: 'EARNING',
    calculationType: 'FIXED',
    amount: 0,
    percentage: 0,
    percentageBase: null,
    isBasic: false,
    prorationEligible: false,
    appliesToEmploymentTypes: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'],
    sequence: 0,
    isActive: true,
    notes: null,
    ...overrides,
  };
}

function basic(overrides: Partial<PayrollComponentConfig> = {}): PayrollComponentConfig {
  return component({
    code: 'BASIC',
    name: 'Basic salary',
    type: 'EARNING',
    calculationType: 'FIXED',
    isBasic: true,
    prorationEligible: true,
    ...overrides,
  });
}

function structure(
  components: PayrollComponentConfig[],
  overrides: Partial<PayrollStructureConfig> = {},
): PayrollStructureConfig {
  return {
    id: 'structure-1',
    name: 'Standard structure',
    code: 'STD',
    effectiveFrom: '2024-01-01',
    effectiveTo: null,
    isActive: true,
    components,
    ...overrides,
  };
}

function segment(
  monthlySalary: number | string,
  structureConfig: PayrollStructureConfig = structure([basic()]),
  overrides: Partial<PayrollCalculationInput['segments'][number]> = {},
) {
  return {
    compensationId: 'compensation-1',
    monthlySalary,
    effectiveFrom: '2024-01-01',
    effectiveTo: null,
    structure: structureConfig,
    ...overrides,
  };
}

function calculate(overrides: Partial<PayrollCalculationInput> = {}) {
  return calculatePayroll({
    employee: EMPLOYEE,
    period: PERIOD,
    policy: POLICY,
    segments: [segment(30000)],
    attendanceRecords: [],
    leaveRequests: [],
    ...overrides,
  });
}

function expectCalculationError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(PayrollCalculationError);
    expect((error as PayrollCalculationError).code).toBe(code);
    return;
  }
  throw new Error(`Expected PayrollCalculationError with code ${code}`);
}

describe('decimal and rounding primitives', () => {
  it('parses decimals into fixed-point scaled BigInt values without float drift', () => {
    expect(parseDecimalToScaled('1234.5678')).toBe(1234_5678_0000n);
    expect(parseDecimalToScaled(1.005)).toBe(1_0050_0000n);
    expect(parseDecimalToScaled('-0.5')).toBe(-50_000_000n);
    expect(scaledToNumber(1234_5678_0000n, 4)).toBe(1234.5678);
    expect(scaledToNumber(1_0050_0000n, 4)).toBe(1.005);
    expect(scaledToNumber(roundScaled(parseDecimalToScaled('1.005'), 2, 'HALF_UP'), 2)).toBe(1.01);
    expect(() => parseDecimalToScaled('12,00')).toThrow(PayrollCalculationError);
  });

  it('rounds HALF_UP, HALF_EVEN, FLOOR, and CEIL deterministically', () => {
    expect(roundMoney(1.005, 2, 'HALF_UP')).toBe(1.01);
    expect(roundMoney(1.005, 2, 'HALF_EVEN')).toBe(1);
    expect(roundMoney(1.015, 2, 'HALF_EVEN')).toBe(1.02);
    expect(roundMoney(1.009, 2, 'FLOOR')).toBe(1);
    expect(roundMoney(1.001, 2, 'CEIL')).toBe(1.01);
    expect(roundMoney(2.5, 0, 'HALF_UP')).toBe(3);
    expect(roundMoney(2.5, 0, 'HALF_EVEN')).toBe(2);
    expect(roundMoney(2.25, 1, 'HALF_UP')).toBe(2.3);
    expect(roundScaled(parseDecimalToScaled('1.999'), 2, 'CEIL')).toBe(
      parseDecimalToScaled('2.00'),
    );
  });
});

describe('payroll calculation engine', () => {
  it('calculates fixed and percentage earnings and deductions on configured bases', () => {
    const config = structure([
      basic({ sequence: 0 }),
      component({
        code: 'HRA',
        name: 'House rent allowance',
        calculationType: 'PERCENTAGE',
        percentage: 40,
        percentageBase: 'BASIC',
        sequence: 1,
      }),
      component({
        code: 'SPECIAL',
        name: 'Special allowance',
        calculationType: 'FIXED',
        amount: 5000,
        sequence: 2,
      }),
      component({
        code: 'PF',
        name: 'Provident fund',
        type: 'DEDUCTION',
        calculationType: 'PERCENTAGE',
        percentage: 12,
        percentageBase: 'BASIC',
        sequence: 3,
      }),
      component({
        code: 'PT',
        name: 'Professional tax',
        type: 'DEDUCTION',
        calculationType: 'FIXED',
        amount: 200,
        sequence: 4,
      }),
      component({
        code: 'OTHER',
        name: 'Other deduction',
        type: 'DEDUCTION',
        calculationType: 'PERCENTAGE',
        percentage: 1,
        percentageBase: 'GROSS_EARNINGS',
        sequence: 5,
      }),
    ]);

    const result = calculate({ segments: [segment(30000, config)] });

    expect(
      result.earnings.map((line) => [line.code, line.amount, line.baseAmount, line.rate]),
    ).toEqual([
      ['BASIC', 30000, null, null],
      ['HRA', 12000, 30000, 40],
      ['SPECIAL', 5000, null, null],
    ]);
    expect(
      result.deductions.map((line) => [line.code, line.amount, line.baseAmount, line.rate]),
    ).toEqual([
      ['PF', 3600, 30000, 12],
      ['PT', 200, null, null],
      ['OTHER', 470, 47000, 1],
    ]);
    expect(result.grossEarnings).toBe(47000);
    expect(result.totalDeductions).toBe(4270);
    expect(result.netPay).toBe(42730);
    expect(result.currency).toBe('INR');
    expect(result.precision).toBe(2);
    expect(result.attendance.employedDays).toBe(30);
    expect(result.attendance.payableDays).toBe(30);
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]?.monthlySalary).toBe(30000);
    expect(result.warnings).toEqual(['No attendance records were found for the employed period.']);
  });

  it('rounds component lines centrally to the configured currency precision and mode', () => {
    const config = structure([
      basic(),
      component({
        code: 'HRA',
        name: 'House rent allowance',
        calculationType: 'PERCENTAGE',
        percentage: 40,
        percentageBase: 'BASIC',
      }),
      component({
        code: 'PF',
        name: 'Provident fund',
        type: 'DEDUCTION',
        calculationType: 'PERCENTAGE',
        percentage: 12,
        percentageBase: 'BASIC',
      }),
    ]);

    const halfUp = calculate({
      segments: [segment(33333.335, config)],
      policy: { ...POLICY, currencyPrecision: 2, roundingMode: 'HALF_UP' },
    });
    expect(halfUp.earnings.map((line) => line.amount)).toEqual([33333.34, 13333.33]);
    expect(halfUp.grossEarnings).toBe(46666.67);
    expect(halfUp.deductions.map((line) => line.amount)).toEqual([4000]);
    expect(halfUp.netPay).toBe(42666.67);

    const floored = calculate({
      segments: [segment(33333.335, config)],
      policy: { ...POLICY, currencyPrecision: 0, roundingMode: 'FLOOR' },
    });
    expect(floored.earnings.map((line) => line.amount)).toEqual([33333, 13333]);
    expect(floored.grossEarnings).toBe(46666);
    expect(floored.deductions.map((line) => line.amount)).toEqual([4000]);
    expect(floored.netPay).toBe(42666);

    const ceiled = calculate({
      segments: [segment(33333.335, config)],
      policy: { ...POLICY, currencyPrecision: 3, roundingMode: 'CEIL' },
    });
    expect(ceiled.earnings.map((line) => line.amount)).toEqual([33333.335, 13333.334]);
    expect(ceiled.grossEarnings).toBe(46666.669);
    expect(ceiled.deductions.map((line) => line.amount)).toEqual([4000.001]);
    expect(ceiled.netPay).toBe(42666.668);
  });

  it('prorates partial months on calendar-day and fixed-30-day pay bases', () => {
    const march = { startDate: '2026-03-01', endDate: '2026-03-31', payDate: '2026-04-01' };
    const joined = { ...EMPLOYEE, joiningDate: '2026-03-16' };

    const calendar = calculate({
      employee: joined,
      period: march,
      policy: { ...POLICY, payBasis: 'CALENDAR_DAYS' },
      segments: [segment(31000, structure([basic()]))],
    });
    expect(calendar.attendance.employedDays).toBe(16);
    expect(calendar.attendance.denominatorDays).toBe(31);
    expect(calendar.attendance.payableDays).toBe(16);
    expect(calendar.grossEarnings).toBe(16000);

    const fixed = calculate({
      employee: joined,
      period: march,
      policy: { ...POLICY, payBasis: 'FIXED_30_DAYS', fixedMonthDays: 30 },
      segments: [segment(31000, structure([basic()]))],
    });
    expect(fixed.attendance.employedDays).toBe(16);
    expect(fixed.attendance.denominatorDays).toBe(30);
    expect(fixed.grossEarnings).toBe(16533.33);

    const fullFixed = calculate({
      period: march,
      policy: { ...POLICY, payBasis: 'FIXED_30_DAYS', fixedMonthDays: 30 },
      segments: [segment(31000, structure([basic()]))],
    });
    expect(fullFixed.attendance.payableDays).toBe(30);
    expect(fullFixed.grossEarnings).toBe(31000);

    const terminated = calculate({
      employee: {
        ...EMPLOYEE,
        joiningDate: '2024-01-01',
        employmentEndDate: '2026-03-10',
      },
      period: march,
      policy: { ...POLICY, payBasis: 'FIXED_30_DAYS', fixedMonthDays: 30 },
      segments: [segment(31000, structure([basic()]))],
    });
    expect(terminated.attendance.employedDays).toBe(10);
    expect(terminated.grossEarnings).toBe(10333.33);
  });

  it('does not prorate fixed components unless they are proration eligible', () => {
    const config = structure([
      basic(),
      component({
        code: 'HRA',
        name: 'House rent allowance',
        calculationType: 'PERCENTAGE',
        percentage: 40,
        percentageBase: 'BASIC',
      }),
      component({
        code: 'FIXEDPRORATE',
        name: 'Prorated allowance',
        calculationType: 'FIXED',
        amount: 5000,
        prorationEligible: true,
      }),
      component({
        code: 'FIXEDFLAT',
        name: 'Flat allowance',
        calculationType: 'FIXED',
        amount: 1000,
        prorationEligible: false,
      }),
      component({
        code: 'DEDFLAT',
        name: 'Flat deduction',
        type: 'DEDUCTION',
        calculationType: 'FIXED',
        amount: 200,
        prorationEligible: false,
      }),
      component({
        code: 'DEDPRORATE',
        name: 'Prorated deduction',
        type: 'DEDUCTION',
        calculationType: 'FIXED',
        amount: 200,
        prorationEligible: true,
      }),
    ]);

    const result = calculate({
      employee: { ...EMPLOYEE, joiningDate: '2026-06-16' },
      segments: [segment(30000, config)],
    });

    expect(result.earnings.map((line) => [line.code, line.amount, line.prorated])).toEqual([
      ['BASIC', 15000, true],
      ['FIXEDFLAT', 1000, false],
      ['FIXEDPRORATE', 2500, true],
      ['HRA', 6000, true],
    ]);
    expect(result.deductions.map((line) => [line.code, line.amount, line.prorated])).toEqual([
      ['DEDFLAT', 200, false],
      ['DEDPRORATE', 100, true],
    ]);
    expect(result.grossEarnings).toBe(24500);
    expect(result.totalDeductions).toBe(300);
    expect(result.netPay).toBe(24200);
  });

  it('handles mid-period compensation revisions without overlap', () => {
    const first = segment(30000, structure([basic()], { id: 'structure-old', code: 'OLD' }), {
      compensationId: 'comp-1',
      effectiveFrom: '2024-01-01',
      effectiveTo: '2026-01-15',
    });
    const second = segment(36000, structure([basic()], { id: 'structure-new', code: 'NEW' }), {
      compensationId: 'comp-2',
      effectiveFrom: '2026-01-16',
      effectiveTo: null,
    });

    const result = calculate({
      period: { startDate: '2026-01-01', endDate: '2026-01-31', payDate: '2026-02-01' },
      segments: [first, second],
    });

    expect(result.segments).toEqual([
      {
        compensationId: 'comp-1',
        structureId: 'structure-old',
        structureName: 'Standard structure',
        structureCode: 'OLD',
        effectiveFrom: '2026-01-01',
        effectiveTo: '2026-01-15',
        monthlySalary: 30000,
        segmentDays: 15,
        segmentUnits: 15,
      },
      {
        compensationId: 'comp-2',
        structureId: 'structure-new',
        structureName: 'Standard structure',
        structureCode: 'NEW',
        effectiveFrom: '2026-01-16',
        effectiveTo: '2026-01-31',
        monthlySalary: 36000,
        segmentDays: 16,
        segmentUnits: 16,
      },
    ]);
    // 30000 * 15 / 31 + 36000 * 16 / 31 = 33096.774..., rounded once on the merged line.
    expect(result.grossEarnings).toBe(33096.77);
    expect(result.earnings).toHaveLength(1);
    expect(result.earnings[0]?.amount).toBe(33096.77);
    expect(result.earnings[0]?.prorated).toBe(true);
  });

  it('deducts approved paid leave as payable days and unpaid leave as a half/full-day deduction', () => {
    const leaveRequests: PayrollLeaveInput[] = [
      { id: 'leave-paid', isPaid: true, isHalfDay: false, workingDates: ['2026-06-01'] },
      { id: 'leave-unpaid', isPaid: false, isHalfDay: false, workingDates: ['2026-06-02'] },
    ];
    const attendanceRecords: PayrollAttendanceInput[] = [
      // Same date as unpaid leave: must not double deduct.
      { attendanceDate: '2026-06-02', status: 'ABSENT', lateMinutes: 0 },
      { attendanceDate: '2026-06-03', status: 'ABSENT', lateMinutes: 0 },
      { attendanceDate: '2026-06-04', status: 'HALF_DAY', lateMinutes: 0 },
      { attendanceDate: '2026-06-05', status: 'PRESENT', lateMinutes: 0 },
      { attendanceDate: '2026-06-06', status: 'WEEKLY_OFF', lateMinutes: 0 },
    ];

    const result = calculate({ leaveRequests, attendanceRecords });

    expect(result.attendance.paidLeaveDays).toBe(1);
    expect(result.attendance.unpaidLeaveDays).toBe(1);
    expect(result.attendance.absentDays).toBe(2);
    expect(result.attendance.halfDays).toBe(1);
    expect(result.attendance.presentDays).toBe(1);
    expect(result.attendance.weeklyOffDays).toBe(1);
    expect(result.attendance.unpaidDayUnits).toBe(2.5);
    expect(result.attendance.payableDays).toBe(27.5);
    expect(result.grossEarnings).toBe(27500);
    expect(result.netPay).toBe(27500);
  });

  it('honours disabled absence and unpaid-leave deduction policies with warnings', () => {
    const leaveRequests: PayrollLeaveInput[] = [
      { id: 'leave-unpaid', isPaid: false, isHalfDay: true, workingDates: ['2026-06-02'] },
    ];
    const attendanceRecords: PayrollAttendanceInput[] = [
      { attendanceDate: '2026-06-03', status: 'ABSENT', lateMinutes: 0 },
      { attendanceDate: '2026-06-04', status: 'HALF_DAY', lateMinutes: 0 },
    ];

    const result = calculate({
      leaveRequests,
      attendanceRecords,
      policy: {
        ...POLICY,
        absenceDeductionEnabled: false,
        unpaidLeaveDeductionEnabled: false,
      },
    });

    expect(result.attendance.unpaidDayUnits).toBe(0);
    expect(result.attendance.payableDays).toBe(30);
    expect(result.grossEarnings).toBe(30000);
    expect(result.warnings).toContain(
      'Unpaid leave was found but unpaid-leave deduction is disabled in the policy.',
    );
  });

  it('deducts late-attendance half-day blocks after grace and warns below threshold', () => {
    const late = (date: string, minutes: number): PayrollAttendanceInput => ({
      attendanceDate: date,
      status: 'LATE',
      lateMinutes: minutes,
    });

    const result = calculate({
      leaveRequests: [
        { id: 'leave-paid', isPaid: true, isHalfDay: false, workingDates: ['2026-06-10'] },
      ],
      attendanceRecords: [
        late('2026-06-01', 15),
        late('2026-06-02', 20),
        late('2026-06-03', 11),
        late('2026-06-04', 25),
        late('2026-06-05', 30),
        // Inside grace period: not counted.
        late('2026-06-08', 10),
        // Late on an approved leave date: not counted.
        late('2026-06-10', 25),
      ],
      policy: { ...POLICY, lateDeductionEnabled: true, lateOccurrencesPerDay: 3 },
    });

    expect(result.attendance.lateOccurrences).toBe(5);
    expect(result.attendance.lateDeductedDays).toBe(0.5);
    expect(result.attendance.presentDays).toBe(7);
    expect(result.attendance.payableDays).toBe(29.5);
    expect(result.grossEarnings).toBe(29500);
    expect(result.warnings).not.toContain(
      'Late attendance (5 occurrences) did not reach the policy threshold of 3.',
    );

    const below = calculate({
      attendanceRecords: [late('2026-06-01', 15), late('2026-06-02', 20)],
      policy: { ...POLICY, lateDeductionEnabled: true, lateOccurrencesPerDay: 3 },
    });
    expect(below.attendance.lateDeductedDays).toBe(0);
    expect(below.grossEarnings).toBe(30000);
    expect(below.warnings).toContain(
      'Late attendance (2 occurrences) did not reach the policy threshold of 3.',
    );
  });

  it('allocates deductions across compensation revision segments on a fixed 30-day basis', () => {
    const first = segment(30000, structure([basic()], { id: 's1', code: 'S1' }), {
      compensationId: 'c1',
      effectiveFrom: '2024-01-01',
      effectiveTo: '2026-06-14',
    });
    const second = segment(36000, structure([basic()], { id: 's2', code: 'S2' }), {
      compensationId: 'c2',
      effectiveFrom: '2026-06-15',
      effectiveTo: null,
    });

    const result = calculate({
      policy: { ...POLICY, payBasis: 'FIXED_30_DAYS', fixedMonthDays: 30 },
      segments: [first, second],
      attendanceRecords: [{ attendanceDate: '2026-06-10', status: 'ABSENT', lateMinutes: 0 }],
    });

    // 30 employed days => 30 base units. One deducted day reduces the salary by 1/30 across segments.
    expect(result.segments.map((entry) => entry.segmentDays)).toEqual([14, 16]);
    expect(result.attendance.unpaidDayUnits).toBe(1);
    expect(result.attendance.payableDays).toBe(29);
    // 30000 * 13/30 + 36000 * 16/30 = 13000 + 19200 = 32200.
    expect(result.grossEarnings).toBe(32200);
  });

  it('floors net pay at zero and warns when deductions exceed gross earnings', () => {
    const config = structure([
      basic(),
      component({
        code: 'BIGDEDUCTION',
        name: 'Large fixed deduction',
        type: 'DEDUCTION',
        calculationType: 'FIXED',
        amount: 40000,
      }),
    ]);
    const result = calculate({ segments: [segment(30000, config)] });
    expect(result.grossEarnings).toBe(30000);
    expect(result.totalDeductions).toBe(40000);
    expect(result.netPay).toBe(0);
    expect(result.warnings).toContain(
      'Total deductions exceed gross earnings; net pay has been floored at zero.',
    );
  });

  it('rejects missing, invalid, overlapping, inactive, or out-of-range compensation', () => {
    expectCalculationError(() => calculate({ segments: [] }), 'PAYROLL_MISSING_COMPENSATION');

    expectCalculationError(
      () =>
        calculate({
          segments: [
            segment(30000, structure([basic()]), {
              effectiveFrom: '2026-06-10',
              effectiveTo: null,
            }),
          ],
        }),
      'PAYROLL_MISSING_COMPENSATION',
    );

    expectCalculationError(
      () =>
        calculate({
          segments: [
            segment(30000, structure([basic()]), {
              effectiveFrom: '2026-06-01',
              effectiveTo: '2026-06-15',
              compensationId: 'c1',
            }),
            segment(30000, structure([basic()]), {
              effectiveFrom: '2026-06-10',
              effectiveTo: null,
              compensationId: 'c2',
            }),
          ],
        }),
      'PAYROLL_INVALID_COMPENSATION',
    );

    expectCalculationError(
      () =>
        calculate({
          segments: [segment(30000, structure([basic()], { isActive: false }))],
        }),
      'PAYROLL_INVALID_COMPENSATION',
    );

    expectCalculationError(
      () =>
        calculate({
          segments: [segment(30000, structure([basic()], { effectiveTo: '2026-06-15' }))],
        }),
      'PAYROLL_INVALID_COMPENSATION',
    );

    expectCalculationError(
      () => calculate({ segments: [segment(0)] }),
      'PAYROLL_INVALID_COMPENSATION',
    );

    expectCalculationError(
      () =>
        calculate({
          segments: [segment(30000, structure([]))],
        }),
      'SALARY_STRUCTURE_BASIC_REQUIRED',
    );

    expectCalculationError(
      () =>
        calculate({
          employee: { ...EMPLOYEE, joiningDate: '2026-07-15' },
        }),
      'PAYROLL_INVALID_COMPENSATION',
    );
  });

  it('ignores components that do not apply to the employment type or are inactive', () => {
    const config = structure([
      basic(),
      component({
        code: 'CONTRACTONLY',
        name: 'Contract bonus',
        calculationType: 'FIXED',
        amount: 5000,
        appliesToEmploymentTypes: ['CONTRACT'],
      }),
      component({
        code: 'INACTIVE',
        name: 'Inactive allowance',
        calculationType: 'FIXED',
        amount: 2000,
        isActive: false,
      }),
    ]);
    const result = calculate({ segments: [segment(30000, config)] });
    expect(result.earnings.map((line) => line.code)).toEqual(['BASIC']);
    expect(result.grossEarnings).toBe(30000);
  });
});
