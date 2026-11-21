import {
  API_ERROR_CODES,
  apiFailureEnvelopeSchema,
  apiSuccessEnvelopeSchema,
  attendanceCorrectionDetailDataSchema,
  attendanceCorrectionListDataSchema,
  attendanceDailyDataSchema,
  attendanceMissingCheckoutsDataSchema,
  attendancePolicySchema,
  attendanceRecordDetailDataSchema,
  attendanceRecordListDataSchema,
  attendanceSummaryDataSchema,
  attendanceTodayDataSchema,
  authSessionDataSchema,
  departmentDetailDataSchema,
  employeeDetailDataSchema,
  holidayDetailDataSchema,
  jobTitleDetailDataSchema,
  organizationDetailDataSchema,
  scheduleAssignmentDetailDataSchema,
  workScheduleDetailDataSchema,
  type AttendanceCorrection,
  type AttendanceRecord,
  type Employee,
  type Holiday,
  type RegisterInput,
  type ScheduleAssignment,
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
const MONDAY_0900 = '2026-05-04T03:30:00.000Z';

let database: Database | null = null;
let currentTime = new Date(MONDAY_0900);

function getDatabase(): Database {
  if (!database) {
    throw new Error('The test database has not been initialized.');
  }

  return database;
}

function setClock(value: string): void {
  currentTime = new Date(value);
}

function buildApp() {
  const client = getDatabase().client;
  const authModule = createAuthModule({
    client,
    sessionTtlMs: 60 * 60 * 1000,
    sessionRotationMs: 12 * 60 * 60 * 1000,
  });

  const auth: AuthRouterOptions = {
    authService: authModule.authService,
    sessionService: authModule.sessionService,
    secureCookies: false,
    loginRateLimit: {
      windowMs: 60_000,
      max: 100,
    },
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

interface RegisteredUser {
  agent: TestAgent;
  userId: string;
  orgId: string;
  membershipId: string;
  email: string;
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
    where: {
      organizationId_key: {
        organizationId: orgId,
        key: roleKey,
      },
    },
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
    .send({
      title: 'Software Engineer',
      code: 'SWE',
      departmentId,
      ...overrides,
    })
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
      joiningDate: '2025-01-15',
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
  effectiveTo?: string,
): Promise<ScheduleAssignment> {
  const response = await agent
    .post(`/api/organizations/current/attendance/schedules/${scheduleId}/assignments`)
    .send({
      employeeId,
      effectiveFrom,
      ...(effectiveTo === undefined ? {} : { effectiveTo }),
    })
    .expect(201);

  return apiSuccessEnvelopeSchema(scheduleAssignmentDetailDataSchema).parse(
    response.body as unknown,
  ).data.assignment;
}

async function createHoliday(
  agent: TestAgent,
  overrides: Record<string, unknown> = {},
): Promise<Holiday> {
  const response = await agent
    .post('/api/organizations/current/attendance/holidays')
    .send({
      name: 'Company holiday',
      date: '2026-05-08',
      ...overrides,
    })
    .expect(201);

  return apiSuccessEnvelopeSchema(holidayDetailDataSchema).parse(response.body as unknown).data
    .holiday;
}

async function getToday(agent: TestAgent) {
  const response = await agent.get('/api/organizations/current/attendance/me/today').expect(200);
  return apiSuccessEnvelopeSchema(attendanceTodayDataSchema).parse(response.body as unknown).data;
}

async function checkIn(agent: TestAgent): Promise<AttendanceRecord> {
  const response = await agent
    .post('/api/organizations/current/attendance/me/check-in')
    .expect(201);

  return apiSuccessEnvelopeSchema(attendanceRecordDetailDataSchema).parse(response.body as unknown)
    .data.record;
}

async function checkOut(agent: TestAgent): Promise<AttendanceRecord> {
  const response = await agent
    .post('/api/organizations/current/attendance/me/check-out')
    .expect(200);

  return apiSuccessEnvelopeSchema(attendanceRecordDetailDataSchema).parse(response.body as unknown)
    .data.record;
}

async function createRecord(
  agent: TestAgent,
  payload: Record<string, unknown>,
): Promise<AttendanceRecord> {
  const response = await agent
    .post('/api/organizations/current/attendance/records')
    .send(payload)
    .expect(201);

  return apiSuccessEnvelopeSchema(attendanceRecordDetailDataSchema).parse(response.body as unknown)
    .data.record;
}

async function requestCorrection(
  agent: TestAgent,
  recordId: string,
  overrides: Record<string, unknown> = {},
): Promise<AttendanceCorrection> {
  const response = await agent
    .post(`/api/organizations/current/attendance/records/${recordId}/corrections`)
    .send({
      checkInAt: null,
      checkOutAt: null,
      status: 'PRESENT',
      notes: null,
      reason: 'Correcting an inaccurate attendance record.',
      ...overrides,
    })
    .expect(201);

  return apiSuccessEnvelopeSchema(attendanceCorrectionDetailDataSchema).parse(
    response.body as unknown,
  ).data.correction;
}

async function getRecord(agent: TestAgent, recordId: string): Promise<AttendanceRecord> {
  const response = await agent
    .get(`/api/organizations/current/attendance/records/${recordId}`)
    .expect(200);

  return apiSuccessEnvelopeSchema(attendanceRecordDetailDataSchema).parse(response.body as unknown)
    .data.record;
}

async function auditCount(orgId: string, action: string): Promise<number> {
  return getDatabase().client.auditLog.count({
    where: { organizationId: orgId, action },
  });
}

interface Workforce {
  owner: RegisteredUser;
  selfUser: RegisteredUser;
  departmentId: string;
  jobTitleId: string;
  employee: Employee;
  schedule: WorkSchedule;
  assignment: ScheduleAssignment;
}

async function setupWorkforce(app: TestApp, prefix: string): Promise<Workforce> {
  const owner = await registerUser(app, `${prefix}-owner`);
  const updated = await setTimezone(owner.agent, ASIA_KOLKATA);
  expect(updated.organization.timezone).toBe(ASIA_KOLKATA);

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
  const assignment = await assignSchedule(owner.agent, schedule.id, employee.id, '2025-02-01');

  return {
    owner,
    selfUser,
    departmentId: department.id,
    jobTitleId: jobTitle.id,
    employee,
    schedule,
    assignment,
  };
}

describeWithDatabase('attendance management API', () => {
  beforeAll(() => {
    database = createDatabase({
      connectionString: databaseUrl ?? '',
      poolMax: 4,
    });
  });

  afterAll(async () => {
    if (database) {
      const client = database.client;
      await client.attendanceCorrection.deleteMany();
      await client.attendanceRecord.deleteMany();
      await client.employeeScheduleAssignment.deleteMany();
      await client.holiday.deleteMany();
      await client.workSchedule.deleteMany();
      await client.attendancePolicy.deleteMany();
    }

    await database?.disconnect();
  });

  beforeEach(async () => {
    currentTime = new Date(MONDAY_0900);
    const client = getDatabase().client;
    await client.attendanceCorrection.deleteMany();
    await client.attendanceRecord.deleteMany();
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

  it('runs self check-in and check-out with grace, lateness, break, and full-day rules', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'lifecycle');

    setClock('2026-05-04T03:45:00.000Z');
    const today = await getToday(workforce.selfUser.agent);
    expect(today.date).toBe('2026-05-04');
    expect(today.timezone).toBe(ASIA_KOLKATA);
    expect(today.schedule?.id).toBe(workforce.schedule.id);
    expect(today.holiday).toBeNull();
    expect(today.isWeeklyOff).toBe(false);
    expect(today.canCheckIn).toBe(true);
    expect(today.canCheckOut).toBe(false);

    const checkedIn = await checkIn(workforce.selfUser.agent);
    expect(checkedIn.attendanceDate).toBe('2026-05-04');
    expect(checkedIn.checkInAt).toBe('2026-05-04T03:45:00.000Z');
    expect(checkedIn.status).toBe('LATE');
    expect(checkedIn.lateMinutes).toBe(5);
    expect(checkedIn.workedMinutes).toBe(0);
    expect(checkedIn.breakMinutes).toBe(0);
    expect(checkedIn.source).toBe('WEB');

    const duplicate = await workforce.selfUser.agent
      .post('/api/organizations/current/attendance/me/check-in')
      .expect(409);
    expectFailure(duplicate.body, API_ERROR_CODES.ATTENDANCE_DUPLICATE_CHECK_IN);

    const missing = await workforce.owner.agent
      .get('/api/organizations/current/attendance/missing-checkouts')
      .query({ asOf: '2026-05-04' })
      .expect(200);
    const missingData = apiSuccessEnvelopeSchema(attendanceMissingCheckoutsDataSchema).parse(
      missing.body as unknown,
    ).data;
    expect(missingData.records.map((record) => record.id)).toContain(checkedIn.id);

    setClock('2026-05-04T12:45:00.000Z');
    const checkedOut = await checkOut(workforce.selfUser.agent);
    expect(checkedOut.checkOutAt).toBe('2026-05-04T12:45:00.000Z');
    expect(checkedOut.workedMinutes).toBe(480);
    expect(checkedOut.breakMinutes).toBe(60);
    expect(checkedOut.lateMinutes).toBe(5);
    expect(checkedOut.status).toBe('LATE');

    // The adapter must pin sessions to UTC; otherwise PostgreSQL applies the
    // server's local time zone and stores shifted instants even though the API
    // round-trips the original wall clock.
    const stored = await getDatabase().client.$queryRaw<
      { sessionTimeZone: string; checkInAt: Date; checkOutAt: Date }[]
    >`
      SELECT current_setting('TimeZone') AS "sessionTimeZone", "checkInAt", "checkOutAt"
      FROM attendance_records
      WHERE "id" = ${checkedIn.id}::uuid
    `;
    expect(stored[0]?.sessionTimeZone).toBe('UTC');
    expect(stored[0]?.checkInAt.toISOString()).toBe('2026-05-04T03:45:00.000Z');
    expect(stored[0]?.checkOutAt.toISOString()).toBe('2026-05-04T12:45:00.000Z');

    const noLongerMissing = await workforce.owner.agent
      .get('/api/organizations/current/attendance/missing-checkouts')
      .query({ asOf: '2026-05-04' })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(attendanceMissingCheckoutsDataSchema).parse(
        noLongerMissing.body as unknown,
      ).data.records,
    ).toHaveLength(0);

    const summaryResponse = await workforce.owner.agent
      .get('/api/organizations/current/attendance/summary')
      .query({ from: '2026-05-04', to: '2026-05-04' })
      .expect(200);
    const summary = apiSuccessEnvelopeSchema(attendanceSummaryDataSchema).parse(
      summaryResponse.body as unknown,
    ).data;
    expect(summary.totals).toEqual({ recordedDays: 1, workedMinutes: 480, lateMinutes: 5 });
    expect(summary.byStatus.LATE).toBe(1);
    expect(summary.byStatus.PRESENT).toBe(0);

    const dailyResponse = await workforce.owner.agent
      .get('/api/organizations/current/attendance/daily')
      .query({ date: '2026-05-04' })
      .expect(200);
    const daily = apiSuccessEnvelopeSchema(attendanceDailyDataSchema).parse(
      dailyResponse.body as unknown,
    ).data;
    expect(daily.records).toHaveLength(1);
    expect(daily.totals.workedMinutes).toBe(480);
    expect(daily.pagination.total).toBe(1);

    // Tuesday: five minutes after the scheduled start is inside the ten-minute
    // grace period, so the record is PRESENT and has no late minutes.
    setClock('2026-05-05T03:35:00.000Z');
    const graceCheckIn = await checkIn(workforce.selfUser.agent);
    expect(graceCheckIn.lateMinutes).toBe(0);
    expect(graceCheckIn.status).toBe('PRESENT');
    setClock('2026-05-05T12:45:00.000Z');
    const graceCheckOut = await checkOut(workforce.selfUser.agent);
    expect(graceCheckOut.workedMinutes).toBe(490);
    expect(graceCheckOut.status).toBe('PRESENT');

    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_CHECKED_IN')).toBe(2);
    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_CHECKED_OUT')).toBe(2);
  });

  it('records a half day, rejects duplicate admin records, and blocks invalid check-out order', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'halfday');

    setClock(MONDAY_0900);
    await checkIn(workforce.selfUser.agent);
    setClock('2026-05-04T07:30:00.000Z');
    const checkedOut = await checkOut(workforce.selfUser.agent);
    expect(checkedOut.workedMinutes).toBe(180);
    expect(checkedOut.breakMinutes).toBe(60);
    expect(checkedOut.status).toBe('HALF_DAY');

    const duplicateAdmin = await workforce.owner.agent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: workforce.employee.id,
        attendanceDate: '2026-05-04',
        checkInAt: '2026-05-04T03:30:00.000Z',
        checkOutAt: '2026-05-04T12:30:00.000Z',
      })
      .expect(409);
    expectFailure(duplicateAdmin.body, API_ERROR_CODES.ATTENDANCE_ALREADY_RECORDED);

    // Rewinding the clock after check-in must not create an inverted interval.
    setClock('2026-05-05T03:30:00.000Z');
    await checkIn(workforce.selfUser.agent);
    setClock('2026-05-05T02:30:00.000Z');
    const invalidCheckout = await workforce.selfUser.agent
      .post('/api/organizations/current/attendance/me/check-out')
      .expect(409);
    expectFailure(invalidCheckout.body, API_ERROR_CODES.ATTENDANCE_INVALID_TIME_RANGE);

    // The record remains open and is therefore visible in the operational list.
    const openRecord = await workforce.selfUser.agent
      .get('/api/organizations/current/attendance/me/records')
      .query({ from: '2026-05-05', to: '2026-05-05' })
      .expect(200);
    const history = apiSuccessEnvelopeSchema(attendanceRecordListDataSchema).parse(
      openRecord.body as unknown,
    ).data;
    expect(history.records[0]?.checkOutAt).toBeNull();
  });

  it('derives attendance dates from the organization time zone and applies schedule time zones', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'timezone');

    setClock('2026-05-04T18:29:00.000Z');
    expect((await getToday(workforce.selfUser.agent)).date).toBe('2026-05-04');

    setClock('2026-05-04T18:30:00.000Z');
    expect((await getToday(workforce.selfUser.agent)).date).toBe('2026-05-05');

    const mismatch = await workforce.owner.agent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: workforce.employee.id,
        attendanceDate: '2026-05-04',
        checkInAt: '2026-05-04T18:30:00.000Z',
        checkOutAt: '2026-05-05T03:30:00.000Z',
      })
      .expect(409);
    expectFailure(mismatch.body, API_ERROR_CODES.ATTENDANCE_DATE_MISMATCH);

    await createRecord(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      attendanceDate: '2026-05-04',
      checkInAt: '2026-05-04T03:30:00.000Z',
      checkOutAt: '2026-05-04T12:30:00.000Z',
    });

    // The schedule's New York wall clock determines lateness even though the
    // attendance date is still derived in Asia/Kolkata.
    await workforce.owner.agent
      .patch(`/api/organizations/current/attendance/schedules/${workforce.schedule.id}`)
      .send({ timezone: 'America/New_York', startTime: '09:00', graceMinutes: 0 })
      .expect(200);

    setClock('2026-05-05T13:05:00.000Z');
    const today = await getToday(workforce.selfUser.agent);
    expect(today.date).toBe('2026-05-05');
    const late = await checkIn(workforce.selfUser.agent);
    expect(late.lateMinutes).toBe(5);
    expect(late.status).toBe('LATE');
  });

  it('honours schedule effective dates and preserves historical calculations after edits', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'effective');

    const ended = await workforce.owner.agent
      .post(
        `/api/organizations/current/attendance/schedules/${workforce.schedule.id}/assignments/${workforce.assignment.id}/end`,
      )
      .send({ effectiveTo: '2026-05-03' })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(scheduleAssignmentDetailDataSchema).parse(ended.body as unknown).data
        .assignment.effectiveTo,
    ).toBe('2026-05-03');

    const replacement = await createSchedule(workforce.owner.agent, {
      name: 'Effective replacement hours',
      startTime: '10:00',
      endTime: '18:30',
      breakMinutes: 30,
      graceMinutes: 0,
    });
    await assignSchedule(
      workforce.owner.agent,
      replacement.id,
      workforce.employee.id,
      '2026-05-04',
    );

    setClock('2026-05-04T03:30:00.000Z');
    expect((await getToday(workforce.selfUser.agent)).schedule?.id).toBe(replacement.id);

    const historical = await createRecord(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      attendanceDate: '2026-05-01',
      checkInAt: '2026-05-01T03:30:00.000Z',
      checkOutAt: '2026-05-01T12:30:00.000Z',
    });
    expect(historical.schedule?.id).toBe(workforce.schedule.id);
    expect(historical.workedMinutes).toBe(480);
    expect(historical.breakMinutes).toBe(60);

    await workforce.owner.agent
      .patch(`/api/organizations/current/attendance/schedules/${workforce.schedule.id}`)
      .send({ breakMinutes: 0, startTime: '08:00' })
      .expect(200);

    const unchanged = await getRecord(workforce.owner.agent, historical.id);
    expect(unchanged.workedMinutes).toBe(480);
    expect(unchanged.breakMinutes).toBe(60);
    expect(unchanged.checkInAt).toBe(historical.checkInAt);

    await workforce.owner.agent
      .post(`/api/organizations/current/attendance/schedules/${workforce.schedule.id}/status`)
      .send({ isActive: false })
      .expect(200);

    const blockedDeactivation = await workforce.owner.agent
      .post(`/api/organizations/current/attendance/schedules/${replacement.id}/status`)
      .send({ isActive: false })
      .expect(409);
    expectFailure(blockedDeactivation.body, API_ERROR_CODES.SCHEDULE_IN_USE);

    const overlapping = await workforce.owner.agent
      .post(`/api/organizations/current/attendance/schedules/${replacement.id}/assignments`)
      .send({ employeeId: workforce.employee.id, effectiveFrom: '2026-05-05' })
      .expect(409);
    expectFailure(overlapping.body, API_ERROR_CODES.SCHEDULE_ASSIGNMENT_OVERLAP);

    const beforeJoining = await workforce.owner.agent
      .post(`/api/organizations/current/attendance/schedules/${replacement.id}/assignments`)
      .send({ employeeId: workforce.employee.id, effectiveFrom: '2025-01-01' })
      .expect(409);
    expectFailure(beforeJoining.body, API_ERROR_CODES.SCHEDULE_ASSIGNMENT_OUTSIDE_EMPLOYMENT);

    expect(await auditCount(workforce.owner.orgId, 'SCHEDULE_ASSIGNMENT_ENDED')).toBe(1);
    expect(await auditCount(workforce.owner.orgId, 'WORK_SCHEDULE_UPDATED')).toBe(1);
    expect(await auditCount(workforce.owner.orgId, 'WORK_SCHEDULE_STATUS_CHANGED')).toBe(1);
  });

  it('blocks holidays and weekly offs unless the policy allows self check-in', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'holiday');

    setClock('2026-05-08T03:30:00.000Z');
    const holiday = await createHoliday(workforce.owner.agent, {
      name: 'Founders Day',
      date: '2026-05-08',
      description: 'Annual company holiday',
    });
    const holidayToday = await getToday(workforce.selfUser.agent);
    expect(holidayToday.holiday?.id).toBe(holiday.id);
    expect(holidayToday.canCheckIn).toBe(false);

    const blockedHoliday = await workforce.selfUser.agent
      .post('/api/organizations/current/attendance/me/check-in')
      .expect(409);
    expectFailure(blockedHoliday.body, API_ERROR_CODES.ATTENDANCE_NON_WORKING_DAY);
    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_CHECKED_IN')).toBe(0);

    const duplicateHoliday = await workforce.owner.agent
      .post('/api/organizations/current/attendance/holidays')
      .send({ name: 'Duplicate', date: '2026-05-08' })
      .expect(409);
    expectFailure(duplicateHoliday.body, API_ERROR_CODES.HOLIDAY_DATE_IN_USE);

    const scopedDuplicate = await workforce.owner.agent
      .post('/api/organizations/current/attendance/holidays')
      .send({
        name: 'Department duplicate',
        date: '2026-05-08',
        departmentId: workforce.departmentId,
      })
      .expect(409);
    expectFailure(scopedDuplicate.body, API_ERROR_CODES.HOLIDAY_DATE_IN_USE);

    const adminHolidayRecord = await createRecord(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      attendanceDate: '2026-05-08',
      status: 'HOLIDAY',
      notes: 'Company holiday',
    });
    expect(adminHolidayRecord.status).toBe('HOLIDAY');
    expect(adminHolidayRecord.workedMinutes).toBe(0);
    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_RECORDED')).toBe(1);

    const updatedHoliday = await workforce.owner.agent
      .patch(`/api/organizations/current/attendance/holidays/${holiday.id}`)
      .send({ description: 'Founders Day and annual gathering' })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(holidayDetailDataSchema).parse(updatedHoliday.body as unknown).data
        .holiday.description,
    ).toContain('gathering');
    expect(await auditCount(workforce.owner.orgId, 'HOLIDAY_UPDATED')).toBe(1);

    setClock('2026-05-09T03:30:00.000Z');
    const weeklyOffToday = await getToday(workforce.selfUser.agent);
    expect(weeklyOffToday.isWeeklyOff).toBe(true);
    expect(weeklyOffToday.canCheckIn).toBe(false);

    const blockedWeeklyOff = await workforce.selfUser.agent
      .post('/api/organizations/current/attendance/me/check-in')
      .expect(409);
    expectFailure(blockedWeeklyOff.body, API_ERROR_CODES.ATTENDANCE_NON_WORKING_DAY);

    const policyResponse = await workforce.owner.agent
      .patch('/api/organizations/current/attendance/policy')
      .send({ allowSelfCheckInOnNonWorkingDays: true })
      .expect(200);
    const policy = apiSuccessEnvelopeSchema(attendancePolicySchema).parse(
      policyResponse.body as unknown,
    ).data;
    expect(policy.allowSelfCheckInOnNonWorkingDays).toBe(true);

    const weekendRecord = await checkIn(workforce.selfUser.agent);
    expect(weekendRecord.attendanceDate).toBe('2026-05-09');
    expect(weekendRecord.status).toBe('PRESENT');
    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_POLICY_UPDATED')).toBe(1);

    const invalidPolicy = await workforce.owner.agent
      .patch('/api/organizations/current/attendance/policy')
      .send({ halfDayMinutes: 1000 })
      .expect(409);
    expectFailure(invalidPolicy.body, API_ERROR_CODES.ATTENDANCE_POLICY_INVALID);
  });

  it('blocks pre-joining and terminated employees while retaining historical access', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'terminated');

    const futureEmployee = await createEmployee(
      workforce.owner.agent,
      workforce.departmentId,
      workforce.jobTitleId,
      'future',
      { joiningDate: '2026-06-01' },
    );

    const beforeJoining = await workforce.owner.agent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: futureEmployee.id,
        attendanceDate: '2026-05-04',
        checkInAt: '2026-05-04T03:30:00.000Z',
      })
      .expect(409);
    expectFailure(beforeJoining.body, API_ERROR_CODES.ATTENDANCE_BEFORE_JOINING_DATE);

    await checkIn(workforce.selfUser.agent);
    setClock('2026-05-04T12:30:00.000Z');
    await checkOut(workforce.selfUser.agent);

    await workforce.owner.agent
      .post(`/api/organizations/current/employees/${workforce.employee.id}/terminate`)
      .send({ employmentEndDate: '2026-05-01' })
      .expect(200);

    const today = await getToday(workforce.selfUser.agent);
    expect(today.canCheckIn).toBe(false);
    expect(today.blockedReason).toContain('Terminated');

    const selfBlocked = await workforce.selfUser.agent
      .post('/api/organizations/current/attendance/me/check-in')
      .expect(409);
    expectFailure(selfBlocked.body, API_ERROR_CODES.ATTENDANCE_EMPLOYEE_TERMINATED);

    const adminBlocked = await workforce.owner.agent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: workforce.employee.id,
        attendanceDate: '2026-05-04',
        status: 'ABSENT',
      })
      .expect(409);
    expectFailure(adminBlocked.body, API_ERROR_CODES.ATTENDANCE_EMPLOYEE_TERMINATED);

    const history = await workforce.owner.agent
      .get('/api/organizations/current/attendance/records')
      .query({ employeeId: workforce.employee.id })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(attendanceRecordListDataSchema).parse(history.body as unknown).data
        .records,
    ).toHaveLength(1);
  });

  it('supports correction request, approval, rejection, and self-approval protection', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'correction');

    setClock(MONDAY_0900);
    const monday = await checkIn(workforce.selfUser.agent);
    setClock('2026-05-04T12:30:00.000Z');
    await checkOut(workforce.selfUser.agent);

    const unchanged = await workforce.selfUser.agent
      .post(`/api/organizations/current/attendance/records/${monday.id}/corrections`)
      .send({
        checkInAt: '2026-05-04T03:30:00.000Z',
        checkOutAt: '2026-05-04T12:30:00.000Z',
        status: 'PRESENT',
        notes: null,
        reason: 'Trying to submit identical values.',
      })
      .expect(409);
    expectFailure(unchanged.body, API_ERROR_CODES.ATTENDANCE_CORRECTION_UNCHANGED);

    const correction = await requestCorrection(workforce.selfUser.agent, monday.id, {
      checkInAt: '2026-05-04T03:30:00.000Z',
      checkOutAt: '2026-05-04T13:30:00.000Z',
      status: 'PRESENT',
      notes: 'Stayed late for release sign-off.',
      reason: 'The original check-out was recorded too early.',
    });
    expect(correction.status).toBe('PENDING');

    const duplicatePending = await workforce.selfUser.agent
      .post(`/api/organizations/current/attendance/records/${monday.id}/corrections`)
      .send({
        checkInAt: '2026-05-04T03:30:00.000Z',
        checkOutAt: '2026-05-04T13:30:00.000Z',
        status: 'PRESENT',
        notes: 'Second request',
        reason: 'A second pending request should be rejected.',
      })
      .expect(409);
    expectFailure(duplicatePending.body, API_ERROR_CODES.ATTENDANCE_CORRECTION_PENDING_EXISTS);

    const inbox = await workforce.owner.agent
      .get('/api/organizations/current/attendance/corrections')
      .query({ status: 'PENDING' })
      .expect(200);
    const inboxData = apiSuccessEnvelopeSchema(attendanceCorrectionListDataSchema).parse(
      inbox.body as unknown,
    ).data;
    expect(inboxData.corrections.map((entry) => entry.id)).toContain(correction.id);

    const approved = await workforce.owner.agent
      .post(`/api/organizations/current/attendance/corrections/${correction.id}/approve`)
      .send({ reviewNote: 'Verified with the release log.' })
      .expect(200);
    const approvedData = apiSuccessEnvelopeSchema(attendanceCorrectionDetailDataSchema).parse(
      approved.body as unknown,
    ).data;
    expect(approvedData.correction.status).toBe('APPROVED');
    expect(approvedData.correction.reviewedBy?.id).toBe(workforce.owner.userId);
    expect(approvedData.record.checkOutAt).toBe('2026-05-04T13:30:00.000Z');
    expect(approvedData.record.workedMinutes).toBe(540);
    expect(approvedData.record.breakMinutes).toBe(60);
    expect(approvedData.record.status).toBe('PRESENT');

    const approveAgain = await workforce.owner.agent
      .post(`/api/organizations/current/attendance/corrections/${correction.id}/approve`)
      .send({})
      .expect(409);
    expectFailure(approveAgain.body, API_ERROR_CODES.ATTENDANCE_CORRECTION_NOT_PENDING);

    // Rejection must leave the attendance record untouched.
    setClock('2026-05-05T03:30:00.000Z');
    const tuesday = await checkIn(workforce.selfUser.agent);
    setClock('2026-05-05T12:30:00.000Z');
    await checkOut(workforce.selfUser.agent);
    const rejectedRequest = await requestCorrection(workforce.selfUser.agent, tuesday.id, {
      checkInAt: '2026-05-05T02:30:00.000Z',
      checkOutAt: '2026-05-05T12:30:00.000Z',
      status: 'PRESENT',
      notes: null,
      reason: 'The employee says the check-in time was earlier.',
    });
    await workforce.owner.agent
      .post(`/api/organizations/current/attendance/corrections/${rejectedRequest.id}/reject`)
      .send({ reviewNote: 'The badge log confirms the original time.' })
      .expect(200);

    const tuesdayRecord = await getRecord(workforce.owner.agent, tuesday.id);
    expect(tuesdayRecord.checkInAt).toBe('2026-05-05T03:30:00.000Z');
    expect(tuesdayRecord.status).toBe('PRESENT');

    // The owner is linked to an employee record and has attendance.manage, but
    // still may not approve their own correction.
    const ownerEmployee = await createEmployee(
      workforce.owner.agent,
      workforce.departmentId,
      workforce.jobTitleId,
      'owner-emp',
      {
        firstName: 'Owner',
        lastName: 'Self',
        userId: workforce.owner.userId,
        joiningDate: '2025-01-15',
      },
    );
    setClock('2026-05-06T03:30:00.000Z');
    const ownerRecord = await createRecord(workforce.owner.agent, {
      employeeId: ownerEmployee.id,
      attendanceDate: '2026-05-06',
      checkInAt: '2026-05-06T03:30:00.000Z',
      checkOutAt: '2026-05-06T12:30:00.000Z',
    });
    const selfCorrection = await requestCorrection(workforce.owner.agent, ownerRecord.id, {
      checkInAt: '2026-05-06T03:30:00.000Z',
      checkOutAt: '2026-05-06T13:00:00.000Z',
      status: 'PRESENT',
      notes: null,
      reason: 'Owner correction that must not self-approve.',
    });
    const selfApproval = await workforce.owner.agent
      .post(`/api/organizations/current/attendance/corrections/${selfCorrection.id}/approve`)
      .send({})
      .expect(403);
    expectFailure(selfApproval.body, API_ERROR_CODES.ATTENDANCE_SELF_APPROVAL);

    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_CORRECTION_REQUESTED')).toBe(3);
    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_CORRECTION_APPROVED')).toBe(1);
    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_CORRECTION_REJECTED')).toBe(1);
  });

  it('serializes concurrent check-ins so only one record is created', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'concurrent');

    setClock(MONDAY_0900);
    const [first, second] = await Promise.all([
      workforce.selfUser.agent.post('/api/organizations/current/attendance/me/check-in'),
      workforce.selfUser.agent.post('/api/organizations/current/attendance/me/check-in'),
    ]);
    const statuses = [first.status, second.status].sort((left, right) => left - right);
    expect(statuses).toEqual([201, 409]);

    const parsed = apiFailureEnvelopeSchema.parse(first.status === 409 ? first.body : second.body);
    expect([
      API_ERROR_CODES.ATTENDANCE_DUPLICATE_CHECK_IN,
      API_ERROR_CODES.ATTENDANCE_ALREADY_RECORDED,
    ]).toContain(parsed.error.code);

    const records = await getDatabase().client.attendanceRecord.count({
      where: {
        organizationId: workforce.owner.orgId,
        employeeId: workforce.employee.id,
        attendanceDate: new Date('2026-05-04T00:00:00.000Z'),
      },
    });
    expect(records).toBe(1);
    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_CHECKED_IN')).toBe(1);
  });

  it('scopes attendance records, schedules, holidays, and corrections to the current organization', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'cross-a');
    const other = await registerUser(app, 'cross-b-owner');

    const record = await createRecord(workforce.owner.agent, {
      employeeId: workforce.employee.id,
      attendanceDate: '2026-05-04',
      checkInAt: '2026-05-04T03:30:00.000Z',
      checkOutAt: '2026-05-04T12:30:00.000Z',
    });
    const holiday = await createHoliday(workforce.owner.agent, {
      name: 'Cross-tenant holiday',
      date: '2026-06-01',
    });
    const correction = await requestCorrection(workforce.owner.agent, record.id, {
      checkInAt: '2026-05-04T03:30:00.000Z',
      checkOutAt: '2026-05-04T13:00:00.000Z',
      status: 'PRESENT',
      notes: null,
      reason: 'Cross-tenant correction access check.',
    });

    await other.agent.get(`/api/organizations/current/attendance/records/${record.id}`).expect(404);
    await other.agent
      .get(`/api/organizations/current/attendance/schedules/${workforce.schedule.id}`)
      .expect(404);
    await other.agent
      .get(`/api/organizations/current/attendance/holidays/${holiday.id}`)
      .expect(404);
    await other.agent
      .get(`/api/organizations/current/attendance/corrections/${correction.id}`)
      .expect(404);
    await other.agent
      .post(`/api/organizations/current/attendance/schedules/${workforce.schedule.id}/assignments`)
      .send({ employeeId: other.userId, effectiveFrom: '2026-05-01' })
      .expect(404);
    const foreignCreate = await other.agent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: workforce.employee.id,
        attendanceDate: '2026-05-04',
        status: 'ABSENT',
      })
      .expect(404);
    expectFailure(foreignCreate.body, API_ERROR_CODES.NOT_FOUND);

    const selfNotLinked = await other.agent
      .get('/api/organizations/current/attendance/me/today')
      .expect(409);
    expectFailure(selfNotLinked.body, API_ERROR_CODES.ATTENDANCE_SELF_NOT_LINKED);
  });

  it('enforces attendance view, manage, and self-service permissions separately', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'permissions');
    const employeeAgent = workforce.selfUser.agent;

    await employeeAgent.get('/api/organizations/current/attendance/records').expect(403);
    await employeeAgent.get('/api/organizations/current/attendance/schedules').expect(403);
    await employeeAgent.get('/api/organizations/current/attendance/corrections').expect(403);
    await employeeAgent
      .post('/api/organizations/current/attendance/records')
      .send({
        employeeId: workforce.employee.id,
        attendanceDate: '2026-05-04',
        status: 'ABSENT',
      })
      .expect(403);

    const today = await getToday(employeeAgent);
    expect(today.schedule?.id).toBe(workforce.schedule.id);

    const restrictedUser = await registerUser(app, 'permissions-restricted');
    const roleResponse = await workforce.owner.agent
      .post('/api/organizations/current/roles')
      .send({
        key: 'attendance-viewer',
        name: 'Attendance Viewer',
        permissions: ['organization.view'],
      })
      .expect(201);
    expect(roleResponse.status).toBe(201);

    const role = await getDatabase().client.role.findUniqueOrThrow({
      where: {
        organizationId_key: {
          organizationId: workforce.owner.orgId,
          key: 'attendance-viewer',
        },
      },
    });
    await getDatabase().client.membership.create({
      data: {
        organizationId: workforce.owner.orgId,
        userId: restrictedUser.userId,
        roleId: role.id,
        status: 'ACTIVE',
        joinedAt: new Date(),
      },
    });
    await switchOrganization(restrictedUser.agent, workforce.owner.orgId);

    await restrictedUser.agent.get('/api/organizations/current/attendance/me/today').expect(403);
    await restrictedUser.agent
      .post('/api/organizations/current/attendance/me/check-in')
      .expect(403);
    await restrictedUser.agent.get('/api/organizations/current/attendance/records').expect(403);
    await restrictedUser.agent.get('/api/organizations/current/attendance/policy').expect(403);

    // The employee can read their own history through the scoped endpoint even
    // though the organization-wide listing is denied.
    await employeeAgent.get('/api/organizations/current/attendance/me/records').expect(200);
    await employeeAgent
      .get(
        `/api/organizations/current/attendance/records/${'00000000-0000-4000-8000-000000000000'}`,
      )
      .expect(403);
  });

  it('does not write audit events when attendance operations fail', async () => {
    const app = buildApp();
    const workforce = await setupWorkforce(app, 'audit');

    expect(await auditCount(workforce.owner.orgId, 'WORK_SCHEDULE_CREATED')).toBe(1);

    const duplicateSchedule = await workforce.owner.agent
      .post('/api/organizations/current/attendance/schedules')
      .send({
        name: workforce.schedule.name,
        timezone: ASIA_KOLKATA,
        workingDays: [1, 2, 3, 4, 5],
        startTime: '09:00',
        endTime: '17:30',
      })
      .expect(409);
    expectFailure(duplicateSchedule.body, API_ERROR_CODES.SCHEDULE_NAME_IN_USE);
    expect(await auditCount(workforce.owner.orgId, 'WORK_SCHEDULE_CREATED')).toBe(1);

    await createHoliday(workforce.owner.agent, {
      name: 'Audit holiday',
      date: '2026-05-08',
    });
    setClock('2026-05-08T03:30:00.000Z');
    const blockedHoliday = await workforce.selfUser.agent
      .post('/api/organizations/current/attendance/me/check-in')
      .expect(409);
    expectFailure(blockedHoliday.body, API_ERROR_CODES.ATTENDANCE_NON_WORKING_DAY);
    expect(await auditCount(workforce.owner.orgId, 'ATTENDANCE_CHECKED_IN')).toBe(0);
  });
});
