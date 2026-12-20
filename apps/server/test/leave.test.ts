import {
  API_ERROR_CODES,
  apiFailureEnvelopeSchema,
  apiSuccessEnvelopeSchema,
  attendanceRecordDetailDataSchema,
  attendanceRecordListDataSchema,
  authSessionDataSchema,
  departmentDetailDataSchema,
  employeeDetailDataSchema,
  jobTitleDetailDataSchema,
  leaveBalanceAdjustmentDataSchema,
  leaveBalanceListDataSchema,
  leaveBalanceTransactionListDataSchema,
  leaveDepartmentReportDataSchema,
  leaveEmployeeReportDataSchema,
  leaveEmployeeListDataSchema,
  leavePendingReportDataSchema,
  leavePolicyAssignmentDetailDataSchema,
  leavePolicyAssignmentListDataSchema,
  leavePolicyDetailDataSchema,
  leaveRequestDetailDataSchema,
  leaveRequestListDataSchema,
  leaveRequestPreviewDataSchema,
  leaveTypeDetailDataSchema,
  leaveUtilizationReportDataSchema,
  organizationDetailDataSchema,
  scheduleAssignmentDetailDataSchema,
  workScheduleDetailDataSchema,
  type Employee,
  type LeavePolicy,
  type LeavePolicyAssignment,
  type LeaveRequest,
  type LeaveType,
  type RegisterInput,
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
const CLOCK = '2026-05-04T03:30:00.000Z';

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

async function createHoliday(agent: TestAgent, date: string, name = 'Company holiday') {
  const response = await agent
    .post('/api/organizations/current/attendance/holidays')
    .send({ name, date })
    .expect(201);
  return response;
}

async function createLeaveType(
  agent: TestAgent,
  overrides: Record<string, unknown> = {},
): Promise<LeaveType> {
  const response = await agent
    .post('/api/organizations/current/leave/types')
    .send({
      name: 'Annual leave',
      code: 'ANNUAL',
      description: null,
      isPaid: true,
      allowHalfDay: true,
      requiresApproval: true,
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
): Promise<LeavePolicy> {
  const response = await agent
    .post('/api/organizations/current/leave/policies')
    .send({
      leaveTypeId,
      name: 'Annual leave policy',
      description: null,
      leaveYearStartMonth: 1,
      annualEntitlementDays: 20,
      grantMethod: 'MANUAL',
      carryForwardAllowed: false,
      maxCarryForwardDays: 0,
      maxConsecutiveDays: 30,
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
  effectiveTo?: string,
): Promise<LeavePolicyAssignment> {
  const response = await agent
    .post(`/api/organizations/current/leave/policies/${policyId}/assignments`)
    .send({
      employeeId,
      effectiveFrom,
      ...(effectiveTo === undefined ? {} : { effectiveTo }),
    })
    .expect(201);
  return apiSuccessEnvelopeSchema(leavePolicyAssignmentDetailDataSchema).parse(
    response.body as unknown,
  ).data.assignment;
}

function adjustBalance(agent: TestAgent, payload: Record<string, unknown>) {
  return agent.post('/api/organizations/current/leave/balances/adjustments').send(payload);
}

interface LeaveWorkforce {
  owner: RegisteredUser;
  selfUser: RegisteredUser;
  departmentId: string;
  jobTitleId: string;
  employee: Employee;
  schedule: WorkSchedule;
  leaveType: LeaveType;
  policy: LeavePolicy;
  assignment: LeavePolicyAssignment;
}

async function setupLeaveWorkforce(
  app: TestApp,
  prefix: string,
  options: { openingDays?: number; policyOverrides?: Record<string, unknown> } = {},
): Promise<LeaveWorkforce> {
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

  const selfUser = await registerUser(app, `${prefix}-self`);
  await addMembership(owner.orgId, selfUser.userId, 'employee');
  await switchOrganization(selfUser.agent, owner.orgId);

  const employee = await createEmployee(owner.agent, department.id, jobTitle.id, `${prefix}-emp`, {
    firstName: 'Grace',
    lastName: 'Hopper',
    userId: selfUser.userId,
  });

  const schedule = await createSchedule(owner.agent, { name: `${prefix} Standard hours` });
  await assignSchedule(owner.agent, schedule.id, employee.id, '2025-01-01');
  await createHoliday(owner.agent, '2026-05-06');

  const leaveType = await createLeaveType(owner.agent, { name: `${prefix} Annual leave` });
  const policy = await createLeavePolicy(owner.agent, leaveType.id, {
    name: `${prefix} Annual policy`,
    ...options.policyOverrides,
  });
  const assignment = await assignLeavePolicy(owner.agent, policy.id, employee.id);
  const opening = await adjustBalance(owner.agent, {
    employeeId: employee.id,
    leaveTypeId: leaveType.id,
    effectiveDate: '2026-01-01',
    transactionType: 'OPENING',
    quantity: options.openingDays ?? 10,
    reason: 'Opening balance',
  });
  expect(opening.status).toBe(201);

  return {
    owner,
    selfUser,
    departmentId: department.id,
    jobTitleId: jobTitle.id,
    employee,
    schedule,
    leaveType,
    policy,
    assignment,
  };
}

function createSelfRequest(selfUser: RegisteredUser, payload: Record<string, unknown>) {
  return selfUser.agent.post('/api/organizations/current/leave/me/requests').send({
    isHalfDay: false,
    halfDayPeriod: null,
    submitNow: true,
    reason: 'Personal time off',
    ...payload,
  });
}

function parseRequestDetail(body: unknown): LeaveRequest {
  return apiSuccessEnvelopeSchema(leaveRequestDetailDataSchema).parse(body).data.request;
}

async function auditCount(orgId: string, action: string): Promise<number> {
  return getDatabase().client.auditLog.count({ where: { organizationId: orgId, action } });
}

describeWithDatabase('leave management API', () => {
  beforeAll(() => {
    database = createDatabase({ connectionString: databaseUrl ?? '', poolMax: 4 });
  });

  afterAll(async () => {
    if (database) {
      const client = database.client;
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

  it('previews, submits, approves, syncs attendance, and reverses an approved cancellation', async () => {
    const app = buildApp();
    const workforce = await setupLeaveWorkforce(app, 'lifecycle');

    const previewResponse = await workforce.selfUser.agent
      .post('/api/organizations/current/leave/me/requests/preview')
      .send({
        leaveTypeId: workforce.leaveType.id,
        startDate: '2026-05-04',
        endDate: '2026-05-08',
        isHalfDay: false,
        halfDayPeriod: null,
      })
      .expect(200);
    const preview = apiSuccessEnvelopeSchema(leaveRequestPreviewDataSchema).parse(
      previewResponse.body as unknown,
    ).data;

    expect(preview.calculation.totalDays).toBe(4);
    expect(preview.calculation.workingDates).toEqual([
      '2026-05-04',
      '2026-05-05',
      '2026-05-07',
      '2026-05-08',
    ]);
    expect(preview.calculation.excludedDates).toEqual([{ date: '2026-05-06', reason: 'HOLIDAY' }]);
    expect(preview.balance).toEqual({
      availableBalance: 10,
      pendingBalance: 0,
      remainingBalance: 10,
    });
    expect(preview.projectedBalance).toBe(6);
    expect(preview.sufficientBalance).toBe(true);
    expect(preview.requiresApproval).toBe(true);

    const createdResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-04',
      endDate: '2026-05-08',
      reason: 'Family trip',
    }).expect(201);
    const created = parseRequestDetail(createdResponse.body);
    expect(created.status).toBe('PENDING');
    expect(created.totalDays).toBe(4);
    expect(created.submittedBy?.id).toBe(workforce.selfUser.userId);

    const pendingBalances = await workforce.selfUser.agent
      .get('/api/organizations/current/leave/me/balances')
      .expect(200);
    const pendingData = apiSuccessEnvelopeSchema(leaveBalanceListDataSchema).parse(
      pendingBalances.body as unknown,
    ).data;
    expect(pendingData.leaveYear).toBe('2026-2027');
    expect(pendingData.balances).toHaveLength(1);
    expect(pendingData.balances[0]).toMatchObject({
      openingBalance: 10,
      usedBalance: 0,
      availableBalance: 10,
      pendingBalance: 4,
      remainingBalance: 6,
    });

    const selfApprove = await workforce.selfUser.agent
      .post(`/api/organizations/current/leave/requests/${created.id}/approve`)
      .send({})
      .expect(403);
    expectFailure(selfApprove.body, API_ERROR_CODES.FORBIDDEN);

    const approvedResponse = await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${created.id}/approve`)
      .send({ reviewNote: 'Enjoy the trip' })
      .expect(200);
    const approved = parseRequestDetail(approvedResponse.body);
    expect(approved.status).toBe('APPROVED');
    expect(approved.reviewedBy?.id).toBe(workforce.owner.userId);
    expect(approved.reviewNote).toBe('Enjoy the trip');
    expect(approved.policy?.id).toBe(workforce.policy.id);

    const approvedBalances = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}`)
      .query({ leaveYear: '2026-2027' })
      .expect(200);
    const approvedData = apiSuccessEnvelopeSchema(leaveBalanceListDataSchema).parse(
      approvedBalances.body as unknown,
    ).data;
    expect(approvedData.balances[0]).toMatchObject({
      availableBalance: 6,
      usedBalance: 4,
      pendingBalance: 0,
      remainingBalance: 6,
    });

    const transactionsResponse = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}/transactions`)
      .query({ leaveYear: '2026-2027', leaveTypeId: workforce.leaveType.id })
      .expect(200);
    const transactionData = apiSuccessEnvelopeSchema(leaveBalanceTransactionListDataSchema).parse(
      transactionsResponse.body as unknown,
    ).data;
    expect(transactionData.balance?.availableBalance).toBe(6);
    expect(transactionData.transactions).toHaveLength(2);
    const usedTransaction = transactionData.transactions.find(
      (transaction) => transaction.transactionType === 'LEAVE_USED',
    );
    expect(usedTransaction).toMatchObject({
      quantity: -4,
      leaveRequestId: created.id,
      leaveYear: '2026-2027',
      actor: { id: workforce.owner.userId },
    });

    const attendanceRows = await getDatabase().client.attendanceRecord.findMany({
      where: { leaveRequestId: created.id },
      orderBy: { attendanceDate: 'asc' },
    });
    expect(attendanceRows).toHaveLength(4);
    expect(attendanceRows.map((row) => row.attendanceDate.toISOString().slice(0, 10))).toEqual([
      '2026-05-04',
      '2026-05-05',
      '2026-05-07',
      '2026-05-08',
    ]);
    expect(attendanceRows.every((row) => row.status === 'ON_LEAVE')).toBe(true);
    expect(attendanceRows.every((row) => row.source === 'ADMIN')).toBe(true);
    expect(attendanceRows.every((row) => row.checkInAt === null && row.checkOutAt === null)).toBe(
      true,
    );

    const attendanceResponse = await workforce.owner.agent
      .get('/api/organizations/current/attendance/records')
      .query({ employeeId: workforce.employee.id })
      .expect(200);
    const attendanceList = apiSuccessEnvelopeSchema(attendanceRecordListDataSchema).parse(
      attendanceResponse.body as unknown,
    ).data;
    expect(attendanceList.records).toHaveLength(4);

    expect(await auditCount(workforce.owner.orgId, 'LEAVE_REQUEST_CREATED')).toBe(1);
    expect(await auditCount(workforce.owner.orgId, 'LEAVE_REQUEST_SUBMITTED')).toBe(1);
    expect(await auditCount(workforce.owner.orgId, 'LEAVE_REQUEST_APPROVED')).toBe(1);

    const cancelRequest = await workforce.selfUser.agent
      .post(`/api/organizations/current/leave/me/requests/${created.id}/cancel`)
      .send({ reason: 'Plans changed' })
      .expect(200);
    const pendingCancellation = parseRequestDetail(cancelRequest.body);
    expect(pendingCancellation.status).toBe('APPROVED');
    expect(pendingCancellation.cancellationStatus).toBe('PENDING');
    expect(pendingCancellation.cancellationReason).toBe('Plans changed');
    expect(
      await getDatabase().client.attendanceRecord.count({ where: { leaveRequestId: created.id } }),
    ).toBe(4);

    const selfCancellationApprove = await workforce.selfUser.agent
      .post(`/api/organizations/current/leave/requests/${created.id}/cancellation/approve`)
      .send({})
      .expect(403);
    expectFailure(selfCancellationApprove.body, API_ERROR_CODES.FORBIDDEN);

    const cancellationResponse = await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${created.id}/cancellation/approve`)
      .send({ reviewNote: 'Approved cancellation' })
      .expect(200);
    const cancelled = parseRequestDetail(cancellationResponse.body);
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancellationStatus).toBe('APPROVED');
    expect(cancelled.cancellationReviewedBy?.id).toBe(workforce.owner.userId);
    expect(cancelled.cancelledAt).not.toBeNull();
    expect(cancelled.attendanceConflicts).toEqual([]);

    const reversedBalances = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}`)
      .query({ leaveYear: '2026-2027' })
      .expect(200);
    const reversedData = apiSuccessEnvelopeSchema(leaveBalanceListDataSchema).parse(
      reversedBalances.body as unknown,
    ).data;
    expect(reversedData.balances[0]).toMatchObject({
      availableBalance: 10,
      usedBalance: 0,
      pendingBalance: 0,
      remainingBalance: 10,
    });

    const reversedTransactions = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}/transactions`)
      .query({ leaveYear: '2026-2027', leaveTypeId: workforce.leaveType.id })
      .expect(200);
    const reversedTransactionData = apiSuccessEnvelopeSchema(
      leaveBalanceTransactionListDataSchema,
    ).parse(reversedTransactions.body as unknown).data;
    expect(reversedTransactionData.transactions).toHaveLength(3);
    const reversal = reversedTransactionData.transactions.find(
      (transaction) => transaction.transactionType === 'LEAVE_REVERSAL',
    );
    expect(reversal).toMatchObject({
      quantity: 4,
      leaveRequestId: created.id,
      reversalOfTransactionId: usedTransaction?.id,
    });

    expect(
      await getDatabase().client.attendanceRecord.count({ where: { leaveRequestId: created.id } }),
    ).toBe(0);
    expect(await auditCount(workforce.owner.orgId, 'LEAVE_CANCELLATION_REQUESTED')).toBe(1);
    expect(await auditCount(workforce.owner.orgId, 'LEAVE_CANCELLATION_APPROVED')).toBe(1);
  });

  it('preserves existing attendance, flags conflicts, and keeps corrected auto rows on cancellation', async () => {
    const app = buildApp();
    const workforce = await setupLeaveWorkforce(app, 'conflicts');
    const client = getDatabase().client;

    const existingResponse = await workforce.owner.agent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: workforce.employee.id,
        attendanceDate: '2026-05-04',
        source: 'ADMIN',
        status: 'PRESENT',
        checkInAt: '2026-05-04T03:30:00.000Z',
        checkOutAt: '2026-05-04T12:30:00.000Z',
        notes: 'Already at work',
      })
      .expect(201);
    const existingRecord = apiSuccessEnvelopeSchema(attendanceRecordDetailDataSchema).parse(
      existingResponse.body as unknown,
    ).data.record;

    const createdResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-04',
      endDate: '2026-05-05',
      reason: 'Two days off',
    }).expect(201);
    const created = parseRequestDetail(createdResponse.body);
    expect(created.attendanceConflicts).toEqual([
      {
        attendanceRecordId: existingRecord.id,
        date: '2026-05-04',
        status: 'PRESENT',
        checkInAt: '2026-05-04T03:30:00.000Z',
        checkOutAt: '2026-05-04T12:30:00.000Z',
      },
    ]);

    const approvedResponse = await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${created.id}/approve`)
      .send({ reviewNote: 'Approved despite one existing attendance day' })
      .expect(200);
    const approved = parseRequestDetail(approvedResponse.body);
    expect(approved.attendanceConflicts).toHaveLength(1);

    const rows = await client.attendanceRecord.findMany({
      where: { employeeId: workforce.employee.id },
      orderBy: { attendanceDate: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      id: existingRecord.id,
      status: 'PRESENT',
      notes: 'Already at work',
      leaveRequestId: null,
    });
    expect(rows[0]?.checkInAt?.toISOString()).toBe('2026-05-04T03:30:00.000Z');
    expect(rows[0]?.checkOutAt?.toISOString()).toBe('2026-05-04T12:30:00.000Z');
    expect(rows[1]).toMatchObject({
      status: 'ON_LEAVE',
      source: 'ADMIN',
      leaveRequestId: created.id,
      checkInAt: null,
      checkOutAt: null,
      workedMinutes: 0,
    });
    expect(rows[1]?.attendanceDate.toISOString().slice(0, 10)).toBe('2026-05-05');

    const autoRow = rows[1];
    if (!autoRow) {
      throw new Error('Expected an auto-created attendance row for the approved leave day.');
    }

    await client.attendanceCorrection.create({
      data: {
        organizationId: workforce.owner.orgId,
        attendanceRecordId: autoRow.id,
        requestedById: workforce.selfUser.userId,
        status: 'PENDING',
        reason: 'I actually worked this day',
        originalValues: {
          checkInAt: null,
          checkOutAt: null,
          status: 'ON_LEAVE',
          notes: autoRow.notes,
        },
        proposedValues: {
          checkInAt: '2026-05-05T03:30:00.000Z',
          checkOutAt: '2026-05-05T12:30:00.000Z',
          status: 'PRESENT',
          notes: 'Worked on leave day',
        },
      },
    });

    await workforce.selfUser.agent
      .post(`/api/organizations/current/leave/me/requests/${created.id}/cancel`)
      .send({ reason: 'Returned to work' })
      .expect(200);

    const cancelledResponse = await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${created.id}/cancellation/approve`)
      .send({})
      .expect(200);
    const cancelled = parseRequestDetail(cancelledResponse.body);
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancellationStatus).toBe('APPROVED');

    // The untouched auto-created day is preserved because a correction points at it;
    // the pre-existing attendance row is never deleted or overwritten.
    expect(
      await client.attendanceRecord.count({ where: { employeeId: workforce.employee.id } }),
    ).toBe(2);
    expect(
      await client.attendanceCorrection.count({ where: { attendanceRecordId: autoRow.id } }),
    ).toBe(1);

    const balancesResponse = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}`)
      .query({ leaveYear: '2026-2027' })
      .expect(200);
    const balances = apiSuccessEnvelopeSchema(leaveBalanceListDataSchema).parse(
      balancesResponse.body as unknown,
    ).data;
    expect(balances.balances[0]).toMatchObject({
      availableBalance: 10,
      usedBalance: 0,
      pendingBalance: 0,
      remainingBalance: 10,
    });
    expect(await auditCount(workforce.owner.orgId, 'LEAVE_CANCELLATION_APPROVED')).toBe(1);
  });

  it('validates half-days, boundaries, duplicates, overlaps, balances, drafts, and auto-approval', async () => {
    const app = buildApp();
    const workforce = await setupLeaveWorkforce(app, 'validation');

    const halfPreview = await workforce.selfUser.agent
      .post('/api/organizations/current/leave/me/requests/preview')
      .send({
        leaveTypeId: workforce.leaveType.id,
        startDate: '2026-05-04',
        endDate: '2026-05-04',
        isHalfDay: true,
        halfDayPeriod: 'MORNING',
      })
      .expect(200);
    const halfPreviewData = apiSuccessEnvelopeSchema(leaveRequestPreviewDataSchema).parse(
      halfPreview.body as unknown,
    ).data;
    expect(halfPreviewData.calculation.totalDays).toBe(0.5);

    const halfCreatedResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-04',
      endDate: '2026-05-04',
      isHalfDay: true,
      halfDayPeriod: 'MORNING',
      reason: 'Appointment',
    }).expect(201);
    const halfCreated = parseRequestDetail(halfCreatedResponse.body);
    expect(halfCreated.totalDays).toBe(0.5);
    expect(halfCreated.isHalfDay).toBe(true);
    expect(halfCreated.halfDayPeriod).toBe('MORNING');

    const duplicate = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-04',
      endDate: '2026-05-04',
      isHalfDay: true,
      halfDayPeriod: 'MORNING',
    }).expect(409);
    expectFailure(duplicate.body, API_ERROR_CODES.LEAVE_DUPLICATE_REQUEST);

    const overlap = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-04',
      endDate: '2026-05-04',
      isHalfDay: true,
      halfDayPeriod: 'AFTERNOON',
    }).expect(409);
    expectFailure(overlap.body, API_ERROR_CODES.LEAVE_OVERLAP);

    const nonWorking = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-09',
      endDate: '2026-05-10',
    }).expect(409);
    expectFailure(nonWorking.body, API_ERROR_CODES.LEAVE_NON_WORKING_RANGE);

    const boundary = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-12-31',
      endDate: '2027-01-01',
    }).expect(409);
    expectFailure(boundary.body, API_ERROR_CODES.LEAVE_YEAR_BOUNDARY);

    const beforeJoining = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2024-12-31',
      endDate: '2024-12-31',
    }).expect(409);
    expectFailure(beforeJoining.body, API_ERROR_CODES.LEAVE_BEFORE_JOINING_DATE);

    // 10 working days are requested while only 9.5 days remain after the pending half-day.
    const overLimit = await workforce.selfUser.agent
      .post('/api/organizations/current/leave/me/requests/preview')
      .send({
        leaveTypeId: workforce.leaveType.id,
        startDate: '2026-05-11',
        endDate: '2026-05-22',
        isHalfDay: false,
        halfDayPeriod: null,
      })
      .expect(200);
    const overLimitPreview = apiSuccessEnvelopeSchema(leaveRequestPreviewDataSchema).parse(
      overLimit.body as unknown,
    ).data;
    expect(overLimitPreview.calculation.totalDays).toBe(10);
    expect(overLimitPreview.projectedBalance).toBe(-0.5);
    expect(overLimitPreview.sufficientBalance).toBe(false);

    const insufficient = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-11',
      endDate: '2026-05-22',
    }).expect(409);
    expectFailure(insufficient.body, API_ERROR_CODES.LEAVE_INSUFFICIENT_BALANCE);

    const rejectedResponse = await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${halfCreated.id}/reject`)
      .send({ reviewNote: 'Busy period' })
      .expect(200);
    expect(parseRequestDetail(rejectedResponse.body).status).toBe('REJECTED');
    expect(
      (
        await workforce.owner.agent
          .post(`/api/organizations/current/leave/requests/${halfCreated.id}/reject`)
          .send({})
          .expect(409)
      ).body,
    ).toSatisfy(
      (body: unknown) =>
        apiFailureEnvelopeSchema.parse(body).error.code ===
        API_ERROR_CODES.LEAVE_REQUEST_NOT_PENDING,
    );

    const draftResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-07',
      endDate: '2026-05-07',
      submitNow: false,
      reason: 'Draft request',
    }).expect(201);
    const draft = parseRequestDetail(draftResponse.body);
    expect(draft.status).toBe('DRAFT');
    expect(draft.submittedAt).toBeNull();

    const submittedResponse = await workforce.selfUser.agent
      .post(`/api/organizations/current/leave/me/requests/${draft.id}/submit`)
      .send({})
      .expect(200);
    const submitted = parseRequestDetail(submittedResponse.body);
    expect(submitted.status).toBe('PENDING');
    expect(submitted.submittedAt).not.toBeNull();

    const cancelPendingResponse = await workforce.selfUser.agent
      .post(`/api/organizations/current/leave/me/requests/${draft.id}/cancel`)
      .send({ reason: 'No longer needed' })
      .expect(200);
    const cancelledPending = parseRequestDetail(cancelPendingResponse.body);
    expect(cancelledPending.status).toBe('CANCELLED');
    expect(cancelledPending.cancellationStatus).toBeNull();

    const unpaidType = await createLeaveType(workforce.owner.agent, {
      name: 'Unpaid leave',
      code: 'UNPAID',
      isPaid: false,
      requiresApproval: false,
    });
    const unpaidPolicy = await createLeavePolicy(workforce.owner.agent, unpaidType.id, {
      name: 'Unpaid policy',
      annualEntitlementDays: 0,
      maxConsecutiveDays: 5,
    });
    await assignLeavePolicy(workforce.owner.agent, unpaidPolicy.id, workforce.employee.id);

    const autoResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: unpaidType.id,
      startDate: '2026-05-07',
      endDate: '2026-05-07',
      reason: 'Unpaid day',
    }).expect(201);
    const autoApproved = parseRequestDetail(autoResponse.body);
    expect(autoApproved.status).toBe('APPROVED');
    expect(autoApproved.reviewedAt).not.toBeNull();
    expect(autoApproved.reviewedBy).toBeNull();

    const unpaidBalances = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}`)
      .query({ leaveYear: '2026-2027' })
      .expect(200);
    const unpaidData = apiSuccessEnvelopeSchema(leaveBalanceListDataSchema).parse(
      unpaidBalances.body as unknown,
    ).data;
    const unpaidBalance = unpaidData.balances.find(
      (balance) => balance.leaveType.id === unpaidType.id,
    );
    expect(unpaidBalance).toMatchObject({
      usedBalance: 1,
      availableBalance: -1,
      pendingBalance: 0,
      remainingBalance: -1,
    });

    const policyUpdate = await workforce.owner.agent
      .patch(`/api/organizations/current/leave/policies/${workforce.policy.id}`)
      .send({ requiresCancellationApproval: false })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(leavePolicyDetailDataSchema).parse(policyUpdate.body as unknown).data
        .policy.requiresCancellationApproval,
    ).toBe(false);

    const directRequestResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-18',
      endDate: '2026-05-18',
    }).expect(201);
    const directRequest = parseRequestDetail(directRequestResponse.body);
    await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${directRequest.id}/approve`)
      .send({})
      .expect(200);

    const directCancelResponse = await workforce.selfUser.agent
      .post(`/api/organizations/current/leave/me/requests/${directRequest.id}/cancel`)
      .send({ reason: 'Changed plans' })
      .expect(200);
    const directCancelled = parseRequestDetail(directCancelResponse.body);
    expect(directCancelled.status).toBe('CANCELLED');
    expect(directCancelled.cancellationStatus).toBe('APPROVED');
    expect(
      await getDatabase().client.attendanceRecord.count({
        where: { leaveRequestId: directRequest.id },
      }),
    ).toBe(0);
  });

  it('manages ledger adjustments, openings, carry forward, negative policies, and pagination', async () => {
    const app = buildApp();
    const workforce = await setupLeaveWorkforce(app, 'ledger');

    const duplicateOpening = await adjustBalance(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-01-01',
      transactionType: 'OPENING',
      quantity: 2,
      reason: 'Duplicate opening',
    }).expect(409);
    expectFailure(duplicateOpening.body, API_ERROR_CODES.LEAVE_OPENING_BALANCE_EXISTS);

    const grant = await adjustBalance(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-05-01',
      transactionType: 'GRANT',
      quantity: 5,
      reason: 'Performance grant',
    }).expect(201);
    const grantData = apiSuccessEnvelopeSchema(leaveBalanceAdjustmentDataSchema).parse(
      grant.body as unknown,
    ).data;
    expect(grantData.transaction.transactionType).toBe('GRANT');
    expect(grantData.balance.grantedBalance).toBe(5);
    expect(grantData.balance.availableBalance).toBe(15);

    const adjustment = await adjustBalance(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-05-01',
      transactionType: 'ADJUSTMENT',
      quantity: -2,
      reason: 'Balance correction',
    }).expect(201);
    const adjustmentData = apiSuccessEnvelopeSchema(leaveBalanceAdjustmentDataSchema).parse(
      adjustment.body as unknown,
    ).data;
    expect(adjustmentData.balance.adjustedBalance).toBe(-2);
    expect(adjustmentData.balance.availableBalance).toBe(13);

    const blocked = await adjustBalance(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-05-01',
      transactionType: 'ADJUSTMENT',
      quantity: -20,
      reason: 'Too large',
    }).expect(409);
    expectFailure(blocked.body, API_ERROR_CODES.LEAVE_NEGATIVE_BALANCE_BLOCKED);

    const carryDisabled = await adjustBalance(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-05-01',
      transactionType: 'CARRY_FORWARD',
      quantity: 1,
      reason: 'Carry forward',
    }).expect(409);
    expectFailure(carryDisabled.body, API_ERROR_CODES.LEAVE_CARRY_FORWARD_DISABLED);

    const policyUpdate = await workforce.owner.agent
      .patch(`/api/organizations/current/leave/policies/${workforce.policy.id}`)
      .send({ carryForwardAllowed: true, maxCarryForwardDays: 3 })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(leavePolicyDetailDataSchema).parse(policyUpdate.body as unknown).data
        .policy,
    ).toMatchObject({ carryForwardAllowed: true, maxCarryForwardDays: 3 });

    const carryTooLarge = await adjustBalance(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-05-01',
      transactionType: 'CARRY_FORWARD',
      quantity: 4,
      reason: 'Carry forward',
    }).expect(409);
    expectFailure(carryTooLarge.body, API_ERROR_CODES.LEAVE_CARRY_FORWARD_LIMIT);

    const carry = await adjustBalance(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-05-01',
      transactionType: 'CARRY_FORWARD',
      quantity: 2,
      reason: 'Year-end carry forward',
    }).expect(201);
    const carryData = apiSuccessEnvelopeSchema(leaveBalanceAdjustmentDataSchema).parse(
      carry.body as unknown,
    ).data;
    expect(carryData.balance).toMatchObject({
      openingBalance: 10,
      grantedBalance: 7,
      adjustedBalance: -2,
      availableBalance: 15,
    });

    const page = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}/transactions`)
      .query({ leaveYear: '2026-2027', page: 1, pageSize: 2 })
      .expect(200);
    const pageData = apiSuccessEnvelopeSchema(leaveBalanceTransactionListDataSchema).parse(
      page.body as unknown,
    ).data;
    expect(pageData.transactions).toHaveLength(2);
    expect(pageData.pagination).toEqual({ page: 1, pageSize: 2, total: 4, totalPages: 2 });

    const negativeType = await createLeaveType(workforce.owner.agent, {
      name: 'Unlimited sick leave',
      code: 'NEG',
    });
    const negativePolicy = await createLeavePolicy(workforce.owner.agent, negativeType.id, {
      name: 'Negative balance policy',
      annualEntitlementDays: 0,
      allowNegativeBalance: true,
    });
    await assignLeavePolicy(workforce.owner.agent, negativePolicy.id, workforce.employee.id);

    const negativePreview = await workforce.selfUser.agent
      .post('/api/organizations/current/leave/me/requests/preview')
      .send({
        leaveTypeId: negativeType.id,
        startDate: '2026-05-04',
        endDate: '2026-05-05',
        isHalfDay: false,
        halfDayPeriod: null,
      })
      .expect(200);
    const negativePreviewData = apiSuccessEnvelopeSchema(leaveRequestPreviewDataSchema).parse(
      negativePreview.body as unknown,
    ).data;
    expect(negativePreviewData.sufficientBalance).toBe(true);
    expect(negativePreviewData.projectedBalance).toBe(-2);

    const negativeRequestResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: negativeType.id,
      startDate: '2026-05-04',
      endDate: '2026-05-05',
    }).expect(201);
    const negativeRequest = parseRequestDetail(negativeRequestResponse.body);
    await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${negativeRequest.id}/approve`)
      .send({})
      .expect(200);

    const negativeBalances = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}`)
      .query({ leaveYear: '2026-2027' })
      .expect(200);
    const negativeData = apiSuccessEnvelopeSchema(leaveBalanceListDataSchema).parse(
      negativeBalances.body as unknown,
    ).data;
    expect(
      negativeData.balances.find((balance) => balance.leaveType.id === negativeType.id),
    ).toMatchObject({ availableBalance: -2, usedBalance: 2, pendingBalance: 0 });
  });

  it('rolls back approval state, ledger usage, attendance, and audit together on audit failure', async () => {
    const baseClient = getDatabase().client;
    const failingClient = baseClient.$extends({
      query: {
        auditLog: {
          async create({ args, query }) {
            if ((args.data as { action?: string }).action === 'LEAVE_REQUEST_APPROVED') {
              throw new Error('Simulated audit failure');
            }

            return query(args);
          },
        },
      },
    });
    const app = buildApp(failingClient as unknown as DatabaseClient);
    const workforce = await setupLeaveWorkforce(app, 'audit-rollback');

    const createdResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-04',
      endDate: '2026-05-04',
      reason: 'Rollback check',
    }).expect(201);
    const created = parseRequestDetail(createdResponse.body);

    const failedApproval = await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${created.id}/approve`)
      .send({ reviewNote: 'This should roll back' });
    expect(failedApproval.status).toBe(500);

    const detailResponse = await workforce.owner.agent
      .get(`/api/organizations/current/leave/requests/${created.id}`)
      .expect(200);
    const detail = parseRequestDetail(detailResponse.body);
    expect(detail.status).toBe('PENDING');
    expect(detail.reviewedAt).toBeNull();
    expect(detail.reviewedBy).toBeNull();
    expect(detail.reviewNote).toBeNull();

    expect(
      await baseClient.leaveBalanceTransaction.count({
        where: { leaveRequestId: created.id, transactionType: 'LEAVE_USED' },
      }),
    ).toBe(0);
    expect(await baseClient.attendanceRecord.count({ where: { leaveRequestId: created.id } })).toBe(
      0,
    );
    expect(await auditCount(workforce.owner.orgId, 'LEAVE_REQUEST_APPROVED')).toBe(0);

    const balanceRow = await baseClient.leaveBalance.findFirstOrThrow({
      where: {
        organizationId: workforce.owner.orgId,
        employeeId: workforce.employee.id,
        leaveTypeId: workforce.leaveType.id,
        leaveYear: '2026-2027',
      },
    });
    expect(Number(balanceRow.availableBalance)).toBe(10);
    expect(Number(balanceRow.usedBalance)).toBe(0);
    expect(Number(balanceRow.pendingBalance)).toBe(1);
  });

  it('enforces self-review, permissions, and tenant isolation', async () => {
    const app = buildApp();
    const workforce = await setupLeaveWorkforce(app, 'security');

    const manager = await registerUser(app, 'security-manager');
    await addMembership(workforce.owner.orgId, manager.userId, 'hr_manager');
    await switchOrganization(manager.agent, workforce.owner.orgId);

    const managerEmployee = await createEmployee(
      workforce.owner.agent,
      workforce.departmentId,
      workforce.jobTitleId,
      'security-manager-emp',
      { firstName: 'Mia', lastName: 'Manager', userId: manager.userId },
    );
    await assignLeavePolicy(workforce.owner.agent, workforce.policy.id, managerEmployee.id);
    await assignSchedule(
      workforce.owner.agent,
      workforce.schedule.id,
      managerEmployee.id,
      '2025-01-01',
    );
    await adjustBalance(workforce.owner.agent, {
      employeeId: managerEmployee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-01-01',
      transactionType: 'OPENING',
      quantity: 5,
      reason: 'Manager opening balance',
    }).expect(201);

    const managerRequestResponse = await createSelfRequest(manager, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-04',
      endDate: '2026-05-04',
    }).expect(201);
    const managerRequest = parseRequestDetail(managerRequestResponse.body);

    const selfApproval = await manager.agent
      .post(`/api/organizations/current/leave/requests/${managerRequest.id}/approve`)
      .send({})
      .expect(409);
    expectFailure(selfApproval.body, API_ERROR_CODES.LEAVE_SELF_APPROVAL);

    const stillPending = await manager.agent
      .get(`/api/organizations/current/leave/requests/${managerRequest.id}`)
      .expect(200);
    expect(parseRequestDetail(stillPending.body).status).toBe('PENDING');
    expect(await auditCount(workforce.owner.orgId, 'LEAVE_REQUEST_APPROVED')).toBe(0);

    await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${managerRequest.id}/approve`)
      .send({})
      .expect(200);

    const otherEmployeeRequest = await workforce.selfUser.agent
      .get(`/api/organizations/current/leave/me/requests/${managerRequest.id}`)
      .expect(403);
    expectFailure(otherEmployeeRequest.body, API_ERROR_CODES.LEAVE_SELF_ACCESS_DENIED);

    const forbiddenList = await workforce.selfUser.agent
      .get('/api/organizations/current/leave/requests')
      .expect(403);
    expectFailure(forbiddenList.body, API_ERROR_CODES.FORBIDDEN);

    const forbiddenType = await workforce.selfUser.agent
      .post('/api/organizations/current/leave/types')
      .send({ name: 'Forbidden', code: 'NOPE' })
      .expect(403);
    expectFailure(forbiddenType.body, API_ERROR_CODES.FORBIDDEN);

    const forbiddenAdjust = await workforce.selfUser.agent
      .post('/api/organizations/current/leave/balances/adjustments')
      .send({
        employeeId: workforce.employee.id,
        leaveTypeId: workforce.leaveType.id,
        effectiveDate: '2026-05-01',
        transactionType: 'GRANT',
        quantity: 1,
        reason: 'No permission',
      })
      .expect(403);
    expectFailure(forbiddenAdjust.body, API_ERROR_CODES.FORBIDDEN);

    const forbiddenReports = await workforce.selfUser.agent
      .get('/api/organizations/current/leave/reports/pending')
      .expect(403);
    expectFailure(forbiddenReports.body, API_ERROR_CODES.FORBIDDEN);

    const selfBalances = await workforce.selfUser.agent
      .get('/api/organizations/current/leave/me/balances')
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(leaveBalanceListDataSchema).parse(selfBalances.body as unknown).data
        .employee.id,
    ).toBe(workforce.employee.id);

    const otherOwner = await registerUser(app, 'security-other');

    const otherType = await otherOwner.agent
      .get(`/api/organizations/current/leave/types/${workforce.leaveType.id}`)
      .expect(404);
    expectFailure(otherType.body, API_ERROR_CODES.NOT_FOUND);

    const otherRequest = await otherOwner.agent
      .get(`/api/organizations/current/leave/requests/${managerRequest.id}`)
      .expect(404);
    expectFailure(otherRequest.body, API_ERROR_CODES.NOT_FOUND);

    const otherBalance = await otherOwner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}`)
      .expect(404);
    expectFailure(otherBalance.body, API_ERROR_CODES.NOT_FOUND);

    const otherAdjust = await adjustBalance(otherOwner.agent, {
      employeeId: workforce.employee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-05-01',
      transactionType: 'GRANT',
      quantity: 1,
      reason: 'Cross tenant attempt',
    }).expect(404);
    expectFailure(otherAdjust.body, API_ERROR_CODES.NOT_FOUND);

    const otherPreview = await otherOwner.agent
      .post('/api/organizations/current/leave/requests/preview')
      .send({
        employeeId: workforce.employee.id,
        leaveTypeId: workforce.leaveType.id,
        startDate: '2026-05-04',
        endDate: '2026-05-04',
        isHalfDay: false,
        halfDayPeriod: null,
      })
      .expect(404);
    expectFailure(otherPreview.body, API_ERROR_CODES.NOT_FOUND);

    const otherList = await otherOwner.agent
      .get('/api/organizations/current/leave/requests')
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(leaveRequestListDataSchema).parse(otherList.body as unknown).data
        .requests,
    ).toHaveLength(0);
  });

  it('serializes concurrent approvals so only one pending request consumes the balance', async () => {
    const app = buildApp();
    const workforce = await setupLeaveWorkforce(app, 'concurrency', { openingDays: 4 });

    const firstResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-04',
      endDate: '2026-05-05',
      reason: 'First leave',
    }).expect(201);
    const secondResponse = await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-07',
      endDate: '2026-05-08',
      reason: 'Second leave',
    }).expect(201);
    const firstRequest = parseRequestDetail(firstResponse.body);
    const secondRequest = parseRequestDetail(secondResponse.body);

    await adjustBalance(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      leaveTypeId: workforce.leaveType.id,
      effectiveDate: '2026-05-01',
      transactionType: 'ADJUSTMENT',
      quantity: -2,
      reason: 'Tighten available balance',
    }).expect(201);

    const [left, right] = await Promise.all([
      workforce.owner.agent
        .post(`/api/organizations/current/leave/requests/${firstRequest.id}/approve`)
        .send({}),
      workforce.owner.agent
        .post(`/api/organizations/current/leave/requests/${secondRequest.id}/approve`)
        .send({}),
    ]);

    expect([left.status, right.status].sort()).toEqual([200, 409]);
    const failed = left.status === 409 ? left : right;
    expectFailure(failed.body, API_ERROR_CODES.LEAVE_INSUFFICIENT_BALANCE);

    const requests = await getDatabase().client.leaveRequest.findMany({
      where: { organizationId: workforce.owner.orgId },
      orderBy: { startDate: 'asc' },
    });
    expect(requests.map((request) => request.status).sort()).toEqual(['APPROVED', 'PENDING']);

    const usageRows = await getDatabase().client.leaveBalanceTransaction.findMany({
      where: {
        organizationId: workforce.owner.orgId,
        transactionType: 'LEAVE_USED',
      },
    });
    expect(usageRows).toHaveLength(1);
    expect(Number(usageRows[0]?.quantity)).toBe(-2);
    expect(await auditCount(workforce.owner.orgId, 'LEAVE_REQUEST_APPROVED')).toBe(1);

    const balancesResponse = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}`)
      .query({ leaveYear: '2026-2027' })
      .expect(200);
    const balances = apiSuccessEnvelopeSchema(leaveBalanceListDataSchema).parse(
      balancesResponse.body as unknown,
    ).data;
    expect(balances.balances[0]).toMatchObject({
      availableBalance: 0,
      usedBalance: 2,
      pendingBalance: 2,
      remainingBalance: -2,
    });

    const approvedRequest = requests.find((request) => request.status === 'APPROVED');
    const pendingRequest = requests.find((request) => request.status === 'PENDING');

    const duplicateApprove = await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${approvedRequest?.id}/approve`)
      .send({})
      .expect(409);
    expectFailure(duplicateApprove.body, API_ERROR_CODES.LEAVE_REQUEST_NOT_PENDING);

    const secondAttempt = await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${pendingRequest?.id}/approve`)
      .send({})
      .expect(409);
    expectFailure(secondAttempt.body, API_ERROR_CODES.LEAVE_INSUFFICIENT_BALANCE);

    const rejected = await workforce.owner.agent
      .post(`/api/organizations/current/leave/requests/${pendingRequest?.id}/reject`)
      .send({ reviewNote: 'Balance exhausted' })
      .expect(200);
    expect(parseRequestDetail(rejected.body).status).toBe('REJECTED');

    const finalBalancesResponse = await workforce.owner.agent
      .get(`/api/organizations/current/leave/balances/${workforce.employee.id}`)
      .query({ leaveYear: '2026-2027' })
      .expect(200);
    const finalBalances = apiSuccessEnvelopeSchema(leaveBalanceListDataSchema).parse(
      finalBalancesResponse.body as unknown,
    ).data;
    expect(finalBalances.balances[0]).toMatchObject({
      availableBalance: 0,
      usedBalance: 2,
      pendingBalance: 0,
      remainingBalance: 0,
    });
  });

  it('manages leave types, policies, assignments, employees, and reports', async () => {
    const app = buildApp();
    const workforce = await setupLeaveWorkforce(app, 'config');

    const duplicateType = await workforce.owner.agent
      .post('/api/organizations/current/leave/types')
      .send({ name: 'Duplicate annual', code: 'ANNUAL' })
      .expect(409);
    expectFailure(duplicateType.body, API_ERROR_CODES.LEAVE_TYPE_CODE_IN_USE);

    const typeUpdate = await workforce.owner.agent
      .patch(`/api/organizations/current/leave/types/${workforce.leaveType.id}`)
      .send({ name: 'Updated annual leave', allowHalfDay: false })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(leaveTypeDetailDataSchema).parse(typeUpdate.body as unknown).data
        .leaveType,
    ).toMatchObject({ name: 'Updated annual leave', allowHalfDay: false });

    const typeBlocked = await workforce.owner.agent
      .patch(`/api/organizations/current/leave/types/${workforce.leaveType.id}/status`)
      .send({ isActive: false })
      .expect(409);
    expectFailure(typeBlocked.body, API_ERROR_CODES.LEAVE_TYPE_IN_USE);

    const secondPolicy = await createLeavePolicy(workforce.owner.agent, workforce.leaveType.id, {
      name: 'Second annual policy',
      effectiveFrom: '2025-01-01',
    });

    const duplicatePolicy = await workforce.owner.agent
      .post('/api/organizations/current/leave/policies')
      .send({
        leaveTypeId: workforce.leaveType.id,
        name: 'Second annual policy',
        leaveYearStartMonth: 1,
        annualEntitlementDays: 10,
        effectiveFrom: '2025-01-01',
      })
      .expect(409);
    expectFailure(duplicatePolicy.body, API_ERROR_CODES.LEAVE_POLICY_NAME_IN_USE);

    const policyBlocked = await workforce.owner.agent
      .patch(`/api/organizations/current/leave/policies/${workforce.policy.id}/status`)
      .send({ isActive: false })
      .expect(409);
    expectFailure(policyBlocked.body, API_ERROR_CODES.LEAVE_POLICY_IN_USE);

    const overlappingAssignment = await workforce.owner.agent
      .post(`/api/organizations/current/leave/policies/${secondPolicy.id}/assignments`)
      .send({ employeeId: workforce.employee.id, effectiveFrom: '2025-06-01' })
      .expect(409);
    expectFailure(overlappingAssignment.body, API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_OVERLAP);

    const endResponse = await workforce.owner.agent
      .patch(`/api/organizations/current/leave/assignments/${workforce.assignment.id}/end`)
      .send({ effectiveTo: '2026-12-31' })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(leavePolicyAssignmentDetailDataSchema).parse(
        endResponse.body as unknown,
      ).data.assignment.effectiveTo,
    ).toBe('2026-12-31');

    const endAgain = await workforce.owner.agent
      .patch(`/api/organizations/current/leave/assignments/${workforce.assignment.id}/end`)
      .send({ effectiveTo: '2026-12-31' })
      .expect(409);
    expectFailure(endAgain.body, API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_ALREADY_ENDED);

    const newAssignment = await assignLeavePolicy(
      workforce.owner.agent,
      secondPolicy.id,
      workforce.employee.id,
      '2027-01-01',
    );
    expect(newAssignment.policy.id).toBe(secondPolicy.id);

    const assignmentList = await workforce.owner.agent
      .get('/api/organizations/current/leave/assignments')
      .query({ employeeId: workforce.employee.id, includeEnded: true })
      .expect(200);
    const assignmentListData = apiSuccessEnvelopeSchema(leavePolicyAssignmentListDataSchema).parse(
      assignmentList.body as unknown,
    ).data;
    expect(assignmentListData.assignments.map((assignment) => assignment.id)).toEqual(
      expect.arrayContaining([workforce.assignment.id, newAssignment.id]),
    );

    const newEmployee = await createEmployee(
      workforce.owner.agent,
      workforce.departmentId,
      workforce.jobTitleId,
      'config-new-emp',
      { firstName: 'New', lastName: 'Hire', joiningDate: '2026-06-01' },
    );

    const outsideEmployment = await workforce.owner.agent
      .post(`/api/organizations/current/leave/policies/${secondPolicy.id}/assignments`)
      .send({ employeeId: newEmployee.id, effectiveFrom: '2026-01-01' })
      .expect(409);
    expectFailure(
      outsideEmployment.body,
      API_ERROR_CODES.LEAVE_POLICY_ASSIGNMENT_OUTSIDE_EMPLOYMENT,
    );

    const employeesResponse = await workforce.owner.agent
      .get('/api/organizations/current/leave/employees')
      .query({ search: 'Grace' })
      .expect(200);
    const employeeList = apiSuccessEnvelopeSchema(leaveEmployeeListDataSchema).parse(
      employeesResponse.body as unknown,
    ).data;
    expect(employeeList.employees.map((employee) => employee.id)).toContain(workforce.employee.id);

    const createApprovedRequest = async (
      leaveTypeId: string,
      startDate: string,
      endDate: string,
    ) => {
      const created = await createSelfRequest(workforce.selfUser, {
        leaveTypeId,
        startDate,
        endDate,
      }).expect(201);
      const request = parseRequestDetail(created.body);
      await workforce.owner.agent
        .post(`/api/organizations/current/leave/requests/${request.id}/approve`)
        .send({})
        .expect(200);
      return request;
    };

    await createApprovedRequest(workforce.leaveType.id, '2026-05-04', '2026-05-05');
    await createSelfRequest(workforce.selfUser, {
      leaveTypeId: workforce.leaveType.id,
      startDate: '2026-05-18',
      endDate: '2026-05-18',
    }).expect(201);

    const employeeReportResponse = await workforce.owner.agent
      .get('/api/organizations/current/leave/reports/employees')
      .query({ from: '2026-05-01', to: '2026-05-31' })
      .expect(200);
    const employeeReport = apiSuccessEnvelopeSchema(leaveEmployeeReportDataSchema).parse(
      employeeReportResponse.body as unknown,
    ).data;
    expect(employeeReport.rows).toHaveLength(1);
    expect(employeeReport.rows[0]?.employee.id).toBe(workforce.employee.id);
    expect(employeeReport.rows[0]).toMatchObject({
      approvedDays: 2,
      pendingDays: 1,
      approvedRequests: 1,
      pendingRequests: 1,
    });

    const departmentReportResponse = await workforce.owner.agent
      .get('/api/organizations/current/leave/reports/departments')
      .query({ from: '2026-05-01', to: '2026-05-31' })
      .expect(200);
    const departmentReport = apiSuccessEnvelopeSchema(leaveDepartmentReportDataSchema).parse(
      departmentReportResponse.body as unknown,
    ).data;
    expect(departmentReport.rows).toHaveLength(1);
    expect(departmentReport.rows[0]?.department?.id).toBe(workforce.departmentId);
    expect(departmentReport.rows[0]).toMatchObject({
      approvedDays: 2,
      pendingDays: 1,
      employees: 1,
    });

    const utilizationResponse = await workforce.owner.agent
      .get('/api/organizations/current/leave/reports/utilization')
      .query({ from: '2026-05-01', to: '2026-05-31' })
      .expect(200);
    const utilization = apiSuccessEnvelopeSchema(leaveUtilizationReportDataSchema).parse(
      utilizationResponse.body as unknown,
    ).data;
    expect(utilization.rows).toHaveLength(1);
    expect(utilization.rows[0]?.leaveType.id).toBe(workforce.leaveType.id);
    expect(utilization.rows[0]).toMatchObject({
      approvedDays: 2,
      approvedRequests: 1,
      employees: 1,
    });

    const pendingResponse = await workforce.owner.agent
      .get('/api/organizations/current/leave/reports/pending')
      .expect(200);
    const pendingReport = apiSuccessEnvelopeSchema(leavePendingReportDataSchema).parse(
      pendingResponse.body as unknown,
    ).data;
    expect(pendingReport.asOf).toBe('2026-05-04');
    expect(pendingReport.totals).toEqual({ requests: 1, days: 1 });
    expect(pendingReport.requests).toHaveLength(1);
    expect(pendingReport.byLeaveType[0]).toMatchObject({
      requests: 1,
      days: 1,
      leaveType: { id: workforce.leaveType.id },
    });
    expect(pendingReport.byDepartment[0]).toMatchObject({
      requests: 1,
      days: 1,
      department: { id: workforce.departmentId },
    });
  });
});
