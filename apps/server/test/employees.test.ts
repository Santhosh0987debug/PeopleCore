import {
  API_ERROR_CODES,
  apiFailureEnvelopeSchema,
  apiSuccessEnvelopeSchema,
  authSessionDataSchema,
  departmentDetailDataSchema,
  departmentListDataSchema,
  employeeDetailDataSchema,
  employeeListDataSchema,
  jobTitleDetailDataSchema,
  jobTitleListDataSchema,
  type Department,
  type Employee,
  type JobTitle,
  type RegisterInput,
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

let database: Database | null = null;

function getDatabase(): Database {
  if (!database) {
    throw new Error('The test database has not been initialized.');
  }

  return database;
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
  data: ReturnType<typeof authSessionDataSchema.parse>;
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
    data,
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

async function createDepartment(
  agent: TestAgent,
  overrides: Record<string, unknown> = {},
): Promise<Department> {
  const response = await agent
    .post('/api/organizations/current/departments')
    .send({ name: 'Engineering', code: 'ENG', ...overrides })
    .expect(201);

  return apiSuccessEnvelopeSchema(departmentDetailDataSchema).parse(response.body as unknown).data
    .department;
}

async function createJobTitle(
  agent: TestAgent,
  overrides: Record<string, unknown> = {},
): Promise<JobTitle> {
  const response = await agent
    .post('/api/organizations/current/job-titles')
    .send({ title: 'Software Engineer', code: 'SWE', ...overrides })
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

async function listEmployees(agent: TestAgent, query: Record<string, unknown> = {}) {
  const response = await agent.get('/api/organizations/current/employees').query(query).expect(200);

  return apiSuccessEnvelopeSchema(employeeListDataSchema).parse(response.body as unknown).data;
}

async function getEmployee(agent: TestAgent, employeeId: string): Promise<Employee> {
  const response = await agent
    .get(`/api/organizations/current/employees/${employeeId}`)
    .expect(200);

  return apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(response.body as unknown).data
    .employee;
}

describeWithDatabase('employee management and directory API', () => {
  beforeAll(() => {
    database = createDatabase({
      connectionString: databaseUrl ?? '',
      poolMax: 4,
    });
  });

  afterAll(async () => {
    await database?.disconnect();
  });

  beforeEach(async () => {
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

  it('creates departments, job titles, and employees with generated numbers and audit records', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-create');

    const department = await createDepartment(owner.agent, {
      name: 'Engineering',
      code: 'eng',
      description: 'Product engineering',
    });
    expect(department.code).toBe('ENG');
    expect(department.isActive).toBe(true);
    expect(department.employeeCount).toBe(0);

    const jobTitle = await createJobTitle(owner.agent, {
      title: 'Staff Engineer',
      code: 'staff-eng',
      departmentId: department.id,
    });
    expect(jobTitle.code).toBe('STAFF-ENG');
    expect(jobTitle.department?.id).toBe(department.id);

    const manager = await createEmployee(owner.agent, department.id, jobTitle.id, 'manager', {
      firstName: 'Grace',
      lastName: 'Hopper',
      employmentType: 'PART_TIME',
      joiningDate: '2024-03-01',
      workLocation: 'Arlington',
    });

    const employee = await createEmployee(owner.agent, department.id, jobTitle.id, 'ada', {
      firstName: 'Ada',
      lastName: 'Lovelace',
      workEmail: 'ADA@PeopleCore.Test',
      managerId: manager.id,
      phone: '+44 20 7946 0958',
      profileImageUrl: 'https://images.example.com/ada.png',
    });

    expect(employee.employeeNumber).toMatch(/^EMP-\d{4,}$/);
    expect(employee.employeeNumber).not.toBe(manager.employeeNumber);
    expect(employee.workEmail).toBe('ada@peoplecore.test');
    expect(employee.status).toBe('ACTIVE');
    expect(employee.department.code).toBe('ENG');
    expect(employee.jobTitle.code).toBe('STAFF-ENG');
    expect(employee.manager?.id).toBe(manager.id);
    expect(employee.user).toBeNull();
    expect(employee.createdBy?.id).toBe(owner.userId);
    expect(employee.updatedBy?.id).toBe(owner.userId);

    const list = await listEmployees(owner.agent);
    expect(list.pagination.total).toBe(2);
    expect(list.employees.map((entry) => entry.id)).toEqual(
      expect.arrayContaining([manager.id, employee.id]),
    );

    const audits = await getDatabase().client.auditLog.findMany({
      where: {
        organizationId: owner.orgId,
        action: {
          in: ['DEPARTMENT_CREATED', 'JOB_TITLE_CREATED', 'EMPLOYEE_CREATED'],
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    expect(audits).toHaveLength(4);
    expect(audits.filter((entry) => entry.action === 'DEPARTMENT_CREATED')).toHaveLength(1);
    expect(audits.filter((entry) => entry.action === 'JOB_TITLE_CREATED')).toHaveLength(1);
    expect(audits.filter((entry) => entry.action === 'EMPLOYEE_CREATED')).toHaveLength(2);
    expect(audits.every((entry) => entry.actorUserId === owner.userId)).toBe(true);
    expect(audits.find((entry) => entry.action === 'DEPARTMENT_CREATED')?.targetType).toBe(
      'department',
    );
    expect(audits.find((entry) => entry.action === 'JOB_TITLE_CREATED')?.targetType).toBe(
      'job_title',
    );
    expect(audits.find((entry) => entry.action === 'EMPLOYEE_CREATED')?.targetType).toBe(
      'employee',
    );

    const serialized = JSON.stringify(list);
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('tokenHash');
    expect(serialized).toContain('ada@peoplecore.test');
  });

  it('validates references, duplicates, dates, manager rules, and pagination input', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-validation');
    const other = await registerUser(app, 'employee-validation-other');

    const department = await createDepartment(owner.agent);
    const jobTitle = await createJobTitle(owner.agent, { departmentId: department.id });
    const otherDepartment = await createDepartment(other.agent, { code: 'OTHER' });
    const otherJobTitle = await createJobTitle(other.agent, { code: 'OTHER' });
    const otherEmployee = await createEmployee(
      other.agent,
      otherDepartment.id,
      otherJobTitle.id,
      'validation-other',
    );

    const employee = await createEmployee(owner.agent, department.id, jobTitle.id, 'primary');

    const duplicateEmail = await owner.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Duplicate',
        lastName: 'Email',
        workEmail: 'primary@peoplecore.test',
        departmentId: department.id,
        jobTitleId: jobTitle.id,
        employmentType: 'CONTRACT',
        joiningDate: '2025-02-01',
        workLocation: 'Remote',
      })
      .expect(409);
    expectFailure(duplicateEmail.body, API_ERROR_CODES.WORK_EMAIL_IN_USE);

    const duplicateDepartment = await owner.agent
      .post('/api/organizations/current/departments')
      .send({ name: 'Engineering duplicate', code: 'ENG' })
      .expect(409);
    expectFailure(duplicateDepartment.body, API_ERROR_CODES.DEPARTMENT_CODE_IN_USE);

    const duplicateTitle = await owner.agent
      .post('/api/organizations/current/job-titles')
      .send({ title: 'Software Engineer duplicate', code: 'SWE' })
      .expect(409);
    expectFailure(duplicateTitle.body, API_ERROR_CODES.JOB_TITLE_CODE_IN_USE);

    const crossTenantDepartment = await owner.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Cross',
        lastName: 'Tenant',
        workEmail: 'cross-tenant@peoplecore.test',
        departmentId: otherDepartment.id,
        jobTitleId: jobTitle.id,
        employmentType: 'FULL_TIME',
        joiningDate: '2025-02-01',
        workLocation: 'Remote',
      })
      .expect(404);
    expectFailure(crossTenantDepartment.body, API_ERROR_CODES.NOT_FOUND);

    const crossTenantTitle = await owner.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Cross',
        lastName: 'Title',
        workEmail: 'cross-title@peoplecore.test',
        departmentId: department.id,
        jobTitleId: otherJobTitle.id,
        employmentType: 'FULL_TIME',
        joiningDate: '2025-02-01',
        workLocation: 'Remote',
      })
      .expect(404);
    expectFailure(crossTenantTitle.body, API_ERROR_CODES.NOT_FOUND);

    const crossTenantManager = await owner.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Cross',
        lastName: 'Manager',
        workEmail: 'cross-manager@peoplecore.test',
        departmentId: department.id,
        jobTitleId: jobTitle.id,
        managerId: otherEmployee.id,
        employmentType: 'FULL_TIME',
        joiningDate: '2025-02-01',
        workLocation: 'Remote',
      })
      .expect(404);
    expectFailure(crossTenantManager.body, API_ERROR_CODES.NOT_FOUND);

    const badDates = await owner.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Bad',
        lastName: 'Dates',
        workEmail: 'bad-dates@peoplecore.test',
        departmentId: department.id,
        jobTitleId: jobTitle.id,
        employmentType: 'INTERN',
        joiningDate: '2025-06-01',
        employmentEndDate: '2025-05-01',
        workLocation: 'Remote',
      })
      .expect(422);
    expectFailure(badDates.body, API_ERROR_CODES.VALIDATION_ERROR);

    const selfManager = await owner.agent
      .patch(`/api/organizations/current/employees/${employee.id}`)
      .send({ managerId: employee.id })
      .expect(409);
    expectFailure(selfManager.body, API_ERROR_CODES.EMPLOYEE_SELF_MANAGER);

    const second = await createEmployee(owner.agent, department.id, jobTitle.id, 'second');
    await owner.agent
      .patch(`/api/organizations/current/employees/${employee.id}`)
      .send({ managerId: second.id })
      .expect(200);

    const cycle = await owner.agent
      .patch(`/api/organizations/current/employees/${second.id}`)
      .send({ managerId: employee.id })
      .expect(409);
    expectFailure(cycle.body, API_ERROR_CODES.EMPLOYEE_MANAGER_CYCLE);

    const terminatedManager = await createEmployee(
      owner.agent,
      department.id,
      jobTitle.id,
      'terminated-manager',
    );
    await owner.agent
      .post(`/api/organizations/current/employees/${terminatedManager.id}/terminate`)
      .send({ employmentEndDate: '2025-12-31' })
      .expect(200);

    const terminatedManagerAssignment = await owner.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'New',
        lastName: 'Report',
        workEmail: 'new-report@peoplecore.test',
        departmentId: department.id,
        jobTitleId: jobTitle.id,
        managerId: terminatedManager.id,
        employmentType: 'FULL_TIME',
        joiningDate: '2025-02-01',
        workLocation: 'Remote',
      })
      .expect(409);
    expectFailure(terminatedManagerAssignment.body, API_ERROR_CODES.EMPLOYEE_MANAGER_INACTIVE);

    const invalidPageSize = await owner.agent
      .get('/api/organizations/current/employees')
      .query({ pageSize: 101 })
      .expect(422);
    expectFailure(invalidPageSize.body, API_ERROR_CODES.VALIDATION_ERROR);

    const invalidSort = await owner.agent
      .get('/api/organizations/current/employees')
      .query({ sortBy: 'salary' })
      .expect(422);
    expectFailure(invalidSort.body, API_ERROR_CODES.VALIDATION_ERROR);
  });

  it('searches, filters, sorts, paginates, and isolates the employee directory', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-directory');
    const other = await registerUser(app, 'employee-directory-other');

    const engineering = await createDepartment(owner.agent, {
      name: 'Engineering',
      code: 'ENG',
    });
    const people = await createDepartment(owner.agent, {
      name: 'People',
      code: 'PPL',
    });
    const engineer = await createJobTitle(owner.agent, {
      title: 'Engineer',
      code: 'ENG-1',
      departmentId: engineering.id,
    });
    const recruiter = await createJobTitle(owner.agent, {
      title: 'Recruiter',
      code: 'REC-1',
      departmentId: people.id,
    });

    const ada = await createEmployee(owner.agent, engineering.id, engineer.id, 'search-ada', {
      firstName: 'Ada',
      lastName: 'Lovelace',
      employmentType: 'FULL_TIME',
      joiningDate: '2023-01-10',
    });
    const grace = await createEmployee(owner.agent, engineering.id, engineer.id, 'search-grace', {
      firstName: 'Grace',
      lastName: 'Hopper',
      employmentType: 'CONTRACT',
      joiningDate: '2024-05-01',
    });
    const katherine = await createEmployee(
      owner.agent,
      people.id,
      recruiter.id,
      'search-katherine',
      {
        firstName: 'Katherine',
        lastName: 'Johnson',
        employmentType: 'PART_TIME',
        joiningDate: '2022-08-20',
      },
    );

    await owner.agent
      .post(`/api/organizations/current/employees/${grace.id}/terminate`)
      .send({ employmentEndDate: '2025-09-30' })
      .expect(200);

    const otherDepartment = await createDepartment(other.agent, {
      name: 'Outside',
      code: 'OUT',
    });
    const otherTitle = await createJobTitle(other.agent, {
      title: 'Outside Role',
      code: 'OUT-1',
      departmentId: otherDepartment.id,
    });
    const outsider = await createEmployee(
      other.agent,
      otherDepartment.id,
      otherTitle.id,
      'search-outsider',
      { firstName: 'Outside', lastName: 'Employee' },
    );

    expect(
      (await listEmployees(owner.agent, { search: 'lovelace' })).employees.map((e) => e.id),
    ).toEqual([ada.id]);
    expect(
      (await listEmployees(owner.agent, { search: 'search-katherine' })).employees.map((e) => e.id),
    ).toEqual([katherine.id]);
    expect(
      (await listEmployees(owner.agent, { search: 'ENG-1' })).employees.map((e) => e.id).sort(),
    ).toEqual([ada.id, grace.id].sort());
    expect(
      (await listEmployees(owner.agent, { search: 'PPL' })).employees.map((e) => e.id),
    ).toEqual([katherine.id]);

    expect(
      (await listEmployees(owner.agent, { departmentId: engineering.id })).employees.map(
        (e) => e.id,
      ),
    ).toEqual(expect.arrayContaining([ada.id, grace.id]));

    expect(
      (await listEmployees(owner.agent, { jobTitleId: recruiter.id })).employees.map((e) => e.id),
    ).toEqual([katherine.id]);

    expect(
      (await listEmployees(owner.agent, { employmentType: 'CONTRACT' })).employees.map((e) => e.id),
    ).toEqual([grace.id]);

    expect(
      (await listEmployees(owner.agent, { status: 'TERMINATED' })).employees.map((e) => e.id),
    ).toEqual([grace.id]);

    const sorted = await listEmployees(owner.agent, {
      sortBy: 'employeeNumber',
      sortDirection: 'desc',
    });
    expect(sorted.employees[0]?.id).toBe(katherine.id);

    const firstPage = await listEmployees(owner.agent, {
      sortBy: 'joiningDate',
      sortDirection: 'asc',
      pageSize: 1,
      page: 1,
    });
    const secondPage = await listEmployees(owner.agent, {
      sortBy: 'joiningDate',
      sortDirection: 'asc',
      pageSize: 1,
      page: 2,
    });
    expect(firstPage.pagination).toEqual({ page: 1, pageSize: 1, total: 3, totalPages: 3 });
    expect(firstPage.employees[0]?.id).toBe(katherine.id);
    expect(secondPage.employees[0]?.id).toBe(ada.id);

    const tenantList = await listEmployees(owner.agent);
    expect(tenantList.employees.map((entry) => entry.id)).not.toContain(outsider.id);
    expect((await listEmployees(owner.agent, { search: 'outsider' })).employees).toHaveLength(0);
  });

  it('updates employees with safe before/after audit metadata and blocks terminated edits', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-update');
    const engineering = await createDepartment(owner.agent, { name: 'Engineering', code: 'ENG' });
    const people = await createDepartment(owner.agent, { name: 'People', code: 'PPL' });
    const engineer = await createJobTitle(owner.agent, { title: 'Engineer', code: 'ENG-1' });
    const recruiter = await createJobTitle(owner.agent, { title: 'Recruiter', code: 'REC-1' });
    const manager = await createEmployee(owner.agent, people.id, recruiter.id, 'update-manager');
    const employee = await createEmployee(owner.agent, engineering.id, engineer.id, 'update-ada');

    const response = await owner.agent
      .patch(`/api/organizations/current/employees/${employee.id}`)
      .send({
        firstName: 'Augusta',
        lastName: 'King',
        workEmail: 'augusta@peoplecore.test',
        departmentId: people.id,
        jobTitleId: recruiter.id,
        managerId: manager.id,
        employmentType: 'PART_TIME',
        status: 'ON_LEAVE',
        workLocation: 'Bristol',
        phone: '+44 117 496 0000',
      })
      .expect(200);

    const updated = apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(
      response.body as unknown,
    ).data.employee;

    expect(updated.firstName).toBe('Augusta');
    expect(updated.workEmail).toBe('augusta@peoplecore.test');
    expect(updated.department.id).toBe(people.id);
    expect(updated.jobTitle.id).toBe(recruiter.id);
    expect(updated.manager?.id).toBe(manager.id);
    expect(updated.employmentType).toBe('PART_TIME');
    expect(updated.status).toBe('ON_LEAVE');
    expect(updated.workLocation).toBe('Bristol');
    expect(updated.phone).toBe('+44 117 496 0000');
    expect(updated.updatedBy?.id).toBe(owner.userId);

    expect((await getEmployee(owner.agent, employee.id)).status).toBe('ON_LEAVE');

    const audit = await getDatabase().client.auditLog.findFirstOrThrow({
      where: { action: 'EMPLOYEE_UPDATED', targetId: employee.id },
    });
    const metadata = audit.metadata as {
      employeeNumber: string;
      changes: Record<string, { from: string | null; to: string | null }>;
    };
    expect(metadata.employeeNumber).toBe(employee.employeeNumber);
    expect(metadata.changes.firstName).toEqual({ from: 'Ada', to: 'Augusta' });
    expect(metadata.changes.departmentId).toEqual({
      from: engineering.id,
      to: people.id,
    });
    expect(metadata.changes.managerId).toEqual({ from: null, to: manager.id });

    const auditCount = await getDatabase().client.auditLog.count({
      where: { action: 'EMPLOYEE_UPDATED', targetId: employee.id },
    });
    await owner.agent
      .patch(`/api/organizations/current/employees/${employee.id}`)
      .send({ firstName: 'Augusta' })
      .expect(200);
    expect(
      await getDatabase().client.auditLog.count({
        where: { action: 'EMPLOYEE_UPDATED', targetId: employee.id },
      }),
    ).toBe(auditCount);

    await owner.agent
      .post(`/api/organizations/current/employees/${employee.id}/terminate`)
      .send({ employmentEndDate: '2025-10-31' })
      .expect(200);

    const terminatedEdit = await owner.agent
      .patch(`/api/organizations/current/employees/${employee.id}`)
      .send({ workLocation: 'Leeds' })
      .expect(409);
    expectFailure(terminatedEdit.body, API_ERROR_CODES.EMPLOYEE_TERMINATED_READ_ONLY);
  });

  it('terminates without deleting, clears department heads, and restores safely', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-lifecycle');
    const engineering = await createDepartment(owner.agent, { name: 'Engineering', code: 'ENG' });
    const engineer = await createJobTitle(owner.agent, { title: 'Engineer', code: 'ENG-1' });
    const manager = await createEmployee(owner.agent, engineering.id, engineer.id, 'life-manager');
    const report = await createEmployee(owner.agent, engineering.id, engineer.id, 'life-report', {
      managerId: manager.id,
    });

    await owner.agent
      .patch(`/api/organizations/current/departments/${engineering.id}`)
      .send({ headEmployeeId: manager.id })
      .expect(200);

    const termination = await owner.agent
      .post(`/api/organizations/current/employees/${manager.id}/terminate`)
      .send({ employmentEndDate: '2025-11-01' })
      .expect(200);

    const terminated = apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(
      termination.body as unknown,
    ).data.employee;
    expect(terminated.status).toBe('TERMINATED');
    expect(terminated.employmentEndDate).toBe('2025-11-01');

    const stillPresent = await getEmployee(owner.agent, manager.id);
    expect(stillPresent.status).toBe('TERMINATED');
    expect((await listEmployees(owner.agent)).pagination.total).toBe(2);

    const reportAfterTermination = await getEmployee(owner.agent, report.id);
    expect(reportAfterTermination.manager?.id).toBe(manager.id);
    expect(reportAfterTermination.manager?.status).toBe('TERMINATED');

    const departmentAfterTermination = apiSuccessEnvelopeSchema(departmentDetailDataSchema).parse(
      (
        await owner.agent
          .get(`/api/organizations/current/departments/${engineering.id}`)
          .expect(200)
      ).body as unknown,
    ).data.department;
    expect(departmentAfterTermination.headEmployee).toBeNull();

    const audit = await getDatabase().client.auditLog.findFirstOrThrow({
      where: { action: 'EMPLOYEE_TERMINATED', targetId: manager.id },
    });
    const metadata = audit.metadata as {
      employeeNumber: string;
      employmentEndDate: string;
      releasedDepartmentHeads: number;
    };
    expect(metadata.employeeNumber).toBe(manager.employeeNumber);
    expect(metadata.employmentEndDate).toBe('2025-11-01');
    expect(metadata.releasedDepartmentHeads).toBe(1);

    const repeat = await owner.agent
      .post(`/api/organizations/current/employees/${manager.id}/terminate`)
      .send({})
      .expect(409);
    expectFailure(repeat.body, API_ERROR_CODES.EMPLOYEE_TERMINATED);

    const restoreNotTerminated = await owner.agent
      .post(`/api/organizations/current/employees/${report.id}/restore`)
      .expect(409);
    expectFailure(restoreNotTerminated.body, API_ERROR_CODES.EMPLOYEE_NOT_TERMINATED);

    const restore = await owner.agent
      .post(`/api/organizations/current/employees/${manager.id}/restore`)
      .expect(200);
    const restored = apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(
      restore.body as unknown,
    ).data.employee;
    expect(restored.status).toBe('ACTIVE');
    expect(restored.employmentEndDate).toBeNull();

    const restoreAudit = await getDatabase().client.auditLog.findFirstOrThrow({
      where: { action: 'EMPLOYEE_RESTORED', targetId: manager.id },
    });
    expect(restoreAudit.targetType).toBe('employee');

    await owner.agent
      .post(`/api/organizations/current/employees/${manager.id}/terminate`)
      .send({ employmentEndDate: '2025-12-01' })
      .expect(200);
    await owner.agent
      .post(`/api/organizations/current/employees/${report.id}/terminate`)
      .send({ employmentEndDate: '2025-12-15' })
      .expect(200);

    await owner.agent
      .post(`/api/organizations/current/departments/${engineering.id}/status`)
      .send({ isActive: false })
      .expect(200);

    const restoreInactiveDepartment = await owner.agent
      .post(`/api/organizations/current/employees/${manager.id}/restore`)
      .expect(409);
    expectFailure(restoreInactiveDepartment.body, API_ERROR_CODES.EMPLOYEE_DEPARTMENT_INACTIVE);

    await owner.agent
      .post(`/api/organizations/current/departments/${engineering.id}/status`)
      .send({ isActive: true })
      .expect(200);

    // The report still points at a terminated manager. Restoring the report
    // clears that reference so the restored record never reports to a
    // terminated manager.
    const restoredReportResponse = await owner.agent
      .post(`/api/organizations/current/employees/${report.id}/restore`)
      .expect(200);
    const restoredReport = apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(
      restoredReportResponse.body as unknown,
    ).data.employee;
    expect(restoredReport.status).toBe('ACTIVE');
    expect(restoredReport.manager).toBeNull();

    const reportRestoreAudit = await getDatabase().client.auditLog.findFirstOrThrow({
      where: { action: 'EMPLOYEE_RESTORED', targetId: report.id },
    });
    expect(reportRestoreAudit.metadata).toMatchObject({ managerCleared: true });

    const restoredManager = await owner.agent
      .post(`/api/organizations/current/employees/${manager.id}/restore`)
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(restoredManager.body as unknown).data
        .employee.status,
    ).toBe('ACTIVE');
  });

  it('prevents deactivation while active employees are assigned and preserves historical references', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-structure');
    const engineering = await createDepartment(owner.agent, { name: 'Engineering', code: 'ENG' });
    const engineer = await createJobTitle(owner.agent, {
      title: 'Engineer',
      code: 'ENG-1',
      departmentId: engineering.id,
    });
    const employee = await createEmployee(
      owner.agent,
      engineering.id,
      engineer.id,
      'structure-ada',
    );

    const departmentBlocked = await owner.agent
      .post(`/api/organizations/current/departments/${engineering.id}/status`)
      .send({ isActive: false })
      .expect(409);
    expectFailure(departmentBlocked.body, API_ERROR_CODES.DEPARTMENT_IN_USE);

    const titleBlocked = await owner.agent
      .post(`/api/organizations/current/job-titles/${engineer.id}/status`)
      .send({ isActive: false })
      .expect(409);
    expectFailure(titleBlocked.body, API_ERROR_CODES.JOB_TITLE_IN_USE);

    await owner.agent
      .post(`/api/organizations/current/employees/${employee.id}/terminate`)
      .send({ employmentEndDate: '2025-10-01' })
      .expect(200);

    const department = apiSuccessEnvelopeSchema(departmentDetailDataSchema).parse(
      (
        await owner.agent
          .post(`/api/organizations/current/departments/${engineering.id}/status`)
          .send({ isActive: false })
          .expect(200)
      ).body as unknown,
    ).data.department;
    expect(department.isActive).toBe(false);
    expect(department.employeeCount).toBe(1);
    expect(department.activeEmployeeCount).toBe(0);

    const title = apiSuccessEnvelopeSchema(jobTitleDetailDataSchema).parse(
      (
        await owner.agent
          .post(`/api/organizations/current/job-titles/${engineer.id}/status`)
          .send({ isActive: false })
          .expect(200)
      ).body as unknown,
    ).data.jobTitle;
    expect(title.isActive).toBe(false);

    const historical = await getEmployee(owner.agent, employee.id);
    expect(historical.department.isActive).toBe(false);
    expect(historical.jobTitle.isActive).toBe(false);

    await owner.agent
      .post(`/api/organizations/current/departments/${engineering.id}/status`)
      .send({ isActive: true })
      .expect(200);
    await owner.agent
      .post(`/api/organizations/current/job-titles/${engineer.id}/status`)
      .send({ isActive: true })
      .expect(200);
  });

  it('enforces employee, department, and job-title permissions in the backend', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-permissions');
    const engineering = await createDepartment(owner.agent, { code: 'ENG' });
    const engineer = await createJobTitle(owner.agent, { code: 'ENG-1' });

    const admin = await registerUser(app, 'employee-permissions-admin');
    const hr = await registerUser(app, 'employee-permissions-hr');
    const staff = await registerUser(app, 'employee-permissions-staff');

    await addMembership(owner.orgId, admin.userId, 'admin');
    await addMembership(owner.orgId, hr.userId, 'hr_manager');
    await addMembership(owner.orgId, staff.userId, 'employee');
    await switchOrganization(admin.agent, owner.orgId);
    await switchOrganization(hr.agent, owner.orgId);
    await switchOrganization(staff.agent, owner.orgId);

    await admin.agent.get('/api/organizations/current/employees').expect(200);

    const adminCreateEmployee = await admin.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Admin',
        lastName: 'Blocked',
        workEmail: 'admin-blocked@peoplecore.test',
        departmentId: engineering.id,
        jobTitleId: engineer.id,
        employmentType: 'FULL_TIME',
        joiningDate: '2025-01-01',
        workLocation: 'Remote',
      })
      .expect(403);
    expectFailure(adminCreateEmployee.body, API_ERROR_CODES.FORBIDDEN);

    await admin.agent
      .post('/api/organizations/current/departments')
      .send({ name: 'People', code: 'PPL' })
      .expect(201);
    await admin.agent
      .post('/api/organizations/current/job-titles')
      .send({ title: 'Recruiter', code: 'REC' })
      .expect(201);

    const createdByHr = await hr.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Hr',
        lastName: 'Created',
        workEmail: 'hr-created@peoplecore.test',
        departmentId: engineering.id,
        jobTitleId: engineer.id,
        employmentType: 'FULL_TIME',
        joiningDate: '2025-01-01',
        workLocation: 'Remote',
      })
      .expect(201);
    const hrEmployee = apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(
      createdByHr.body as unknown,
    ).data.employee;

    await hr.agent
      .patch(`/api/organizations/current/employees/${hrEmployee.id}`)
      .send({ workLocation: 'Manchester' })
      .expect(200);

    await hr.agent
      .post(`/api/organizations/current/employees/${hrEmployee.id}/terminate`)
      .send({ employmentEndDate: '2025-12-31' })
      .expect(200);

    const staffList = await staff.agent.get('/api/organizations/current/employees').expect(403);
    expectFailure(staffList.body, API_ERROR_CODES.FORBIDDEN);

    const staffCreate = await staff.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Staff',
        lastName: 'Blocked',
        workEmail: 'staff-blocked@peoplecore.test',
        departmentId: engineering.id,
        jobTitleId: engineer.id,
        employmentType: 'FULL_TIME',
        joiningDate: '2025-01-01',
        workLocation: 'Remote',
      })
      .expect(403);
    expectFailure(staffCreate.body, API_ERROR_CODES.FORBIDDEN);

    const staffDepartment = await staff.agent
      .post('/api/organizations/current/departments')
      .send({ name: 'Blocked', code: 'BLK' })
      .expect(403);
    expectFailure(staffDepartment.body, API_ERROR_CODES.FORBIDDEN);

    await request(app).get('/api/organizations/current/employees').expect(401);
  });

  it('generates unique employee numbers under concurrent creation', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-concurrency');
    const department = await createDepartment(owner.agent);
    const jobTitle = await createJobTitle(owner.agent, { departmentId: department.id });

    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        owner.agent.post('/api/organizations/current/employees').send({
          firstName: 'Concurrent',
          lastName: `Employee ${index}`,
          workEmail: `concurrent-${index}@peoplecore.test`,
          departmentId: department.id,
          jobTitleId: jobTitle.id,
          employmentType: 'FULL_TIME',
          joiningDate: '2025-01-01',
          workLocation: 'Remote',
        }),
      ),
    );

    const created = responses.map((response) => {
      expect(response.status).toBe(201);
      return apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(response.body as unknown).data
        .employee;
    });

    const numbers = created.map((employee) => employee.employeeNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers.every((number) => /^EMP-\d{4,}$/.test(number))).toBe(true);

    const counter = await getDatabase().client.employeeNumberCounter.findUniqueOrThrow({
      where: { organizationId: owner.orgId },
    });
    expect(counter.lastNumber).toBe(6);

    const auditCount = await getDatabase().client.auditLog.count({
      where: { organizationId: owner.orgId, action: 'EMPLOYEE_CREATED' },
    });
    expect(auditCount).toBe(6);
  }, 15000);

  it('rolls back the counter and audit when a concurrent employee insert fails', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-rollback');
    const department = await createDepartment(owner.agent);
    const jobTitle = await createJobTitle(owner.agent, { departmentId: department.id });

    const payload = {
      firstName: 'Rollback',
      lastName: 'Test',
      workEmail: 'rollback@peoplecore.test',
      departmentId: department.id,
      jobTitleId: jobTitle.id,
      employmentType: 'FULL_TIME',
      joiningDate: '2025-01-01',
      workLocation: 'Remote',
    };

    const [first, second] = await Promise.all([
      owner.agent.post('/api/organizations/current/employees').send(payload),
      owner.agent.post('/api/organizations/current/employees').send(payload),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);

    const failed = first.status === 409 ? first : second;
    expectFailure(failed.body, API_ERROR_CODES.WORK_EMAIL_IN_USE);

    const client = getDatabase().client;
    expect(
      await client.employee.count({
        where: { organizationId: owner.orgId, workEmail: 'rollback@peoplecore.test' },
      }),
    ).toBe(1);
    expect(
      await client.auditLog.count({
        where: { organizationId: owner.orgId, action: 'EMPLOYEE_CREATED' },
      }),
    ).toBe(1);

    const counter = await client.employeeNumberCounter.findUniqueOrThrow({
      where: { organizationId: owner.orgId },
    });
    expect(counter.lastNumber).toBe(1);
  }, 15000);

  it('requires an active membership in the same organization to link a login', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-link');
    const outsider = await registerUser(app, 'employee-link-outsider');
    const department = await createDepartment(owner.agent);
    const jobTitle = await createJobTitle(owner.agent, { departmentId: department.id });

    const invalid = await owner.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Linked',
        lastName: 'Outsider',
        workEmail: 'linked-outsider@peoplecore.test',
        departmentId: department.id,
        jobTitleId: jobTitle.id,
        employmentType: 'FULL_TIME',
        joiningDate: '2025-01-01',
        workLocation: 'Remote',
        userId: outsider.userId,
      })
      .expect(409);
    expectFailure(invalid.body, API_ERROR_CODES.EMPLOYEE_USER_INVALID);

    const linked = await createEmployee(owner.agent, department.id, jobTitle.id, 'linked-owner', {
      userId: owner.userId,
    });
    expect(linked.user?.id).toBe(owner.userId);

    const duplicateLink = await owner.agent
      .post('/api/organizations/current/employees')
      .send({
        firstName: 'Second',
        lastName: 'Link',
        workEmail: 'second-link@peoplecore.test',
        departmentId: department.id,
        jobTitleId: jobTitle.id,
        employmentType: 'FULL_TIME',
        joiningDate: '2025-01-01',
        workLocation: 'Remote',
        userId: owner.userId,
      })
      .expect(409);
    expectFailure(duplicateLink.body, API_ERROR_CODES.EMPLOYEE_USER_INVALID);

    const unlinkedResponse = await owner.agent
      .patch(`/api/organizations/current/employees/${linked.id}`)
      .send({ userId: null })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(employeeDetailDataSchema).parse(unlinkedResponse.body as unknown)
        .data.employee.user,
    ).toBeNull();
  });

  it('keeps every employee, department, and job-title resource tenant-scoped', async () => {
    const app = buildApp();
    const first = await registerUser(app, 'employee-tenant-one');
    const second = await registerUser(app, 'employee-tenant-two');

    const firstDepartment = await createDepartment(first.agent, { code: 'ONE' });
    const firstTitle = await createJobTitle(first.agent, { code: 'ONE-1' });
    const firstEmployee = await createEmployee(
      first.agent,
      firstDepartment.id,
      firstTitle.id,
      'tenant-one',
    );

    const secondDepartment = await createDepartment(second.agent, { code: 'TWO' });
    const secondTitle = await createJobTitle(second.agent, { code: 'TWO-1' });
    const secondEmployee = await createEmployee(
      second.agent,
      secondDepartment.id,
      secondTitle.id,
      'tenant-two',
    );

    for (const path of [
      `/api/organizations/current/employees/${secondEmployee.id}`,
      `/api/organizations/current/departments/${secondDepartment.id}`,
      `/api/organizations/current/job-titles/${secondTitle.id}`,
    ]) {
      const response = await first.agent.get(path).expect(404);
      expectFailure(response.body, API_ERROR_CODES.NOT_FOUND);
    }

    const crossUpdate = await first.agent
      .patch(`/api/organizations/current/employees/${secondEmployee.id}`)
      .send({ workLocation: 'Cross tenant' })
      .expect(404);
    expectFailure(crossUpdate.body, API_ERROR_CODES.NOT_FOUND);

    const crossTerminate = await first.agent
      .post(`/api/organizations/current/employees/${secondEmployee.id}/terminate`)
      .send({})
      .expect(404);
    expectFailure(crossTerminate.body, API_ERROR_CODES.NOT_FOUND);

    const firstList = await listEmployees(first.agent);
    expect(firstList.employees.map((entry) => entry.id)).toEqual([firstEmployee.id]);

    const secondList = await listEmployees(second.agent);
    expect(secondList.employees.map((entry) => entry.id)).toEqual([secondEmployee.id]);

    const departments = apiSuccessEnvelopeSchema(departmentListDataSchema).parse(
      (await first.agent.get('/api/organizations/current/departments').expect(200)).body as unknown,
    ).data.departments;
    expect(departments.map((entry) => entry.id)).toEqual([firstDepartment.id]);

    const titles = apiSuccessEnvelopeSchema(jobTitleListDataSchema).parse(
      (await first.agent.get('/api/organizations/current/job-titles').expect(200)).body as unknown,
    ).data.jobTitles;
    expect(titles.map((entry) => entry.id)).toEqual([firstTitle.id]);

    const crossTenantHead = await first.agent
      .post('/api/organizations/current/departments')
      .send({
        name: 'Cross head',
        code: 'CROSS',
        headEmployeeId: secondEmployee.id,
      })
      .expect(404);
    expectFailure(crossTenantHead.body, API_ERROR_CODES.NOT_FOUND);

    const crossTenantTitleDepartment = await first.agent
      .post('/api/organizations/current/job-titles')
      .send({
        title: 'Cross title',
        code: 'CROSS-1',
        departmentId: secondDepartment.id,
      })
      .expect(404);
    expectFailure(crossTenantTitleDepartment.body, API_ERROR_CODES.NOT_FOUND);

    const inactiveDepartment = await createDepartment(second.agent, {
      name: 'Inactive',
      code: 'INACTIVE',
    });
    await second.agent
      .post(`/api/organizations/current/departments/${inactiveDepartment.id}/status`)
      .send({ isActive: false })
      .expect(200);

    const inactiveTitle = await first.agent
      .post('/api/organizations/current/job-titles')
      .send({
        title: 'Inactive target',
        code: 'INACTIVE-1',
        departmentId: inactiveDepartment.id,
      })
      .expect(404);
    expectFailure(inactiveTitle.body, API_ERROR_CODES.NOT_FOUND);
  });

  it('validates department heads and job-title department associations', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-structure-validation');
    const department = await createDepartment(owner.agent, { code: 'ENG' });
    const title = await createJobTitle(owner.agent, { code: 'ENG-1' });
    const employee = await createEmployee(owner.agent, department.id, title.id, 'head-candidate');

    const headAssigned = apiSuccessEnvelopeSchema(departmentDetailDataSchema).parse(
      (
        await owner.agent
          .patch(`/api/organizations/current/departments/${department.id}`)
          .send({ headEmployeeId: employee.id })
          .expect(200)
      ).body as unknown,
    ).data.department;
    expect(headAssigned.headEmployee?.id).toBe(employee.id);

    await owner.agent
      .post(`/api/organizations/current/employees/${employee.id}/terminate`)
      .send({ employmentEndDate: '2025-10-01' })
      .expect(200);

    const terminatedHead = await owner.agent
      .patch(`/api/organizations/current/departments/${department.id}`)
      .send({ headEmployeeId: employee.id })
      .expect(409);
    expectFailure(terminatedHead.body, API_ERROR_CODES.EMPLOYEE_TERMINATED);

    const titleWithoutDepartment = apiSuccessEnvelopeSchema(jobTitleDetailDataSchema).parse(
      (
        await owner.agent
          .patch(`/api/organizations/current/job-titles/${title.id}`)
          .send({ departmentId: null })
          .expect(200)
      ).body as unknown,
    ).data.jobTitle;
    expect(titleWithoutDepartment.department).toBeNull();

    await owner.agent
      .post(`/api/organizations/current/departments/${department.id}/status`)
      .send({ isActive: false })
      .expect(200);

    const inactiveAssociation = await owner.agent
      .patch(`/api/organizations/current/job-titles/${title.id}`)
      .send({ departmentId: department.id })
      .expect(409);
    expectFailure(inactiveAssociation.body, API_ERROR_CODES.DEPARTMENT_INACTIVE);
  });

  it('records status changes for departments and job titles in the audit log', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'employee-structure-audit');
    const department = await createDepartment(owner.agent);
    const title = await createJobTitle(owner.agent);

    await owner.agent
      .post(`/api/organizations/current/departments/${department.id}/status`)
      .send({ isActive: false })
      .expect(200);
    await owner.agent
      .post(`/api/organizations/current/job-titles/${title.id}/status`)
      .send({ isActive: false })
      .expect(200);

    const audits = await getDatabase().client.auditLog.findMany({
      where: {
        organizationId: owner.orgId,
        action: { in: ['DEPARTMENT_STATUS_CHANGED', 'JOB_TITLE_STATUS_CHANGED'] },
      },
      orderBy: { createdAt: 'asc' },
    });

    expect(audits.map((entry) => entry.action)).toEqual([
      'DEPARTMENT_STATUS_CHANGED',
      'JOB_TITLE_STATUS_CHANGED',
    ]);
    expect(audits[0]?.targetType).toBe('department');
    expect(audits[1]?.targetType).toBe('job_title');
    expect(audits[0]?.metadata).toEqual({
      code: 'ENG',
      from: true,
      to: false,
    });
    expect(audits[1]?.metadata).toEqual({
      code: 'SWE',
      from: true,
      to: false,
    });
  });
});
