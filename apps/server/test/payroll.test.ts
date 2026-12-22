import {
  API_ERROR_CODES,
  apiFailureEnvelopeSchema,
  apiSuccessEnvelopeSchema,
  attendanceRecordDetailDataSchema,
  authSessionDataSchema,
  departmentDetailDataSchema,
  employeeCompensationDetailDataSchema,
  employeeCompensationListDataSchema,
  employeeDetailDataSchema,
  jobTitleDetailDataSchema,
  leavePolicyAssignmentDetailDataSchema,
  leavePolicyDetailDataSchema,
  leaveRequestDetailDataSchema,
  leaveTypeDetailDataSchema,
  organizationDetailDataSchema,
  organizationRoleDetailDataSchema,
  payrollComparisonReportDataSchema,
  payrollComponentsReportDataSchema,
  payrollDepartmentReportDataSchema,
  payrollEmployeeListDataSchema,
  payrollEmployeeReportDataSchema,
  payrollPaymentReportDataSchema,
  payrollPeriodDetailDataSchema,
  payrollPeriodListDataSchema,
  payrollPolicyDataSchema,
  payrollPreviewDataSchema,
  payrollRunCreateDataSchema,
  payrollRunDetailDataSchema,
  payrollRunListDataSchema,
  payrollSummaryReportDataSchema,
  payslipDetailDataSchema,
  payslipListDataSchema,
  salaryStructureDetailDataSchema,
  salaryStructureListDataSchema,
  scheduleAssignmentDetailDataSchema,
  workScheduleDetailDataSchema,
  type Employee,
  type EmployeeCompensation,
  type PayrollPeriod,
  type PayrollRun,
  type PayrollRunDetail,
  type RegisterInput,
  type SalaryStructure,
  type WorkSchedule,
} from '@peoplecore/shared';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthModule } from '../src/auth/index.js';
import { createDatabase, type Database } from '../src/db/database.js';
import type { AuthRouterOptions } from '../src/routes/auth.js';
import { createOrganizationRouter } from '../src/routes/organizations.js';

const logger = pino({ level: 'silent' });
const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

const ASIA_KOLKATA = 'Asia/Kolkata';
const CLOCK = '2026-07-15T03:30:00.000Z';

let database: Database | null = null;
let currentTime = new Date(CLOCK);

function getDatabase(): Database {
  if (!database) {
    throw new Error('The test database has not been initialized.');
  }

  return database;
}

type DatabaseClient = ReturnType<typeof getDatabase>['client'];

function buildApp(clientOverride?: DatabaseClient) {
  const client = clientOverride ?? getDatabase().client;
  const authModule = createAuthModule({
    client,
    sessionTtlMs: 60 * 60 * 1000,
    sessionRotationMs: 12 * 60 * 60 * 1000,
  });

  const auth: AuthRouterOptions = {
    authService: authModule.authService,
    sessionService: authModule.sessionService,
    secureCookies: false,
    loginRateLimit: { windowMs: 60_000, max: 100 },
  };

  return createApp({
    logger,
    corsOrigins: ['http://localhost:5173'],
    checkDatabase: async () => {},
    readinessTimeoutMs: 200,
    serviceVersion: '0.1.0-test',
    auth,
    organizations: createOrganizationRouter({
      client,
      sessionService: authModule.sessionService,
      secureCookies: false,
      now: () => currentTime,
    }),
  });
}

type TestApp = ReturnType<typeof buildApp>;
type TestAgent = ReturnType<typeof request.agent>;

interface RegisteredUser {
  agent: TestAgent;
  userId: string;
  orgId: string;
  membershipId: string;
  email: string;
}

function registerPayload(suffix: string): RegisterInput {
  const name = suffix.charAt(0).toUpperCase() + suffix.slice(1);

  return {
    firstName: name,
    lastName: 'Tester',
    email: `${suffix}@example.com`,
    organizationName: `${name} Organization`,
    organizationSlug: `${suffix}-organization`,
    password: 'correct horse battery staple',
    confirmPassword: 'correct horse battery staple',
  };
}

async function registerUser(
  app: TestApp,
  suffix: string,
  overrides: Partial<RegisterInput> = {},
): Promise<RegisteredUser> {
  const payload = { ...registerPayload(suffix), ...overrides };
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/register').send(payload).expect(201);
  const data = apiSuccessEnvelopeSchema(authSessionDataSchema).parse(response.body as unknown).data;
  const membership = data.memberships[0];

  if (!membership) {
    throw new Error('Registration did not create a membership.');
  }

  return {
    agent,
    userId: data.user.id,
    orgId: membership.organization.id,
    membershipId: membership.id,
    email: payload.email,
  };
}

async function addMembership(orgId: string, userId: string, roleKey: string): Promise<string> {
  const client = getDatabase().client;
  const role = await client.role.findUniqueOrThrow({
    where: { organizationId_key: { organizationId: orgId, key: roleKey } },
  });
  const membership = await client.membership.create({
    data: {
      organizationId: orgId,
      userId,
      roleId: role.id,
      status: 'ACTIVE',
      joinedAt: new Date(),
    },
  });

  return membership.id;
}

async function addMembershipWithRoleId(
  orgId: string,
  userId: string,
  roleId: string,
): Promise<string> {
  const membership = await getDatabase().client.membership.create({
    data: {
      organizationId: orgId,
      userId,
      roleId,
      status: 'ACTIVE',
      joinedAt: new Date(),
    },
  });
  return membership.id;
}

async function createCustomRoleId(
  ownerAgent: TestAgent,
  key: string,
  name: string,
  permissions: string[],
): Promise<string> {
  const response = await ownerAgent
    .post('/api/organizations/current/roles')
    .send({ key, name, permissions })
    .expect(201);
  return apiSuccessEnvelopeSchema(organizationRoleDetailDataSchema).parse(response.body as unknown)
    .data.role.id;
}

async function switchOrganization(agent: TestAgent, organizationId: string) {
  const response = await agent.post('/api/auth/organization').send({ organizationId }).expect(200);
  return apiSuccessEnvelopeSchema(authSessionDataSchema).parse(response.body as unknown).data;
}

function expectFailure(body: unknown, code: string): void {
  const parsed = apiFailureEnvelopeSchema.parse(body);
  expect(parsed.error.code).toBe(code);
}

async function setTimezone(agent: TestAgent, timezone: string) {
  const response = await agent.patch('/api/organizations/current').send({ timezone }).expect(200);
  return apiSuccessEnvelopeSchema(organizationDetailDataSchema).parse(response.body as unknown)
    .data;
}

async function createDepartment(agent: TestAgent, overrides: Record<string, unknown> = {}) {
  const response = await agent
    .post('/api/organizations/current/departments')
    .send({ name: 'Engineering', code: 'ENG', ...overrides })
    .expect(201);
  return apiSuccessEnvelopeSchema(departmentDetailDataSchema).parse(response.body as unknown).data
    .department;
}

async function createJobTitle(
  agent: TestAgent,
  departmentId: string,
  overrides: Record<string, unknown> = {},
) {
  const response = await agent
    .post('/api/organizations/current/job-titles')
    .send({ title: 'Software Engineer', code: 'SWE', departmentId, ...overrides })
    .expect(201);
  return apiSuccessEnvelopeSchema(jobTitleDetailDataSchema).parse(response.body as unknown).data
    .jobTitle;
}

async function createEmployee(
  agent: TestAgent,
  departmentId: string,
  jobTitleId: string,
  suffix: string,
  overrides: Record<string, unknown> = {},
): Promise<Employee> {
  const response = await agent
    .post('/api/organizations/current/employees')
    .send({
      firstName: 'Ada',
      lastName: `Lovelace-${suffix}`,
      workEmail: `${suffix}@peoplecore.test`,
      departmentId,
      jobTitleId,
      employmentType: 'FULL_TIME',
      joiningDate: '2025-01-01',
      workLocation: 'London',
      ...overrides,
    })
    .expect(201);
  return apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(response.body as unknown).data
    .employee;
}

async function createSchedule(
  agent: TestAgent,
  overrides: Record<string, unknown> = {},
): Promise<WorkSchedule> {
  const response = await agent
    .post('/api/organizations/current/attendance/schedules')
    .send({
      name: 'Standard hours',
      timezone: ASIA_KOLKATA,
      workingDays: [1, 2, 3, 4, 5],
      startTime: '09:00',
      endTime: '17:30',
      breakMinutes: 60,
      graceMinutes: 10,
      ...overrides,
    })
    .expect(201);
  return apiSuccessEnvelopeSchema(workScheduleDetailDataSchema).parse(response.body as unknown).data
    .schedule;
}

async function assignSchedule(
  agent: TestAgent,
  scheduleId: string,
  employeeId: string,
  effectiveFrom: string,
) {
  const response = await agent
    .post(`/api/organizations/current/attendance/schedules/${scheduleId}/assignments`)
    .send({ employeeId, effectiveFrom })
    .expect(201);
  return apiSuccessEnvelopeSchema(scheduleAssignmentDetailDataSchema).parse(
    response.body as unknown,
  ).data.assignment;
}

function standardComponents(): Array<Record<string, unknown>> {
  const appliesToEmploymentTypes = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'];
  return [
    {
      name: 'Basic salary',
      code: 'BASIC',
      type: 'EARNING',
      calculationType: 'FIXED',
      amount: 0,
      percentage: 0,
      percentageBase: null,
      isBasic: true,
      prorationEligible: true,
      appliesToEmploymentTypes,
      sequence: 1,
      isActive: true,
      notes: null,
    },
    {
      name: 'House rent allowance',
      code: 'HRA',
      type: 'EARNING',
      calculationType: 'PERCENTAGE',
      amount: 0,
      percentage: 40,
      percentageBase: 'BASIC',
      isBasic: false,
      prorationEligible: true,
      appliesToEmploymentTypes,
      sequence: 2,
      isActive: true,
      notes: null,
    },
    {
      name: 'Special allowance',
      code: 'SPECIAL',
      type: 'EARNING',
      calculationType: 'FIXED',
      amount: 1000,
      percentage: 0,
      percentageBase: null,
      isBasic: false,
      prorationEligible: false,
      appliesToEmploymentTypes,
      sequence: 3,
      isActive: true,
      notes: null,
    },
    {
      name: 'Provident fund',
      code: 'PF',
      type: 'DEDUCTION',
      calculationType: 'PERCENTAGE',
      amount: 0,
      percentage: 12,
      percentageBase: 'BASIC',
      isBasic: false,
      prorationEligible: true,
      appliesToEmploymentTypes,
      sequence: 4,
      isActive: true,
      notes: null,
    },
    {
      name: 'Professional tax',
      code: 'PT',
      type: 'DEDUCTION',
      calculationType: 'FIXED',
      amount: 200,
      percentage: 0,
      percentageBase: null,
      isBasic: false,
      prorationEligible: false,
      appliesToEmploymentTypes,
      sequence: 5,
      isActive: true,
      notes: null,
    },
  ];
}

async function createStructure(
  agent: TestAgent,
  overrides: Record<string, unknown> = {},
): Promise<SalaryStructure> {
  const response = await agent
    .post('/api/organizations/current/payroll/salary-structures')
    .send({
      name: 'Standard structure',
      code: 'STD',
      description: null,
      effectiveFrom: '2025-01-01',
      effectiveTo: null,
      components: standardComponents(),
      ...overrides,
    })
    .expect(201);
  return apiSuccessEnvelopeSchema(salaryStructureDetailDataSchema).parse(response.body as unknown)
    .data.structure;
}

async function assignCompensation(
  agent: TestAgent,
  employeeId: string,
  salaryStructureId: string,
  monthlySalary: number,
  effectiveFrom: string,
  extra: Record<string, unknown> = {},
): Promise<EmployeeCompensation> {
  const response = await agent
    .post('/api/organizations/current/payroll/employee-compensations')
    .send({
      employeeId,
      salaryStructureId,
      monthlySalary,
      effectiveFrom,
      ...extra,
    })
    .expect(201);
  return apiSuccessEnvelopeSchema(employeeCompensationDetailDataSchema).parse(
    response.body as unknown,
  ).data.compensation;
}

async function createPeriod(
  agent: TestAgent,
  overrides: Record<string, unknown> = {},
): Promise<PayrollPeriod> {
  const response = await agent
    .post('/api/organizations/current/payroll/periods')
    .send({
      name: 'June 2026',
      startDate: '2026-06-01',
      endDate: '2026-06-30',
      payDate: '2026-07-01',
      ...overrides,
    })
    .expect(201);
  return apiSuccessEnvelopeSchema(payrollPeriodDetailDataSchema).parse(response.body as unknown)
    .data.period;
}

async function createRun(agent: TestAgent, periodId: string): Promise<PayrollRun> {
  const response = await agent
    .post('/api/organizations/current/payroll/runs')
    .send({ periodId })
    .expect(201);
  return apiSuccessEnvelopeSchema(payrollRunCreateDataSchema).parse(response.body as unknown).data
    .run;
}

async function getRunDetail(agent: TestAgent, runId: string): Promise<PayrollRunDetail> {
  const response = await agent.get(`/api/organizations/current/payroll/runs/${runId}`).expect(200);
  return apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(response.body as unknown).data
    .run;
}

async function processRun(agent: TestAgent, runId: string): Promise<PayrollRunDetail> {
  const response = await agent
    .post(`/api/organizations/current/payroll/runs/${runId}/process`)
    .expect(200);
  return apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(response.body as unknown).data
    .run;
}

async function reviewRun(
  agent: TestAgent,
  runId: string,
  body: Record<string, unknown> = {},
): Promise<PayrollRunDetail> {
  const response = await agent
    .post(`/api/organizations/current/payroll/runs/${runId}/review`)
    .send(body)
    .expect(200);
  return apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(response.body as unknown).data
    .run;
}

async function approveRun(
  agent: TestAgent,
  runId: string,
  body: Record<string, unknown> = {},
): Promise<PayrollRunDetail> {
  const response = await agent
    .post(`/api/organizations/current/payroll/runs/${runId}/approve`)
    .send(body)
    .expect(200);
  return apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(response.body as unknown).data
    .run;
}

async function auditCount(orgId: string, action: string): Promise<number> {
  return getDatabase().client.auditLog.count({ where: { organizationId: orgId, action } });
}

async function createLeaveType(agent: TestAgent, overrides: Record<string, unknown> = {}) {
  const response = await agent
    .post('/api/organizations/current/leave/types')
    .send({
      name: 'Unpaid leave',
      code: 'UNPAID',
      description: null,
      isPaid: false,
      allowHalfDay: true,
      requiresApproval: false,
      applicableEmploymentTypes: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'],
      ...overrides,
    })
    .expect(201);
  return apiSuccessEnvelopeSchema(leaveTypeDetailDataSchema).parse(response.body as unknown).data
    .leaveType;
}

async function createLeavePolicy(
  agent: TestAgent,
  leaveTypeId: string,
  overrides: Record<string, unknown> = {},
) {
  const response = await agent
    .post('/api/organizations/current/leave/policies')
    .send({
      leaveTypeId,
      name: 'Unpaid leave policy',
      description: null,
      leaveYearStartMonth: 1,
      annualEntitlementDays: 0,
      grantMethod: 'MANUAL',
      carryForwardAllowed: false,
      maxCarryForwardDays: 0,
      maxConsecutiveDays: 5,
      allowNegativeBalance: false,
      requiresCancellationApproval: true,
      effectiveFrom: '2025-01-01',
      effectiveTo: null,
      ...overrides,
    })
    .expect(201);
  return apiSuccessEnvelopeSchema(leavePolicyDetailDataSchema).parse(response.body as unknown).data
    .policy;
}

async function assignLeavePolicy(
  agent: TestAgent,
  policyId: string,
  employeeId: string,
  effectiveFrom = '2025-01-01',
) {
  const response = await agent
    .post(`/api/organizations/current/leave/policies/${policyId}/assignments`)
    .send({ employeeId, effectiveFrom })
    .expect(201);
  return apiSuccessEnvelopeSchema(leavePolicyAssignmentDetailDataSchema).parse(
    response.body as unknown,
  ).data.assignment;
}

interface CorePayrollSetup {
  owner: RegisteredUser;
  departmentId: string;
  jobTitleId: string;
  structure: SalaryStructure;
  employee: Employee;
  compensation: EmployeeCompensation;
  period: PayrollPeriod;
}

async function setupCorePayroll(
  app: TestApp,
  prefix: string,
  options: {
    monthlySalary?: number;
    joiningDate?: string;
    employeeOverrides?: Record<string, unknown>;
  } = {},
): Promise<CorePayrollSetup> {
  const owner = await registerUser(app, `${prefix}-owner`);
  await setTimezone(owner.agent, ASIA_KOLKATA);
  const department = await createDepartment(owner.agent, {
    name: `${prefix} Engineering`,
    code: 'ENG',
  });
  const jobTitle = await createJobTitle(owner.agent, department.id, {
    title: `${prefix} Engineer`,
    code: 'SWE',
  });
  const structure = await createStructure(owner.agent, {
    name: `${prefix} Standard structure`,
  });
  const employee = await createEmployee(owner.agent, department.id, jobTitle.id, `${prefix}-emp`, {
    joiningDate: options.joiningDate ?? '2025-01-01',
    ...options.employeeOverrides,
  });
  const compensation = await assignCompensation(
    owner.agent,
    employee.id,
    structure.id,
    options.monthlySalary ?? 30000,
    options.joiningDate ?? '2025-01-01',
  );
  const period = await createPeriod(owner.agent, { name: `${prefix} June 2026` });

  return {
    owner,
    departmentId: department.id,
    jobTitleId: jobTitle.id,
    structure,
    employee,
    compensation,
    period,
  };
}

describeWithDatabase('payroll management API', () => {
  beforeAll(() => {
    database = createDatabase({ connectionString: databaseUrl ?? '', poolMax: 4 });
  });

  afterAll(async () => {
    if (database) {
      const client = database.client;
      await client.payrollAdjustment.deleteMany();
      await client.payslip.deleteMany();
      await client.payrollRunEmployee.deleteMany();
      await client.payrollRunExclusion.deleteMany();
      await client.payrollRun.deleteMany();
      await client.payrollPeriod.deleteMany();
      await client.employeeCompensation.deleteMany();
      await client.salaryStructureComponent.deleteMany();
      await client.salaryStructure.deleteMany();
      await client.payrollPolicy.deleteMany();
      await client.attendanceCorrection.deleteMany();
      await client.attendanceRecord.deleteMany();
      await client.leaveBalanceTransaction.deleteMany();
      await client.leaveRequest.deleteMany();
      await client.leaveBalance.deleteMany();
      await client.leavePolicyAssignment.deleteMany();
      await client.leavePolicy.deleteMany();
      await client.leaveType.deleteMany();
      await client.employeeScheduleAssignment.deleteMany();
      await client.holiday.deleteMany();
      await client.workSchedule.deleteMany();
      await client.attendancePolicy.deleteMany();
    }

    await database?.disconnect();
  });

  beforeEach(async () => {
    currentTime = new Date(CLOCK);
    const client = getDatabase().client;
    await client.payrollAdjustment.deleteMany();
    await client.payslip.deleteMany();
    await client.payrollRunEmployee.deleteMany();
    await client.payrollRunExclusion.deleteMany();
    await client.payrollRun.deleteMany();
    await client.payrollPeriod.deleteMany();
    await client.employeeCompensation.deleteMany();
    await client.salaryStructureComponent.deleteMany();
    await client.salaryStructure.deleteMany();
    await client.payrollPolicy.deleteMany();
    await client.attendanceCorrection.deleteMany();
    await client.attendanceRecord.deleteMany();
    await client.leaveBalanceTransaction.deleteMany();
    await client.leaveRequest.deleteMany();
    await client.leaveBalance.deleteMany();
    await client.leavePolicyAssignment.deleteMany();
    await client.leavePolicy.deleteMany();
    await client.leaveType.deleteMany();
    await client.employeeScheduleAssignment.deleteMany();
    await client.holiday.deleteMany();
    await client.workSchedule.deleteMany();
    await client.attendancePolicy.deleteMany();
    await client.auditLog.deleteMany();
    await client.session.deleteMany();
    await client.employeeNumberCounter.deleteMany();
    await client.employee.deleteMany();
    await client.jobTitle.deleteMany();
    await client.department.deleteMany();
    await client.membership.deleteMany();
    await client.rolePermission.deleteMany();
    await client.role.deleteMany();
    await client.organization.deleteMany();
    await client.user.deleteMany();
  });

  it('configures payroll policy and salary structures with effective-date and usage safeguards', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'policy-owner');
    await setTimezone(owner.agent, ASIA_KOLKATA);

    const policyResponse = await owner.agent
      .get('/api/organizations/current/payroll/policy')
      .expect(200);
    const defaults = apiSuccessEnvelopeSchema(payrollPolicyDataSchema).parse(
      policyResponse.body as unknown,
    ).data.policy;
    expect(defaults).toMatchObject({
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
    });

    const invalidPolicy = await owner.agent
      .patch('/api/organizations/current/payroll/policy')
      .send({})
      .expect(422);
    expectFailure(invalidPolicy.body, API_ERROR_CODES.VALIDATION_ERROR);

    const updatedPolicyResponse = await owner.agent
      .patch('/api/organizations/current/payroll/policy')
      .send({
        currency: 'USD',
        currencyPrecision: 2,
        roundingMode: 'HALF_EVEN',
        frequency: 'BIWEEKLY',
        payBasis: 'FIXED_30_DAYS',
        lateDeductionEnabled: true,
        lateGraceMinutes: 15,
        lateOccurrencesPerDay: 2,
      })
      .expect(200);
    const updatedPolicy = apiSuccessEnvelopeSchema(payrollPolicyDataSchema).parse(
      updatedPolicyResponse.body as unknown,
    ).data.policy;
    expect(updatedPolicy).toMatchObject({
      currency: 'USD',
      roundingMode: 'HALF_EVEN',
      frequency: 'BIWEEKLY',
      payBasis: 'FIXED_30_DAYS',
      lateDeductionEnabled: true,
      lateGraceMinutes: 15,
      lateOccurrencesPerDay: 2,
    });
    expect(await auditCount(owner.orgId, 'PAYROLL_POLICY_UPDATED')).toBe(1);

    const department = await createDepartment(owner.agent, { name: 'Payroll Operations' });
    const jobTitle = await createJobTitle(owner.agent, department.id, { title: 'Payroll Analyst' });
    const structure = await createStructure(owner.agent);
    expect(structure).toMatchObject({
      name: 'Standard structure',
      code: 'STD',
      isActive: true,
      compensationCount: 0,
      activeCompensationCount: 0,
    });
    expect(structure.components.map((component) => component.code)).toEqual([
      'BASIC',
      'HRA',
      'SPECIAL',
      'PF',
      'PT',
    ]);
    expect(structure.components.find((component) => component.code === 'HRA')).toMatchObject({
      calculationType: 'PERCENTAGE',
      percentage: 40,
      percentageBase: 'BASIC',
    });
    expect(await auditCount(owner.orgId, 'SALARY_STRUCTURE_CREATED')).toBe(1);

    const duplicateCode = await owner.agent
      .post('/api/organizations/current/payroll/salary-structures')
      .send({
        name: 'Another structure',
        code: 'STD',
        effectiveFrom: '2025-01-01',
        components: standardComponents(),
      })
      .expect(409);
    expectFailure(duplicateCode.body, API_ERROR_CODES.SALARY_STRUCTURE_CODE_IN_USE);

    const duplicateName = await owner.agent
      .post('/api/organizations/current/payroll/salary-structures')
      .send({
        name: 'Standard structure',
        code: 'ANOTHER',
        effectiveFrom: '2025-01-01',
        components: standardComponents(),
      })
      .expect(409);
    expectFailure(duplicateName.body, API_ERROR_CODES.SALARY_STRUCTURE_NAME_IN_USE);

    const updatedStructureResponse = await owner.agent
      .patch(`/api/organizations/current/payroll/salary-structures/${structure.id}`)
      .send({ name: 'Standard structure v2', description: 'Updated before assignment' })
      .expect(200);
    const updatedStructure = apiSuccessEnvelopeSchema(salaryStructureDetailDataSchema).parse(
      updatedStructureResponse.body as unknown,
    ).data.structure;
    expect(updatedStructure.name).toBe('Standard structure v2');
    expect(updatedStructure.description).toBe('Updated before assignment');
    expect(await auditCount(owner.orgId, 'SALARY_STRUCTURE_UPDATED')).toBe(1);

    const employee = await createEmployee(owner.agent, department.id, jobTitle.id, 'policy-emp');
    await assignCompensation(owner.agent, employee.id, structure.id, 30000, '2025-01-01');

    const lockedStructure = await owner.agent
      .patch(`/api/organizations/current/payroll/salary-structures/${structure.id}`)
      .send({ components: standardComponents() })
      .expect(409);
    expectFailure(lockedStructure.body, API_ERROR_CODES.SALARY_STRUCTURE_IN_USE);

    const lockedDeactivate = await owner.agent
      .patch(`/api/organizations/current/payroll/salary-structures/${structure.id}/status`)
      .send({ isActive: false })
      .expect(409);
    expectFailure(lockedDeactivate.body, API_ERROR_CODES.SALARY_STRUCTURE_IN_USE);

    const legacy = await createStructure(owner.agent, {
      name: 'Legacy structure',
      code: 'LEGACY',
    });
    const deactivatedResponse = await owner.agent
      .patch(`/api/organizations/current/payroll/salary-structures/${legacy.id}/status`)
      .send({ isActive: false })
      .expect(200);
    const deactivated = apiSuccessEnvelopeSchema(salaryStructureDetailDataSchema).parse(
      deactivatedResponse.body as unknown,
    ).data.structure;
    expect(deactivated.isActive).toBe(false);
    expect(await auditCount(owner.orgId, 'SALARY_STRUCTURE_STATUS_CHANGED')).toBe(1);

    const inactiveAssignment = await owner.agent
      .post('/api/organizations/current/payroll/employee-compensations')
      .send({
        employeeId: employee.id,
        salaryStructureId: legacy.id,
        monthlySalary: 25000,
        effectiveFrom: '2026-01-01',
      })
      .expect(409);
    expectFailure(inactiveAssignment.body, API_ERROR_CODES.SALARY_STRUCTURE_INACTIVE);

    const listResponse = await owner.agent
      .get('/api/organizations/current/payroll/salary-structures')
      .expect(200);
    const list = apiSuccessEnvelopeSchema(salaryStructureListDataSchema).parse(
      listResponse.body as unknown,
    ).data;
    expect(list.structures.map((entry) => entry.code).sort()).toEqual(['LEGACY', 'STD']);
  });

  it('maintains effective-dated compensation revisions and prevents overlaps', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'comp-owner');
    await setTimezone(owner.agent, ASIA_KOLKATA);
    const department = await createDepartment(owner.agent, { name: 'Comp Engineering' });
    const jobTitle = await createJobTitle(owner.agent, department.id, {
      title: 'Comp Engineer',
    });
    const structure = await createStructure(owner.agent, {
      name: 'Future structure',
      effectiveFrom: '2025-07-01',
    });
    const employee = await createEmployee(owner.agent, department.id, jobTitle.id, 'comp-emp', {
      joiningDate: '2025-01-01',
    });

    const beforeJoining = await owner.agent
      .post('/api/organizations/current/payroll/employee-compensations')
      .send({
        employeeId: employee.id,
        salaryStructureId: structure.id,
        monthlySalary: 30000,
        effectiveFrom: '2024-12-01',
      })
      .expect(409);
    expectFailure(beforeJoining.body, API_ERROR_CODES.EMPLOYEE_COMPENSATION_OUTSIDE_EMPLOYMENT);

    const beforeStructure = await owner.agent
      .post('/api/organizations/current/payroll/employee-compensations')
      .send({
        employeeId: employee.id,
        salaryStructureId: structure.id,
        monthlySalary: 30000,
        effectiveFrom: '2025-06-01',
      })
      .expect(409);
    expectFailure(beforeStructure.body, API_ERROR_CODES.SALARY_STRUCTURE_NOT_EFFECTIVE);

    const first = await assignCompensation(
      owner.agent,
      employee.id,
      structure.id,
      30000,
      '2026-01-01',
      { changeReason: 'Initial assignment' },
    );
    expect(first.revisionNumber).toBe(1);
    expect(first.currency).toBe('INR');
    expect(first.effectiveTo).toBeNull();

    const second = await assignCompensation(
      owner.agent,
      employee.id,
      structure.id,
      35000,
      '2026-06-01',
      { changeReason: 'Promotion' },
    );
    expect(second.revisionNumber).toBe(2);

    const firstAfterRevisionResponse = await owner.agent
      .get(`/api/organizations/current/payroll/employee-compensations/${first.id}`)
      .expect(200);
    const firstAfterRevision = apiSuccessEnvelopeSchema(employeeCompensationDetailDataSchema).parse(
      firstAfterRevisionResponse.body as unknown,
    ).data.compensation;
    expect(firstAfterRevision.effectiveTo).toBe('2026-05-31');

    const allListResponse = await owner.agent
      .get('/api/organizations/current/payroll/employee-compensations')
      .query({ employeeId: employee.id })
      .expect(200);
    const allList = apiSuccessEnvelopeSchema(employeeCompensationListDataSchema).parse(
      allListResponse.body as unknown,
    ).data;
    expect(allList.compensations).toHaveLength(2);

    const openListResponse = await owner.agent
      .get('/api/organizations/current/payroll/employee-compensations')
      .query({ employeeId: employee.id, includeEnded: 'false' })
      .expect(200);
    const openList = apiSuccessEnvelopeSchema(employeeCompensationListDataSchema).parse(
      openListResponse.body as unknown,
    ).data;
    expect(openList.compensations.map((entry) => entry.id)).toEqual([second.id]);

    const overlapResponse = await owner.agent
      .post('/api/organizations/current/payroll/employee-compensations')
      .send({
        employeeId: employee.id,
        salaryStructureId: structure.id,
        monthlySalary: 36000,
        effectiveFrom: '2026-05-01',
      })
      .expect(409);
    expectFailure(overlapResponse.body, API_ERROR_CODES.EMPLOYEE_COMPENSATION_OVERLAP);

    const endAlreadyEnded = await owner.agent
      .patch(`/api/organizations/current/payroll/employee-compensations/${first.id}/end`)
      .send({ effectiveTo: '2026-05-31' })
      .expect(409);
    expectFailure(endAlreadyEnded.body, API_ERROR_CODES.EMPLOYEE_COMPENSATION_ALREADY_ENDED);

    const endBeforeStart = await owner.agent
      .patch(`/api/organizations/current/payroll/employee-compensations/${second.id}/end`)
      .send({ effectiveTo: '2026-05-01' })
      .expect(409);
    expectFailure(endBeforeStart.body, API_ERROR_CODES.EMPLOYEE_COMPENSATION_INVALID_RANGE);

    const endedResponse = await owner.agent
      .patch(`/api/organizations/current/payroll/employee-compensations/${second.id}/end`)
      .send({ effectiveTo: '2026-06-30' })
      .expect(200);
    const ended = apiSuccessEnvelopeSchema(employeeCompensationDetailDataSchema).parse(
      endedResponse.body as unknown,
    ).data.compensation;
    expect(ended.effectiveTo).toBe('2026-06-30');

    const overlapEnded = await owner.agent
      .post('/api/organizations/current/payroll/employee-compensations')
      .send({
        employeeId: employee.id,
        salaryStructureId: structure.id,
        monthlySalary: 36000,
        effectiveFrom: '2026-06-15',
      })
      .expect(409);
    expectFailure(overlapEnded.body, API_ERROR_CODES.EMPLOYEE_COMPENSATION_OVERLAP);

    const third = await assignCompensation(
      owner.agent,
      employee.id,
      structure.id,
      40000,
      '2026-07-01',
      { changeReason: 'Annual review' },
    );
    expect(third.revisionNumber).toBe(3);

    const optionsResponse = await owner.agent
      .get('/api/organizations/current/payroll/employee-compensations/options')
      .expect(200);
    const options = apiSuccessEnvelopeSchema(payrollEmployeeListDataSchema).parse(
      optionsResponse.body as unknown,
    ).data;
    expect(options.employees.map((entry) => entry.id)).toContain(employee.id);

    expect(await auditCount(owner.orgId, 'EMPLOYEE_COMPENSATION_ASSIGNED')).toBe(3);
    expect(await auditCount(owner.orgId, 'EMPLOYEE_COMPENSATION_ENDED')).toBe(1);

    const assignmentAudit = await getDatabase().client.auditLog.findFirstOrThrow({
      where: { organizationId: owner.orgId, action: 'EMPLOYEE_COMPENSATION_ASSIGNED' },
    });
    expect(JSON.stringify(assignmentAudit.metadata)).not.toContain('30000');
  });

  it('prevents duplicate and overlapping periods and duplicate active runs', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'period-owner');

    const period = await createPeriod(owner.agent, { name: 'June 2026' });
    expect(period).toMatchObject({
      frequency: 'MONTHLY',
      runCount: 0,
      activeRunId: null,
    });
    expect(await auditCount(owner.orgId, 'PAYROLL_PERIOD_CREATED')).toBe(1);

    const duplicateDates = await owner.agent
      .post('/api/organizations/current/payroll/periods')
      .send({
        name: 'June duplicate',
        startDate: '2026-06-01',
        endDate: '2026-06-30',
        payDate: '2026-07-01',
      })
      .expect(409);
    expectFailure(duplicateDates.body, API_ERROR_CODES.PAYROLL_PERIOD_DUPLICATE);

    const overlapping = await owner.agent
      .post('/api/organizations/current/payroll/periods')
      .send({
        name: 'June overlap',
        startDate: '2026-06-15',
        endDate: '2026-07-15',
        payDate: '2026-07-20',
      })
      .expect(409);
    expectFailure(overlapping.body, API_ERROR_CODES.PAYROLL_PERIOD_OVERLAP);

    const duplicateName = await owner.agent
      .post('/api/organizations/current/payroll/periods')
      .send({
        name: 'June 2026',
        startDate: '2026-07-01',
        endDate: '2026-07-31',
        payDate: '2026-08-01',
      })
      .expect(409);
    expectFailure(duplicateName.body, API_ERROR_CODES.PAYROLL_PERIOD_DUPLICATE);

    const invalidDates = await owner.agent
      .post('/api/organizations/current/payroll/periods')
      .send({
        name: 'Bad dates',
        startDate: '2026-08-01',
        endDate: '2026-08-31',
        payDate: '2026-07-31',
      })
      .expect(422);
    expectFailure(invalidDates.body, API_ERROR_CODES.VALIDATION_ERROR);

    const periodsResponse = await owner.agent
      .get('/api/organizations/current/payroll/periods')
      .expect(200);
    const periods = apiSuccessEnvelopeSchema(payrollPeriodListDataSchema).parse(
      periodsResponse.body as unknown,
    ).data;
    expect(periods.periods.map((entry) => entry.id)).toEqual([period.id]);

    const run = await createRun(owner.agent, period.id);
    expect(run).toMatchObject({
      status: 'DRAFT',
      runNumber: 1,
      currency: 'INR',
      currencyPrecision: 2,
      roundingMode: 'HALF_UP',
      employeeCount: 0,
    });
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_CREATED')).toBe(1);

    const duplicateRun = await owner.agent
      .post('/api/organizations/current/payroll/runs')
      .send({ periodId: period.id })
      .expect(409);
    expectFailure(duplicateRun.body, API_ERROR_CODES.PAYROLL_RUN_DUPLICATE);

    const periodWithRunResponse = await owner.agent
      .get(`/api/organizations/current/payroll/periods/${period.id}`)
      .expect(200);
    const periodWithRun = apiSuccessEnvelopeSchema(payrollPeriodDetailDataSchema).parse(
      periodWithRunResponse.body as unknown,
    ).data.period;
    expect(periodWithRun.runCount).toBe(1);
    expect(periodWithRun.activeRunId).toBe(run.id);

    const cancelResponse = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/cancel`)
      .send({ reason: 'Created by mistake' })
      .expect(200);
    const cancelled = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      cancelResponse.body as unknown,
    ).data.run;
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancellationReason).toBe('Created by mistake');
    expect(cancelled.cancelledBy?.id).toBe(owner.userId);
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_CANCELLED')).toBe(1);

    const periodAfterCancel = apiSuccessEnvelopeSchema(payrollPeriodDetailDataSchema).parse(
      (await owner.agent.get(`/api/organizations/current/payroll/periods/${period.id}`).expect(200))
        .body as unknown,
    ).data.period;
    expect(periodAfterCancel.activeRunId).toBeNull();

    const secondRun = await createRun(owner.agent, period.id);
    expect(secondRun.runNumber).toBe(2);
    expect(secondRun.status).toBe('DRAFT');
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_CREATED')).toBe(2);

    const listResponse = await owner.agent
      .get('/api/organizations/current/payroll/runs')
      .query({ periodId: period.id, status: 'DRAFT', page: 1, pageSize: 10 })
      .expect(200);
    const list = apiSuccessEnvelopeSchema(payrollRunListDataSchema).parse(
      listResponse.body as unknown,
    ).data;
    expect(list.runs.map((entry) => entry.id)).toEqual([secondRun.id]);
    expect(list.pagination).toEqual({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
  });

  it('runs the full payroll lifecycle from preview through approval, payslips, payments, adjustments, and reports', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'lifecycle-owner');
    await setTimezone(owner.agent, ASIA_KOLKATA);
    const selfUser = await registerUser(app, 'lifecycle-self');
    await addMembership(owner.orgId, selfUser.userId, 'employee');
    await switchOrganization(selfUser.agent, owner.orgId);

    const department = await createDepartment(owner.agent, { name: 'Lifecycle Engineering' });
    const jobTitle = await createJobTitle(owner.agent, department.id, {
      title: 'Lifecycle Engineer',
    });
    const structure = await createStructure(owner.agent, {
      name: 'Lifecycle structure',
    });
    const employeeOne = await createEmployee(owner.agent, department.id, jobTitle.id, 'life-one', {
      firstName: 'Grace',
      lastName: 'Hopper',
      userId: selfUser.userId,
    });
    const employeeTwo = await createEmployee(owner.agent, department.id, jobTitle.id, 'life-two', {
      firstName: 'Alan',
      lastName: 'Turing',
    });
    const employeeThree = await createEmployee(
      owner.agent,
      department.id,
      jobTitle.id,
      'life-three',
      { firstName: 'Katherine', lastName: 'Johnson' },
    );
    const schedule = await createSchedule(owner.agent, { name: 'Lifecycle hours' });
    await assignSchedule(owner.agent, schedule.id, employeeOne.id, '2025-01-01');

    await assignCompensation(owner.agent, employeeOne.id, structure.id, 30000, '2025-01-01');
    await assignCompensation(owner.agent, employeeTwo.id, structure.id, 20000, '2025-01-01');
    const period = await createPeriod(owner.agent, { name: 'Lifecycle June 2026' });
    const run = await createRun(owner.agent, period.id);

    const excludedResponse = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/exclusions`)
      .send({ employeeId: employeeThree.id, reason: 'No compensation assigned yet' })
      .expect(201);
    const excludedRun = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      excludedResponse.body as unknown,
    ).data.run;
    expect(excludedRun.exclusions).toHaveLength(1);
    expect(excludedRun.exclusions[0]?.employee.id).toBe(employeeThree.id);
    expect(await auditCount(owner.orgId, 'PAYROLL_EMPLOYEE_EXCLUDED')).toBe(1);

    const duplicateExclusion = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/exclusions`)
      .send({ employeeId: employeeThree.id, reason: 'Again' })
      .expect(409);
    expectFailure(duplicateExclusion.body, API_ERROR_CODES.PAYROLL_EMPLOYEE_ALREADY_EXCLUDED);

    const previewResponse = await owner.agent
      .get(`/api/organizations/current/payroll/runs/${run.id}/preview`)
      .expect(200);
    const preview = apiSuccessEnvelopeSchema(payrollPreviewDataSchema).parse(
      previewResponse.body as unknown,
    ).data;
    expect(preview.canProcess).toBe(true);
    expect(preview.errors).toEqual([]);
    expect(preview.warnings).toHaveLength(2);
    expect(preview.totals).toEqual({
      employeeCount: 2,
      grossEarnings: 72000,
      totalDeductions: 6400,
      netPay: 65600,
    });
    const previewOne = preview.employees.find((entry) => entry.employee.id === employeeOne.id);
    const previewTwo = preview.employees.find((entry) => entry.employee.id === employeeTwo.id);
    const previewThree = preview.employees.find((entry) => entry.employee.id === employeeThree.id);
    expect(previewThree).toMatchObject({
      included: false,
      exclusionReason: 'No compensation assigned yet',
      calculation: null,
    });
    expect(previewOne?.included).toBe(true);
    expect(previewOne?.calculation).toMatchObject({
      currency: 'INR',
      precision: 2,
      grossEarnings: 43000,
      totalDeductions: 3800,
      netPay: 39200,
    });
    expect(previewOne?.calculation?.earnings.map((line) => [line.code, line.amount])).toEqual([
      ['BASIC', 30000],
      ['HRA', 12000],
      ['SPECIAL', 1000],
    ]);
    expect(previewOne?.calculation?.deductions.map((line) => [line.code, line.amount])).toEqual([
      ['PF', 3600],
      ['PT', 200],
    ]);
    expect(previewOne?.calculation?.attendance).toMatchObject({
      employedDays: 30,
      payableDays: 30,
      denominatorDays: 30,
    });
    expect(previewTwo?.calculation).toMatchObject({
      grossEarnings: 29000,
      totalDeductions: 2600,
      netPay: 26400,
    });

    const removeExclusion = await owner.agent
      .delete(`/api/organizations/current/payroll/runs/${run.id}/exclusions/${employeeThree.id}`)
      .expect(200);
    const afterRemove = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      removeExclusion.body as unknown,
    ).data.run;
    expect(afterRemove.exclusions).toHaveLength(0);
    expect(await auditCount(owner.orgId, 'PAYROLL_EMPLOYEE_INCLUDED')).toBe(1);

    const previewWithErrorResponse = await owner.agent
      .get(`/api/organizations/current/payroll/runs/${run.id}/preview`)
      .expect(200);
    const previewWithError = apiSuccessEnvelopeSchema(payrollPreviewDataSchema).parse(
      previewWithErrorResponse.body as unknown,
    ).data;
    expect(previewWithError.canProcess).toBe(false);
    expect(previewWithError.errors).toHaveLength(1);
    expect(previewWithError.errors[0]).toMatchObject({
      employeeId: employeeThree.id,
      code: API_ERROR_CODES.PAYROLL_MISSING_COMPENSATION,
    });

    const blockedProcess = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/process`)
      .expect(409);
    expectFailure(blockedProcess.body, API_ERROR_CODES.PAYROLL_MISSING_COMPENSATION);

    await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/exclusions`)
      .send({ employeeId: employeeThree.id, reason: 'No compensation assigned yet' })
      .expect(201);

    const processed = await processRun(owner.agent, run.id);
    expect(processed).toMatchObject({
      status: 'PROCESSING',
      calculationVersion: 1,
      employeeCount: 2,
      totalGross: 72000,
      totalDeductions: 6400,
      totalNet: 65600,
    });
    expect(processed.employees).toHaveLength(2);
    expect(processed.employees.every((entry) => entry.calculation.grossEarnings > 0)).toBe(true);
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_PROCESSED')).toBe(1);

    const notEditable = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/exclusions`)
      .send({ employeeId: employeeTwo.id, reason: 'Too late' })
      .expect(409);
    expectFailure(notEditable.body, API_ERROR_CODES.PAYROLL_RUN_NOT_EDITABLE);

    const attendanceResponse = await owner.agent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: employeeOne.id,
        attendanceDate: '2026-06-01',
        source: 'ADMIN',
        status: 'PRESENT',
        checkInAt: '2026-06-01T03:30:00.000Z',
        checkOutAt: '2026-06-01T12:30:00.000Z',
        notes: 'Present for June payroll',
      })
      .expect(201);
    const attendanceRecord = apiSuccessEnvelopeSchema(attendanceRecordDetailDataSchema).parse(
      attendanceResponse.body as unknown,
    ).data.record;
    expect(attendanceRecord.employee.id).toBe(employeeOne.id);

    const recalculatedResponse = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/recalculate`)
      .expect(200);
    const recalculated = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      recalculatedResponse.body as unknown,
    ).data.run;
    expect(recalculated.status).toBe('PROCESSING');
    expect(recalculated.calculationVersion).toBe(2);
    expect(recalculated.totalGross).toBe(72000);
    const recalculatedOne = recalculated.employees.find(
      (entry) => entry.employee.id === employeeOne.id,
    );
    expect(recalculatedOne?.calculation.attendance.presentDays).toBe(1);
    expect(recalculatedOne?.calculation.warnings).toEqual([]);
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_RECALCULATED')).toBe(1);

    const reviewed = await reviewRun(owner.agent, run.id, { note: 'Looks correct' });
    expect(reviewed.status).toBe('REVIEWED');
    expect(reviewed.reviewedBy?.id).toBe(owner.userId);
    expect(reviewed.reviewedNote).toBe('Looks correct');
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_REVIEWED')).toBe(1);

    const paymentsBeforeApproval = await owner.agent
      .patch(`/api/organizations/current/payroll/runs/${run.id}/payments`)
      .send({
        payments: [
          {
            employeeId: employeeOne.id,
            paymentStatus: 'PAID',
            paymentDate: '2026-07-02',
            paymentReference: 'NEFT-1',
          },
        ],
      })
      .expect(409);
    expectFailure(paymentsBeforeApproval.body, API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE);

    const missingReason = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/reject`)
      .send({})
      .expect(422);
    expectFailure(missingReason.body, API_ERROR_CODES.VALIDATION_ERROR);

    const rejected = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/reject`)
      .send({ reason: 'Recheck attendance input' })
      .expect(200);
    const rejectedRun = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      rejected.body as unknown,
    ).data.run;
    expect(rejectedRun).toMatchObject({
      status: 'DRAFT',
      rejectionReason: 'Recheck attendance input',
      employeeCount: 0,
      totalGross: 0,
      totalDeductions: 0,
      totalNet: 0,
    });
    expect(rejectedRun.employees).toEqual([]);
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_REJECTED')).toBe(1);

    const reprocessed = await processRun(owner.agent, run.id);
    expect(reprocessed.calculationVersion).toBe(3);
    await reviewRun(owner.agent, run.id);
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_REVIEWED')).toBe(2);

    const approved = await approveRun(owner.agent, run.id, { note: 'Approved for June' });
    expect(approved.status).toBe('APPROVED');
    expect(approved.approvedBy?.id).toBe(owner.userId);
    expect(approved.approvalNote).toBe('Approved for June');
    expect(approved.payslipCount).toBe(2);
    const runOne = approved.employees.find((entry) => entry.employee.id === employeeOne.id);
    const runTwo = approved.employees.find((entry) => entry.employee.id === employeeTwo.id);
    expect(runOne?.payslipId).toBeTruthy();
    expect(runTwo?.payslipId).toBeTruthy();
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_APPROVED')).toBe(1);

    const approveAgain = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/approve`)
      .send({})
      .expect(409);
    expectFailure(approveAgain.body, API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE);

    const processAfterApprove = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/process`)
      .expect(409);
    expectFailure(processAfterApprove.body, API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE);

    const cancelAfterApprove = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/cancel`)
      .send({ reason: 'Cannot cancel now' })
      .expect(409);
    expectFailure(cancelAfterApprove.body, API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE);

    const payslipOneId = runOne?.payslipId ?? '';
    const payslipTwoId = runTwo?.payslipId ?? '';

    const adminListResponse = await owner.agent
      .get('/api/organizations/current/payroll/payslips')
      .query({ page: 1, pageSize: 1 })
      .expect(200);
    const adminList = apiSuccessEnvelopeSchema(payslipListDataSchema).parse(
      adminListResponse.body as unknown,
    ).data;
    expect(adminList.pagination).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    expect(adminList.payslips).toHaveLength(1);

    const adminDetailResponse = await owner.agent
      .get(`/api/organizations/current/payroll/payslips/${payslipOneId}`)
      .expect(200);
    const adminPayslip = apiSuccessEnvelopeSchema(payslipDetailDataSchema).parse(
      adminDetailResponse.body as unknown,
    ).data.payslip;
    expect(adminPayslip).toMatchObject({
      runId: run.id,
      runNumber: 1,
      currency: 'INR',
      precision: 2,
      grossEarnings: 43000,
      totalDeductions: 3800,
      netPay: 39200,
      paymentStatus: 'PENDING',
    });
    expect(adminPayslip.employee.id).toBe(employeeOne.id);
    expect(adminPayslip.period.name).toBe('Lifecycle June 2026');
    expect(adminPayslip.calculation.segments).toHaveLength(1);
    expect(adminPayslip.issuedBy?.id).toBe(owner.userId);

    const selfListResponse = await selfUser.agent
      .get('/api/organizations/current/payroll/me/payslips')
      .expect(200);
    const selfList = apiSuccessEnvelopeSchema(payslipListDataSchema).parse(
      selfListResponse.body as unknown,
    ).data;
    expect(selfList.payslips.map((entry) => entry.id)).toEqual([payslipOneId]);
    expect(selfList.pagination.total).toBe(1);

    const selfDetailResponse = await selfUser.agent
      .get(`/api/organizations/current/payroll/me/payslips/${payslipOneId}`)
      .expect(200);
    const selfPayslip = apiSuccessEnvelopeSchema(payslipDetailDataSchema).parse(
      selfDetailResponse.body as unknown,
    ).data.payslip;
    expect(selfPayslip.id).toBe(payslipOneId);
    expect(selfPayslip.netPay).toBe(39200);

    const selfOtherPayslip = await selfUser.agent
      .get(`/api/organizations/current/payroll/me/payslips/${payslipTwoId}`)
      .expect(403);
    expectFailure(selfOtherPayslip.body, API_ERROR_CODES.PAYSLIP_SELF_ACCESS_DENIED);

    const selfOtherFilter = await selfUser.agent
      .get('/api/organizations/current/payroll/me/payslips')
      .query({ employeeId: employeeTwo.id })
      .expect(403);
    expectFailure(selfOtherFilter.body, API_ERROR_CODES.PAYSLIP_SELF_ACCESS_DENIED);

    await selfUser.agent.get('/api/organizations/current/payroll/payslips').expect(403);
    await selfUser.agent
      .get(`/api/organizations/current/payroll/payslips/${payslipOneId}`)
      .expect(403);

    const selfPdf = await selfUser.agent
      .get(`/api/organizations/current/payroll/me/payslips/${payslipOneId}/pdf`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(String(selfPdf.headers['content-type'])).toContain('application/pdf');
    expect(String(selfPdf.headers['content-disposition'])).toContain('attachment');
    expect(String(selfPdf.headers['content-disposition'])).toContain(adminPayslip.payslipNumber);
    expect(Buffer.isBuffer(selfPdf.body)).toBe(true);
    expect((selfPdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    const selfPrint = await selfUser.agent
      .get(`/api/organizations/current/payroll/me/payslips/${payslipOneId}/print`)
      .expect(200);
    expect(String(selfPrint.headers['content-type'])).toContain('text/html');
    expect(selfPrint.text).toContain(adminPayslip.payslipNumber);
    expect(selfPrint.text).toContain('Grace Hopper');
    expect(selfPrint.text).toContain('window.print');

    const invalidPaidPayload = await owner.agent
      .patch(`/api/organizations/current/payroll/runs/${run.id}/payments`)
      .send({
        payments: [
          {
            employeeId: employeeOne.id,
            paymentStatus: 'PAID',
            paymentDate: null,
            paymentReference: null,
          },
        ],
      })
      .expect(422);
    expectFailure(invalidPaidPayload.body, API_ERROR_CODES.VALIDATION_ERROR);

    const duplicatePayment = await owner.agent
      .patch(`/api/organizations/current/payroll/runs/${run.id}/payments`)
      .send({
        payments: [
          { employeeId: employeeOne.id, paymentStatus: 'PENDING' },
          { employeeId: employeeOne.id, paymentStatus: 'PENDING' },
        ],
      })
      .expect(409);
    expectFailure(duplicatePayment.body, API_ERROR_CODES.PAYROLL_PAYMENT_INVALID);

    const unknownPaymentEmployee = await owner.agent
      .patch(`/api/organizations/current/payroll/runs/${run.id}/payments`)
      .send({
        payments: [{ employeeId: employeeThree.id, paymentStatus: 'PENDING' }],
      })
      .expect(409);
    expectFailure(unknownPaymentEmployee.body, API_ERROR_CODES.PAYROLL_PAYMENT_INVALID);

    const failedPaymentResponse = await owner.agent
      .patch(`/api/organizations/current/payroll/runs/${run.id}/payments`)
      .send({
        payments: [
          {
            employeeId: employeeOne.id,
            paymentStatus: 'FAILED',
            paymentDate: '2026-07-02',
            paymentNotes: 'Bank declined the transfer',
          },
        ],
      })
      .expect(200);
    const failedPaymentRun = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      failedPaymentResponse.body as unknown,
    ).data.run;
    expect(failedPaymentRun.status).toBe('APPROVED');
    const failedOne = failedPaymentRun.employees.find(
      (entry) => entry.employee.id === employeeOne.id,
    );
    expect(failedOne).toMatchObject({
      paymentStatus: 'FAILED',
      paymentDate: '2026-07-02',
      paymentNotes: 'Bank declined the transfer',
    });
    expect(await auditCount(owner.orgId, 'PAYROLL_PAYMENT_UPDATED')).toBe(1);

    const paidOneResponse = await owner.agent
      .patch(`/api/organizations/current/payroll/runs/${run.id}/payments`)
      .send({
        payments: [
          {
            employeeId: employeeOne.id,
            paymentStatus: 'PAID',
            paymentDate: '2026-07-02',
            paymentReference: 'NEFT-ONE',
          },
        ],
      })
      .expect(200);
    const paidOneRun = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      paidOneResponse.body as unknown,
    ).data.run;
    expect(paidOneRun.status).toBe('APPROVED');
    expect(
      paidOneRun.employees.find((entry) => entry.employee.id === employeeOne.id),
    ).toMatchObject({ paymentStatus: 'PAID', paymentReference: 'NEFT-ONE' });
    expect(await auditCount(owner.orgId, 'PAYROLL_PAYMENT_UPDATED')).toBe(2);

    const revertPaid = await owner.agent
      .patch(`/api/organizations/current/payroll/runs/${run.id}/payments`)
      .send({
        payments: [{ employeeId: employeeOne.id, paymentStatus: 'PENDING' }],
      })
      .expect(409);
    expectFailure(revertPaid.body, API_ERROR_CODES.PAYROLL_PAYMENT_INVALID);

    const paidTwoResponse = await owner.agent
      .patch(`/api/organizations/current/payroll/runs/${run.id}/payments`)
      .send({
        payments: [
          {
            employeeId: employeeTwo.id,
            paymentStatus: 'PAID',
            paymentDate: '2026-07-02',
            paymentReference: 'NEFT-TWO',
          },
        ],
      })
      .expect(200);
    const paidRun = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      paidTwoResponse.body as unknown,
    ).data.run;
    expect(paidRun.status).toBe('PAID');
    expect(paidRun.employees.every((entry) => entry.paymentStatus === 'PAID')).toBe(true);
    expect(await auditCount(owner.orgId, 'PAYROLL_PAYMENT_UPDATED')).toBe(3);

    const paymentAfterPaid = await owner.agent
      .patch(`/api/organizations/current/payroll/runs/${run.id}/payments`)
      .send({
        payments: [
          {
            employeeId: employeeTwo.id,
            paymentStatus: 'FAILED',
            paymentNotes: 'Too late',
          },
        ],
      })
      .expect(409);
    expectFailure(paymentAfterPaid.body, API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE);

    const adjustmentResponse = await owner.agent
      .post(
        `/api/organizations/current/payroll/runs/${run.id}/employees/${employeeOne.id}/adjustments`,
      )
      .send({ type: 'EARNING', amount: 500, reason: 'Retention bonus correction' })
      .expect(201);
    const adjustedRun = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      adjustmentResponse.body as unknown,
    ).data.run;
    const adjustedOne = adjustedRun.employees.find((entry) => entry.employee.id === employeeOne.id);
    expect(adjustedOne).toMatchObject({
      netPay: 39200,
      adjustmentsNet: 500,
      adjustedNetPay: 39700,
    });
    expect(adjustedOne?.adjustments).toHaveLength(1);
    expect(adjustedOne?.adjustments[0]).toMatchObject({
      type: 'EARNING',
      amount: 500,
      status: 'ACTIVE',
      reason: 'Retention bonus correction',
    });
    const originalAdjustmentId = adjustedOne?.adjustments[0]?.id ?? '';
    expect(await auditCount(owner.orgId, 'PAYROLL_ADJUSTMENT_CREATED')).toBe(1);

    const excessiveDeduction = await owner.agent
      .post(
        `/api/organizations/current/payroll/runs/${run.id}/employees/${employeeOne.id}/adjustments`,
      )
      .send({ type: 'DEDUCTION', amount: 999999, reason: 'Impossible deduction' })
      .expect(409);
    expectFailure(excessiveDeduction.body, API_ERROR_CODES.PAYROLL_ADJUSTMENT_NOT_ALLOWED);

    const reversedResponse = await owner.agent
      .post(
        `/api/organizations/current/payroll/runs/${run.id}/adjustments/${originalAdjustmentId}/reverse`,
      )
      .send({ reason: 'Entered in error' })
      .expect(200);
    const reversedRun = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      reversedResponse.body as unknown,
    ).data.run;
    const reversedOne = reversedRun.employees.find((entry) => entry.employee.id === employeeOne.id);
    expect(reversedOne).toMatchObject({
      netPay: 39200,
      adjustmentsNet: 0,
      adjustedNetPay: 39200,
    });
    const originalAdjustment = reversedOne?.adjustments.find(
      (entry) => entry.id === originalAdjustmentId,
    );
    const reversalAdjustment = reversedOne?.adjustments.find(
      (entry) => entry.reversalOfAdjustmentId === originalAdjustmentId,
    );
    expect(originalAdjustment?.status).toBe('REVERSED');
    expect(reversalAdjustment).toMatchObject({
      type: 'DEDUCTION',
      amount: 500,
      status: 'ACTIVE',
    });
    expect(await auditCount(owner.orgId, 'PAYROLL_ADJUSTMENT_REVERSED')).toBe(1);

    const reverseReversal = await owner.agent
      .post(
        `/api/organizations/current/payroll/runs/${run.id}/adjustments/${reversalAdjustment?.id ?? ''}/reverse`,
      )
      .send({ reason: 'Cannot reverse a reversal' })
      .expect(409);
    expectFailure(reverseReversal.body, API_ERROR_CODES.PAYROLL_ADJUSTMENT_REVERSAL_INVALID);

    const reverseOriginalAgain = await owner.agent
      .post(
        `/api/organizations/current/payroll/runs/${run.id}/adjustments/${originalAdjustmentId}/reverse`,
      )
      .send({ reason: 'Already reversed' })
      .expect(409);
    expectFailure(reverseOriginalAgain.body, API_ERROR_CODES.PAYROLL_ADJUSTMENT_ALREADY_REVERSED);

    const finalAdjustmentResponse = await owner.agent
      .post(
        `/api/organizations/current/payroll/runs/${run.id}/employees/${employeeOne.id}/adjustments`,
      )
      .send({ type: 'EARNING', amount: 1000, reason: 'Final approved bonus' })
      .expect(201);
    const finalRun = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      finalAdjustmentResponse.body as unknown,
    ).data.run;
    const finalOne = finalRun.employees.find((entry) => entry.employee.id === employeeOne.id);
    expect(finalOne).toMatchObject({
      netPay: 39200,
      adjustmentsNet: 1000,
      adjustedNetPay: 40200,
    });
    expect(await auditCount(owner.orgId, 'PAYROLL_ADJUSTMENT_CREATED')).toBe(2);

    const payslipAfterAdjustmentsResponse = await owner.agent
      .get(`/api/organizations/current/payroll/payslips/${payslipOneId}`)
      .expect(200);
    const payslipAfterAdjustments = apiSuccessEnvelopeSchema(payslipDetailDataSchema).parse(
      payslipAfterAdjustmentsResponse.body as unknown,
    ).data.payslip;
    expect(payslipAfterAdjustments).toMatchObject({
      netPay: 39200,
      adjustmentsNet: 1000,
      adjustedNetPay: 40200,
      paymentStatus: 'PAID',
      paymentDate: '2026-07-02',
      paymentReference: 'NEFT-ONE',
    });
    expect(payslipAfterAdjustments.adjustments).toHaveLength(3);

    const foreignAdjustment = await owner.agent
      .post(
        `/api/organizations/current/payroll/runs/${run.id}/employees/${employeeThree.id}/adjustments`,
      )
      .send({ type: 'EARNING', amount: 100, reason: 'Not in run' })
      .expect(404);
    expectFailure(foreignAdjustment.body, API_ERROR_CODES.NOT_FOUND);

    const summaryResponse = await owner.agent
      .get('/api/organizations/current/payroll/reports/summary')
      .expect(200);
    const summary = apiSuccessEnvelopeSchema(payrollSummaryReportDataSchema).parse(
      summaryResponse.body as unknown,
    ).data;
    expect(summary.totals).toEqual({
      runs: 1,
      employees: 2,
      grossEarnings: 72000,
      totalDeductions: 6400,
      netPay: 65600,
      paidAmount: 66600,
      pendingAmount: 0,
    });
    expect(summary.rows).toHaveLength(1);
    expect(summary.rows[0]).toMatchObject({
      runId: run.id,
      runNumber: 1,
      periodName: 'Lifecycle June 2026',
      status: 'PAID',
      employeeCount: 2,
      grossEarnings: 72000,
      totalDeductions: 6400,
      netPay: 65600,
      paidCount: 2,
      pendingCount: 0,
    });

    const employeeReportResponse = await owner.agent
      .get('/api/organizations/current/payroll/reports/employees')
      .expect(200);
    const employeeReport = apiSuccessEnvelopeSchema(payrollEmployeeReportDataSchema).parse(
      employeeReportResponse.body as unknown,
    ).data;
    expect(employeeReport.totals).toEqual({
      employees: 2,
      grossEarnings: 72000,
      totalDeductions: 6400,
      netPay: 65600,
      paidAmount: 66600,
      pendingAmount: 0,
    });
    expect(employeeReport.rows.find((row) => row.employee.id === employeeOne.id)).toMatchObject({
      periods: 1,
      grossEarnings: 43000,
      totalDeductions: 3800,
      netPay: 39200,
      paidAmount: 40200,
      pendingAmount: 0,
    });
    expect(employeeReport.rows.find((row) => row.employee.id === employeeTwo.id)).toMatchObject({
      periods: 1,
      grossEarnings: 29000,
      totalDeductions: 2600,
      netPay: 26400,
      paidAmount: 26400,
      pendingAmount: 0,
    });

    const departmentReportResponse = await owner.agent
      .get('/api/organizations/current/payroll/reports/departments')
      .expect(200);
    const departmentReport = apiSuccessEnvelopeSchema(payrollDepartmentReportDataSchema).parse(
      departmentReportResponse.body as unknown,
    ).data;
    expect(departmentReport.rows).toHaveLength(1);
    expect(departmentReport.rows[0]).toMatchObject({
      department: { id: department.id, name: 'Lifecycle Engineering' },
      employees: 2,
      grossEarnings: 72000,
      totalDeductions: 6400,
      netPay: 65600,
      paidAmount: 66600,
    });
    expect(departmentReport.totals).toEqual({
      employees: 2,
      grossEarnings: 72000,
      totalDeductions: 6400,
      netPay: 65600,
      paidAmount: 66600,
    });

    const componentsReportResponse = await owner.agent
      .get('/api/organizations/current/payroll/reports/components')
      .expect(200);
    const componentsReport = apiSuccessEnvelopeSchema(payrollComponentsReportDataSchema).parse(
      componentsReportResponse.body as unknown,
    ).data;
    expect(componentsReport.earnings.map((row) => [row.code, row.amount, row.occurrences])).toEqual(
      [
        ['BASIC', 50000, 2],
        ['HRA', 20000, 2],
        ['SPECIAL', 2000, 2],
      ],
    );
    expect(
      componentsReport.deductions.map((row) => [row.code, row.amount, row.occurrences]),
    ).toEqual([
      ['PF', 6000, 2],
      ['PT', 400, 2],
    ]);
    expect(componentsReport.totals).toEqual({
      grossEarnings: 72000,
      totalDeductions: 6400,
      netPay: 65600,
    });

    const paymentsReportResponse = await owner.agent
      .get('/api/organizations/current/payroll/reports/payments')
      .expect(200);
    const paymentsReport = apiSuccessEnvelopeSchema(payrollPaymentReportDataSchema).parse(
      paymentsReportResponse.body as unknown,
    ).data;
    expect(paymentsReport.rows).toEqual([
      {
        paymentStatus: 'PENDING',
        employees: 0,
        netPay: 0,
        adjustedNetPay: 0,
      },
      {
        paymentStatus: 'FAILED',
        employees: 0,
        netPay: 0,
        adjustedNetPay: 0,
      },
      {
        paymentStatus: 'PAID',
        employees: 2,
        netPay: 65600,
        adjustedNetPay: 66600,
      },
    ]);
    expect(paymentsReport.totals).toEqual({
      employees: 2,
      netPay: 65600,
      adjustedNetPay: 66600,
    });

    const comparisonResponse = await owner.agent
      .get('/api/organizations/current/payroll/reports/comparison')
      .query({ periodId: period.id })
      .expect(200);
    const comparison = apiSuccessEnvelopeSchema(payrollComparisonReportDataSchema).parse(
      comparisonResponse.body as unknown,
    ).data;
    expect(comparison.rows).toHaveLength(1);
    expect(comparison.deltas).toEqual([]);

    const filteredOutResponse = await owner.agent
      .get('/api/organizations/current/payroll/reports/summary')
      .query({ from: '2026-07-02' })
      .expect(200);
    const filteredOut = apiSuccessEnvelopeSchema(payrollSummaryReportDataSchema).parse(
      filteredOutResponse.body as unknown,
    ).data;
    expect(filteredOut.rows).toEqual([]);
    expect(filteredOut.totals).toEqual({
      runs: 0,
      employees: 0,
      grossEarnings: 0,
      totalDeductions: 0,
      netPay: 0,
      paidAmount: 0,
      pendingAmount: 0,
    });

    const invalidReportFilter = await owner.agent
      .get('/api/organizations/current/payroll/reports/summary')
      .query({ from: '2026-08-01', to: '2026-07-01' })
      .expect(422);
    expectFailure(invalidReportFilter.body, API_ERROR_CODES.VALIDATION_ERROR);

    const processAudit = await getDatabase().client.auditLog.findFirstOrThrow({
      where: { organizationId: owner.orgId, action: 'PAYROLL_RUN_PROCESSED' },
    });
    expect(JSON.stringify(processAudit.metadata)).not.toContain('39200');
    expect(JSON.stringify(processAudit.metadata)).not.toContain('30000');
  }, 60_000);

  it('enforces granular payroll permissions and prevents non-owner self-approval', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'perm-owner');
    await setTimezone(owner.agent, ASIA_KOLKATA);

    const selfUser = await registerUser(app, 'perm-self');
    await addMembership(owner.orgId, selfUser.userId, 'employee');
    await switchOrganization(selfUser.agent, owner.orgId);

    const hrUser = await registerUser(app, 'perm-hr');
    await addMembership(owner.orgId, hrUser.userId, 'hr_manager');
    await switchOrganization(hrUser.agent, owner.orgId);

    const adminUser = await registerUser(app, 'perm-admin');
    await addMembership(owner.orgId, adminUser.userId, 'admin');
    await switchOrganization(adminUser.agent, owner.orgId);

    const approverUser = await registerUser(app, 'perm-approver');
    const approverRoleId = await createCustomRoleId(
      owner.agent,
      'payroll-approver',
      'Payroll Approver',
      ['payroll.view', 'payroll.approve'],
    );
    await addMembershipWithRoleId(owner.orgId, approverUser.userId, approverRoleId);
    await switchOrganization(approverUser.agent, owner.orgId);
    const department = await createDepartment(owner.agent, { name: 'Permission Engineering' });
    const jobTitle = await createJobTitle(owner.agent, department.id, {
      title: 'Permission Engineer',
    });
    const structure = await createStructure(owner.agent, {
      name: 'Permission structure',
    });
    const selfEmployee = await createEmployee(
      owner.agent,
      department.id,
      jobTitle.id,
      'perm-self-emp',
      {
        firstName: 'Self',
        lastName: 'Employee',
        userId: selfUser.userId,
      },
    );
    const approverEmployee = await createEmployee(
      owner.agent,
      department.id,
      jobTitle.id,
      'perm-approver-emp',
      {
        firstName: 'Approver',
        lastName: 'Employee',
        userId: approverUser.userId,
      },
    );
    await assignCompensation(owner.agent, selfEmployee.id, structure.id, 30000, '2025-01-01');
    await assignCompensation(owner.agent, approverEmployee.id, structure.id, 20000, '2025-01-01');
    const period = await createPeriod(owner.agent, { name: 'Permission June 2026' });
    const run = await createRun(owner.agent, period.id);
    await processRun(owner.agent, run.id);

    for (const user of [hrUser, adminUser, selfUser]) {
      await user.agent.get('/api/organizations/current/payroll/policy').expect(403);
      await user.agent.get('/api/organizations/current/payroll/salary-structures').expect(403);
      await user.agent.get('/api/organizations/current/payroll/employee-compensations').expect(403);
      await user.agent.get('/api/organizations/current/payroll/periods').expect(403);
      await user.agent.get('/api/organizations/current/payroll/runs').expect(403);
      await user.agent.get(`/api/organizations/current/payroll/runs/${run.id}`).expect(403);
      await user.agent.get('/api/organizations/current/payroll/payslips').expect(403);
      await user.agent.get('/api/organizations/current/payroll/reports/summary').expect(403);
    }

    const selfEmpty = await selfUser.agent
      .get('/api/organizations/current/payroll/me/payslips')
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(payslipListDataSchema).parse(selfEmpty.body as unknown).data
        .payslips,
    ).toEqual([]);
    await selfUser.agent
      .get('/api/organizations/current/payroll/employee-compensations')
      .expect(403);
    await selfUser.agent
      .post('/api/organizations/current/payroll/salary-structures')
      .send({
        name: 'Forbidden structure',
        code: 'NOPE',
        effectiveFrom: '2025-01-01',
        components: standardComponents(),
      })
      .expect(403);

    const viewerRoleId = await createCustomRoleId(owner.agent, 'payroll-viewer', 'Payroll Viewer', [
      'payroll.view',
    ]);
    const viewerUser = await registerUser(app, 'perm-viewer');
    await addMembershipWithRoleId(owner.orgId, viewerUser.userId, viewerRoleId);
    await switchOrganization(viewerUser.agent, owner.orgId);
    await viewerUser.agent.get('/api/organizations/current/payroll/policy').expect(200);
    await viewerUser.agent.get('/api/organizations/current/payroll/salary-structures').expect(200);
    await viewerUser.agent.get('/api/organizations/current/payroll/runs').expect(200);
    await viewerUser.agent.get(`/api/organizations/current/payroll/runs/${run.id}`).expect(200);
    await viewerUser.agent.get('/api/organizations/current/payroll/periods').expect(200);
    await viewerUser.agent.get('/api/organizations/current/payroll/payslips').expect(200);
    await viewerUser.agent
      .get('/api/organizations/current/payroll/employee-compensations')
      .expect(403);
    await viewerUser.agent
      .get(`/api/organizations/current/payroll/runs/${run.id}/preview`)
      .expect(403);
    await viewerUser.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/process`)
      .expect(403);
    await viewerUser.agent.get('/api/organizations/current/payroll/reports/summary').expect(403);

    const reportViewerRoleId = await createCustomRoleId(
      owner.agent,
      'payroll-reports',
      'Payroll Report Viewer',
      ['payroll.reports.view'],
    );
    const reportViewer = await registerUser(app, 'perm-reports');
    await addMembershipWithRoleId(owner.orgId, reportViewer.userId, reportViewerRoleId);
    await switchOrganization(reportViewer.agent, owner.orgId);
    await reportViewer.agent.get('/api/organizations/current/payroll/policy').expect(200);
    const reportBeforeApproval = await reportViewer.agent
      .get('/api/organizations/current/payroll/reports/summary')
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(payrollSummaryReportDataSchema).parse(
        reportBeforeApproval.body as unknown,
      ).data.rows,
    ).toEqual([]);
    await reportViewer.agent.get('/api/organizations/current/payroll/periods').expect(403);
    await reportViewer.agent.get('/api/organizations/current/payroll/runs').expect(403);
    await reportViewer.agent.get('/api/organizations/current/payroll/payslips').expect(403);
    await reportViewer.agent
      .get('/api/organizations/current/payroll/employee-compensations')
      .expect(403);

    const compensationViewerRoleId = await createCustomRoleId(
      owner.agent,
      'compensation-viewer',
      'Compensation Viewer',
      ['employee_compensation.view'],
    );
    const compensationViewer = await registerUser(app, 'perm-comp');
    await addMembershipWithRoleId(owner.orgId, compensationViewer.userId, compensationViewerRoleId);
    await switchOrganization(compensationViewer.agent, owner.orgId);
    const compList = await compensationViewer.agent
      .get('/api/organizations/current/payroll/employee-compensations')
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(employeeCompensationListDataSchema).parse(compList.body as unknown)
        .data.compensations,
    ).toHaveLength(2);
    await compensationViewer.agent
      .get('/api/organizations/current/payroll/employee-compensations/options')
      .expect(200);
    await compensationViewer.agent
      .get('/api/organizations/current/payroll/salary-structures')
      .expect(200);
    await compensationViewer.agent
      .post('/api/organizations/current/payroll/employee-compensations')
      .send({
        employeeId: selfEmployee.id,
        salaryStructureId: structure.id,
        monthlySalary: 31000,
        effectiveFrom: '2027-01-01',
      })
      .expect(403);

    const reviewerRoleId = await createCustomRoleId(
      owner.agent,
      'payroll-reviewer',
      'Payroll Reviewer',
      ['payroll.view', 'payroll.review', 'payroll.approve'],
    );
    const reviewerUser = await registerUser(app, 'perm-reviewer');
    await addMembershipWithRoleId(owner.orgId, reviewerUser.userId, reviewerRoleId);
    await switchOrganization(reviewerUser.agent, owner.orgId);

    await viewerUser.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/review`)
      .send({})
      .expect(403);

    const reviewed = await reviewRun(reviewerUser.agent, run.id, { note: 'Reviewed' });
    expect(reviewed.status).toBe('REVIEWED');
    expect(reviewed.reviewedBy?.id).toBe(reviewerUser.userId);

    const selfReviewApproval = await reviewerUser.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/approve`)
      .send({})
      .expect(409);
    expectFailure(selfReviewApproval.body, API_ERROR_CODES.PAYROLL_SELF_APPROVAL);
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_APPROVED')).toBe(0);

    const linkedEmployeeApproval = await approverUser.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/approve`)
      .send({})
      .expect(409);
    expectFailure(linkedEmployeeApproval.body, API_ERROR_CODES.PAYROLL_SELF_APPROVAL);
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_APPROVED')).toBe(0);

    const stillReviewed = await getRunDetail(owner.agent, run.id);
    expect(stillReviewed.status).toBe('REVIEWED');

    const ownerApproval = await approveRun(owner.agent, run.id);
    expect(ownerApproval.status).toBe('APPROVED');
    expect(ownerApproval.payslipCount).toBe(2);
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_APPROVED')).toBe(1);
  }, 60_000);

  it('isolates payroll data across organizations and hides cross-tenant records', async () => {
    const app = buildApp();
    const setupA = await setupCorePayroll(app, 'tenant-a');
    const runA = await createRun(setupA.owner.agent, setupA.period.id);
    await processRun(setupA.owner.agent, runA.id);
    await reviewRun(setupA.owner.agent, runA.id);
    const approvedA = await approveRun(setupA.owner.agent, runA.id);
    const payslipAId = approvedA.employees[0]?.payslipId ?? '';
    expect(payslipAId).toBeTruthy();

    const setupB = await setupCorePayroll(app, 'tenant-b');
    const agentB = setupB.owner.agent;

    await agentB
      .get(`/api/organizations/current/payroll/salary-structures/${setupA.structure.id}`)
      .expect(404);
    await agentB
      .patch(`/api/organizations/current/payroll/salary-structures/${setupA.structure.id}/status`)
      .send({ isActive: false })
      .expect(404);
    await agentB
      .get(`/api/organizations/current/payroll/employee-compensations/${setupA.compensation.id}`)
      .expect(404);
    const foreignCompensation = await agentB
      .post('/api/organizations/current/payroll/employee-compensations')
      .send({
        employeeId: setupA.employee.id,
        salaryStructureId: setupB.structure.id,
        monthlySalary: 30000,
        effectiveFrom: '2025-01-01',
      })
      .expect(404);
    expectFailure(foreignCompensation.body, API_ERROR_CODES.NOT_FOUND);
    const foreignStructureReference = await agentB
      .post('/api/organizations/current/payroll/employee-compensations')
      .send({
        employeeId: setupB.employee.id,
        salaryStructureId: setupA.structure.id,
        monthlySalary: 30000,
        effectiveFrom: '2025-01-01',
      })
      .expect(404);
    expectFailure(foreignStructureReference.body, API_ERROR_CODES.NOT_FOUND);

    await agentB.get(`/api/organizations/current/payroll/periods/${setupA.period.id}`).expect(404);
    const foreignRunCreate = await agentB
      .post('/api/organizations/current/payroll/runs')
      .send({ periodId: setupA.period.id })
      .expect(404);
    expectFailure(foreignRunCreate.body, API_ERROR_CODES.NOT_FOUND);
    await agentB.get(`/api/organizations/current/payroll/runs/${runA.id}`).expect(404);
    await agentB.get(`/api/organizations/current/payroll/runs/${runA.id}/preview`).expect(404);
    await agentB.post(`/api/organizations/current/payroll/runs/${runA.id}/process`).expect(404);
    await agentB
      .post(`/api/organizations/current/payroll/runs/${runA.id}/review`)
      .send({})
      .expect(404);
    await agentB
      .post(`/api/organizations/current/payroll/runs/${runA.id}/approve`)
      .send({})
      .expect(404);
    await agentB
      .post(`/api/organizations/current/payroll/runs/${runA.id}/cancel`)
      .send({ reason: 'Cross-tenant attempt' })
      .expect(404);
    await agentB
      .patch(`/api/organizations/current/payroll/runs/${runA.id}/payments`)
      .send({
        payments: [{ employeeId: setupA.employee.id, paymentStatus: 'PENDING' }],
      })
      .expect(404);
    await agentB
      .post(
        `/api/organizations/current/payroll/runs/${runA.id}/employees/${setupA.employee.id}/adjustments`,
      )
      .send({ type: 'EARNING', amount: 100, reason: 'Cross-tenant attempt' })
      .expect(404);
    await agentB.get(`/api/organizations/current/payroll/payslips/${payslipAId}`).expect(404);
    await agentB.get(`/api/organizations/current/payroll/payslips/${payslipAId}/pdf`).expect(404);
    await agentB.get(`/api/organizations/current/payroll/payslips/${payslipAId}/print`).expect(404);

    const reportBResponse = await agentB
      .get('/api/organizations/current/payroll/reports/summary')
      .expect(200);
    const reportB = apiSuccessEnvelopeSchema(payrollSummaryReportDataSchema).parse(
      reportBResponse.body as unknown,
    ).data;
    expect(reportB.rows).toEqual([]);
    expect(reportB.totals.runs).toBe(0);

    const ownRunB = await createRun(agentB, setupB.period.id);
    const foreignExclusion = await agentB
      .post(`/api/organizations/current/payroll/runs/${ownRunB.id}/exclusions`)
      .send({ employeeId: setupA.employee.id, reason: 'Cross-tenant employee' })
      .expect(404);
    expectFailure(foreignExclusion.body, API_ERROR_CODES.NOT_FOUND);

    const selfRoleB = await createCustomRoleId(agentB, 'tenant-employee', 'Tenant Employee', [
      'payroll.self_view',
    ]);
    const employeeUserB = await registerUser(app, 'tenant-b-self');
    await addMembershipWithRoleId(setupB.owner.orgId, employeeUserB.userId, selfRoleB);
    const departmentB = await createDepartment(agentB, { name: 'Tenant B Ops', code: 'OPS' });
    const jobTitleB = await createJobTitle(agentB, departmentB.id, {
      title: 'Tenant B Analyst',
      code: 'AN',
    });
    await createEmployee(agentB, departmentB.id, jobTitleB.id, 'tenant-b-linked', {
      firstName: 'Tenant',
      lastName: 'Bee',
      userId: employeeUserB.userId,
    });
    await switchOrganization(employeeUserB.agent, setupB.owner.orgId);
    const foreignSelfPayslip = await employeeUserB.agent
      .get(`/api/organizations/current/payroll/me/payslips/${payslipAId}`)
      .expect(404);
    expectFailure(foreignSelfPayslip.body, API_ERROR_CODES.PAYSLIP_NOT_FOUND);
    const foreignSelfPdf = await employeeUserB.agent
      .get(`/api/organizations/current/payroll/me/payslips/${payslipAId}/pdf`)
      .expect(404);
    expectFailure(foreignSelfPdf.body, API_ERROR_CODES.PAYSLIP_NOT_FOUND);

    const client = getDatabase().client;
    expect(
      await client.payrollRun.count({
        where: {
          organizationId: setupB.owner.orgId,
          status: { in: ['PROCESSING', 'REVIEWED', 'APPROVED', 'PAID'] },
        },
      }),
    ).toBe(0);
    expect(await auditCount(setupB.owner.orgId, 'PAYROLL_RUN_APPROVED')).toBe(0);
    expect(await auditCount(setupA.owner.orgId, 'PAYROLL_RUN_APPROVED')).toBe(1);
  });

  it('preserves historical payroll snapshots after salary, policy, attendance, and leave changes', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'history-owner');
    await setTimezone(owner.agent, ASIA_KOLKATA);
    const selfUser = await registerUser(app, 'history-self');
    await addMembership(owner.orgId, selfUser.userId, 'employee');
    await switchOrganization(selfUser.agent, owner.orgId);

    const department = await createDepartment(owner.agent, { name: 'History Engineering' });
    const jobTitle = await createJobTitle(owner.agent, department.id, {
      title: 'History Engineer',
    });
    const structure = await createStructure(owner.agent, { name: 'History structure' });
    const employee = await createEmployee(owner.agent, department.id, jobTitle.id, 'history-emp', {
      firstName: 'Grace',
      lastName: 'Hopper',
      userId: selfUser.userId,
    });
    const schedule = await createSchedule(owner.agent, { name: 'History hours' });
    await assignSchedule(owner.agent, schedule.id, employee.id, '2025-01-01');
    await assignCompensation(owner.agent, employee.id, structure.id, 30000, '2025-01-01');
    const period = await createPeriod(owner.agent, { name: 'History June 2026' });
    const run = await createRun(owner.agent, period.id);

    const attendanceResponse = await owner.agent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: employee.id,
        attendanceDate: '2026-06-01',
        source: 'ADMIN',
        status: 'PRESENT',
        checkInAt: '2026-06-01T03:30:00.000Z',
        checkOutAt: '2026-06-01T12:30:00.000Z',
      })
      .expect(201);
    const attendanceRecord = apiSuccessEnvelopeSchema(attendanceRecordDetailDataSchema).parse(
      attendanceResponse.body as unknown,
    ).data.record;

    await processRun(owner.agent, run.id);
    await reviewRun(owner.agent, run.id);
    const approved = await approveRun(owner.agent, run.id);
    const payslipId = approved.employees[0]?.payslipId ?? '';
    expect(payslipId).toBeTruthy();

    const originalPayslipResponse = await owner.agent
      .get(`/api/organizations/current/payroll/payslips/${payslipId}`)
      .expect(200);
    const originalPayslip = apiSuccessEnvelopeSchema(payslipDetailDataSchema).parse(
      originalPayslipResponse.body as unknown,
    ).data.payslip;
    expect(originalPayslip).toMatchObject({
      grossEarnings: 43000,
      totalDeductions: 3800,
      netPay: 39200,
      adjustedNetPay: 39200,
      paymentStatus: 'PENDING',
    });
    expect(originalPayslip.calculation.attendance).toMatchObject({
      presentDays: 1,
      absentDays: 0,
      unpaidLeaveDays: 0,
    });
    expect(originalPayslip.calculation.policy).toMatchObject({
      roundingMode: 'HALF_UP',
      lateDeductionEnabled: false,
      unpaidLeaveDeductionEnabled: true,
      currencyPrecision: 2,
    });
    expect(originalPayslip.calculation.segments[0]?.monthlySalary).toBe(30000);

    const policyChange = await owner.agent
      .patch('/api/organizations/current/payroll/policy')
      .send({
        lateDeductionEnabled: true,
        lateOccurrencesPerDay: 1,
        unpaidLeaveDeductionEnabled: false,
        roundingMode: 'FLOOR',
      })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(payrollPolicyDataSchema).parse(policyChange.body as unknown).data
        .policy,
    ).toMatchObject({
      lateDeductionEnabled: true,
      unpaidLeaveDeductionEnabled: false,
      roundingMode: 'FLOOR',
    });

    const revision = await assignCompensation(
      owner.agent,
      employee.id,
      structure.id,
      50000,
      '2026-07-01',
      { changeReason: 'Raise after payroll approval' },
    );
    expect(revision.revisionNumber).toBe(2);

    await owner.agent
      .patch(`/api/organizations/current/payroll/salary-structures/${structure.id}`)
      .send({ description: 'Changed after approval' })
      .expect(200);

    await owner.agent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: employee.id,
        attendanceDate: '2026-06-02',
        source: 'ADMIN',
        status: 'ABSENT',
        notes: 'Added after approval',
      })
      .expect(201);
    await getDatabase().client.attendanceRecord.update({
      where: { id: attendanceRecord.id },
      data: { status: 'ABSENT' },
    });

    const leaveType = await createLeaveType(owner.agent);
    const leavePolicy = await createLeavePolicy(owner.agent, leaveType.id);
    await assignLeavePolicy(owner.agent, leavePolicy.id, employee.id);
    const leaveResponse = await selfUser.agent
      .post('/api/organizations/current/leave/me/requests')
      .send({
        leaveTypeId: leaveType.id,
        startDate: '2026-06-16',
        endDate: '2026-06-16',
        isHalfDay: false,
        halfDayPeriod: null,
        submitNow: true,
        reason: 'Personal day after approval',
      })
      .expect(201);
    const leaveRequest = apiSuccessEnvelopeSchema(leaveRequestDetailDataSchema).parse(
      leaveResponse.body as unknown,
    ).data.request;
    expect(leaveRequest.status).toBe('APPROVED');

    const adjustmentResponse = await owner.agent
      .post(
        `/api/organizations/current/payroll/runs/${run.id}/employees/${employee.id}/adjustments`,
      )
      .send({ type: 'EARNING', amount: 250, reason: 'Post-approval correction' })
      .expect(201);
    const adjustedRun = apiSuccessEnvelopeSchema(payrollRunDetailDataSchema).parse(
      adjustmentResponse.body as unknown,
    ).data.run;
    expect(adjustedRun.status).toBe('APPROVED');
    expect(adjustedRun.employees[0]).toMatchObject({
      netPay: 39200,
      adjustmentsNet: 250,
      adjustedNetPay: 39450,
    });

    const unchangedPayslipResponse = await owner.agent
      .get(`/api/organizations/current/payroll/payslips/${payslipId}`)
      .expect(200);
    const unchangedPayslip = apiSuccessEnvelopeSchema(payslipDetailDataSchema).parse(
      unchangedPayslipResponse.body as unknown,
    ).data.payslip;
    expect(unchangedPayslip.grossEarnings).toBe(43000);
    expect(unchangedPayslip.totalDeductions).toBe(3800);
    expect(unchangedPayslip.netPay).toBe(39200);
    expect(unchangedPayslip.adjustedNetPay).toBe(39450);
    expect(unchangedPayslip.adjustmentsNet).toBe(250);
    expect(unchangedPayslip.adjustments).toHaveLength(1);
    expect(unchangedPayslip.calculation.grossEarnings).toBe(43000);
    expect(unchangedPayslip.calculation.netPay).toBe(39200);
    expect(unchangedPayslip.calculation.policy).toEqual(originalPayslip.calculation.policy);
    expect(unchangedPayslip.calculation.attendance).toEqual(originalPayslip.calculation.attendance);
    expect(unchangedPayslip.calculation.segments).toEqual(originalPayslip.calculation.segments);
    expect(unchangedPayslip.calculation.employee.department.name).toBe('History Engineering');
    expect(unchangedPayslip.period.name).toBe('History June 2026');

    const selfPayslipResponse = await selfUser.agent
      .get(`/api/organizations/current/payroll/me/payslips/${payslipId}`)
      .expect(200);
    const selfPayslip = apiSuccessEnvelopeSchema(payslipDetailDataSchema).parse(
      selfPayslipResponse.body as unknown,
    ).data.payslip;
    expect(selfPayslip.netPay).toBe(39200);
    expect(selfPayslip.adjustedNetPay).toBe(39450);

    const reportResponse = await owner.agent
      .get('/api/organizations/current/payroll/reports/summary')
      .expect(200);
    const report = apiSuccessEnvelopeSchema(payrollSummaryReportDataSchema).parse(
      reportResponse.body as unknown,
    ).data;
    expect(report.totals).toEqual({
      runs: 1,
      employees: 1,
      grossEarnings: 43000,
      totalDeductions: 3800,
      netPay: 39200,
      paidAmount: 0,
      pendingAmount: 39450,
    });

    const printResponse = await owner.agent
      .get(`/api/organizations/current/payroll/payslips/${payslipId}/print`)
      .expect(200);
    expect(printResponse.text).toContain(originalPayslip.payslipNumber);
    const pdfResponse = await owner.agent
      .get(`/api/organizations/current/payroll/payslips/${payslipId}/pdf`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(String(pdfResponse.headers['content-type'])).toContain('application/pdf');

    const recalculation = await owner.agent
      .post(`/api/organizations/current/payroll/runs/${run.id}/recalculate`)
      .expect(409);
    expectFailure(recalculation.body, API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE);
    expect(await auditCount(owner.orgId, 'PAYROLL_ADJUSTMENT_CREATED')).toBe(1);
    expect(await auditCount(owner.orgId, 'PAYROLL_POLICY_UPDATED')).toBe(1);
  }, 60_000);

  it('serializes concurrent period creation, approval, processing, and payment updates', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'race-owner');
    await setTimezone(owner.agent, ASIA_KOLKATA);
    const department = await createDepartment(owner.agent, { name: 'Concurrency Engineering' });
    const jobTitle = await createJobTitle(owner.agent, department.id, {
      title: 'Concurrency Engineer',
    });
    const structure = await createStructure(owner.agent, { name: 'Concurrency structure' });
    const employeeOne = await createEmployee(owner.agent, department.id, jobTitle.id, 'race-one', {
      firstName: 'First',
      lastName: 'Worker',
    });
    const employeeTwo = await createEmployee(owner.agent, department.id, jobTitle.id, 'race-two', {
      firstName: 'Second',
      lastName: 'Worker',
    });
    await assignCompensation(owner.agent, employeeOne.id, structure.id, 30000, '2025-01-01');
    await assignCompensation(owner.agent, employeeTwo.id, structure.id, 20000, '2025-01-01');

    const periodPayload = {
      name: 'Concurrency June 2026',
      startDate: '2026-06-01',
      endDate: '2026-06-30',
      payDate: '2026-07-01',
    };
    const periodResponses = await Promise.all([
      owner.agent.post('/api/organizations/current/payroll/periods').send(periodPayload),
      owner.agent.post('/api/organizations/current/payroll/periods').send(periodPayload),
    ]);
    expect(periodResponses.map((response) => response.status).sort()).toEqual([201, 409]);
    const failedPeriod = periodResponses.find((response) => response.status === 409);
    expectFailure(failedPeriod?.body, API_ERROR_CODES.PAYROLL_PERIOD_DUPLICATE);
    const successfulPeriod = periodResponses.find((response) => response.status === 201);
    const period = apiSuccessEnvelopeSchema(payrollPeriodDetailDataSchema).parse(
      successfulPeriod?.body as unknown,
    ).data.period;

    const runResponses = await Promise.all([
      owner.agent.post('/api/organizations/current/payroll/runs').send({ periodId: period.id }),
      owner.agent.post('/api/organizations/current/payroll/runs').send({ periodId: period.id }),
    ]);
    expect(runResponses.map((response) => response.status).sort()).toEqual([201, 409]);
    const failedRun = runResponses.find((response) => response.status === 409);
    expectFailure(failedRun?.body, API_ERROR_CODES.PAYROLL_RUN_DUPLICATE);
    const successfulRun = runResponses.find((response) => response.status === 201);
    const run = apiSuccessEnvelopeSchema(payrollRunCreateDataSchema).parse(
      successfulRun?.body as unknown,
    ).data.run;

    const processed = await processRun(owner.agent, run.id);
    expect(processed.status).toBe('PROCESSING');
    expect(processed.employees).toHaveLength(2);
    await reviewRun(owner.agent, run.id);

    const approvalResponses = await Promise.all([
      owner.agent.post(`/api/organizations/current/payroll/runs/${run.id}/approve`).send({}),
      owner.agent.post(`/api/organizations/current/payroll/runs/${run.id}/approve`).send({}),
    ]);
    expect(approvalResponses.map((response) => response.status).sort()).toEqual([200, 409]);
    const failedApproval = approvalResponses.find((response) => response.status === 409);
    expectFailure(failedApproval?.body, API_ERROR_CODES.PAYROLL_RUN_INVALID_STATE);

    const payslipsResponse = await owner.agent
      .get('/api/organizations/current/payroll/payslips')
      .query({ page: 1, pageSize: 100 })
      .expect(200);
    const payslips = apiSuccessEnvelopeSchema(payslipListDataSchema).parse(
      payslipsResponse.body as unknown,
    ).data;
    expect(payslips.pagination.total).toBe(2);
    expect(await auditCount(owner.orgId, 'PAYROLL_RUN_APPROVED')).toBe(1);

    const paymentResponses = await Promise.all([
      owner.agent.patch(`/api/organizations/current/payroll/runs/${run.id}/payments`).send({
        payments: [
          {
            employeeId: employeeOne.id,
            paymentStatus: 'PAID',
            paymentDate: '2026-07-02',
            paymentReference: 'RACE-ONE',
          },
        ],
      }),
      owner.agent.patch(`/api/organizations/current/payroll/runs/${run.id}/payments`).send({
        payments: [
          {
            employeeId: employeeTwo.id,
            paymentStatus: 'PAID',
            paymentDate: '2026-07-02',
            paymentReference: 'RACE-TWO',
          },
        ],
      }),
    ]);
    expect(paymentResponses.map((response) => response.status)).toEqual([200, 200]);

    const finalRun = await getRunDetail(owner.agent, run.id);
    expect(finalRun.status).toBe('PAID');
    expect(finalRun.employees).toHaveLength(2);
    expect(finalRun.employees.every((entry) => entry.paymentStatus === 'PAID')).toBe(true);
    expect(
      finalRun.employees.find((entry) => entry.employee.id === employeeOne.id)?.paymentReference,
    ).toBe('RACE-ONE');
    expect(
      finalRun.employees.find((entry) => entry.employee.id === employeeTwo.id)?.paymentReference,
    ).toBe('RACE-TWO');
    expect(await auditCount(owner.orgId, 'PAYROLL_PAYMENT_UPDATED')).toBe(2);
  }, 60_000);
});
