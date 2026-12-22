import {
  API_ERROR_CODES,
  DEFAULT_ROLE_DEFINITIONS,
  PERMISSION_KEYS,
  apiFailureEnvelopeSchema,
  apiSuccessEnvelopeSchema,
  authSessionDataSchema,
  membershipRemovalDataSchema,
  organizationContextDataSchema,
  organizationDetailDataSchema,
  organizationMemberDetailDataSchema,
  organizationMemberListDataSchema,
  organizationRoleDetailDataSchema,
  organizationRoleListDataSchema,
  roleRemovalDataSchema,
  type RegisterInput,
} from '@peoplecore/shared';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthModule } from '../src/auth/index.js';
import { createDatabase, type Database } from '../src/db/database.js';
import { seedRbac } from '../src/rbac/seed.js';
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
  agent: ReturnType<typeof request.agent>;
  data: ReturnType<typeof authSessionDataSchema.parse>;
  userId: string;
  orgId: string;
  membershipId: string;
  email: string;
  password: string;
}

async function registerUser(
  app: ReturnType<typeof buildApp>,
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
    password: payload.password,
  };
}

async function addMembership(
  orgId: string,
  userId: string,
  roleKey: string,
): Promise<{ id: string; roleId: string }> {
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

  return { id: membership.id, roleId: role.id };
}

async function getRoleId(orgId: string, key: string): Promise<string> {
  const role = await getDatabase().client.role.findUniqueOrThrow({
    where: {
      organizationId_key: {
        organizationId: orgId,
        key,
      },
    },
  });

  return role.id;
}

async function switchOrganization(agent: ReturnType<typeof request.agent>, organizationId: string) {
  const response = await agent.post('/api/auth/organization').send({ organizationId }).expect(200);

  return apiSuccessEnvelopeSchema(authSessionDataSchema).parse(response.body as unknown).data;
}

function expectFailure(body: unknown, code: string): void {
  const parsed = apiFailureEnvelopeSchema.parse(body);
  expect(parsed.error.code).toBe(code);
}

async function getCurrentContext(agent: ReturnType<typeof request.agent>) {
  const response = await agent.get('/api/organizations/current').expect(200);
  return apiSuccessEnvelopeSchema(organizationContextDataSchema).parse(response.body as unknown)
    .data;
}

describeWithDatabase('organization management and RBAC API', () => {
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
    await client.membership.deleteMany();
    await client.rolePermission.deleteMany();
    await client.role.deleteMany();
    await client.organization.deleteMany();
    await client.user.deleteMany();
  });

  it('seeds all default roles and grants the owner the full permission catalog', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');

    const roles = await getDatabase().client.role.findMany({
      where: { organizationId: owner.orgId },
      include: { permissions: true, _count: { select: { memberships: true } } },
      orderBy: { key: 'asc' },
    });

    expect(roles.map((role) => role.key)).toEqual(['admin', 'employee', 'hr_manager', 'owner']);

    const byKey = Object.fromEntries(roles.map((role) => [role.key, role]));
    expect(byKey.owner?.permissions).toHaveLength(PERMISSION_KEYS.length);
    expect(byKey.owner?.isSystem).toBe(true);
    expect(byKey.owner?._count.memberships).toBe(1);
    expect(byKey.admin?.permissions.length).toBe(
      DEFAULT_ROLE_DEFINITIONS.find((role) => role.key === 'admin')?.permissions.length,
    );
    expect(byKey.employee?.permissions).toHaveLength(6);

    expect(owner.data.memberships[0]?.role?.permissions).toEqual([...PERMISSION_KEYS]);

    const context = await getCurrentContext(owner.agent);
    expect(context.organization.name).toBe('Ada Organization');
    expect(context.membership.roleKey).toBe('owner');
    expect(context.membership.permissions).toEqual([...PERMISSION_KEYS]);
    expect(context.counts).toEqual({ members: 1, roles: 4, owners: 1 });
  });

  it('updates organization settings, rejects slug conflicts, and writes an audit record', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    await registerUser(app, 'grace');

    const response = await owner.agent
      .patch('/api/organizations/current')
      .send({ name: 'Northwind Group', slug: 'northwind-group' })
      .expect(200);
    const updated = apiSuccessEnvelopeSchema(organizationDetailDataSchema).parse(
      response.body as unknown,
    ).data;

    expect(updated.organization.name).toBe('Northwind Group');
    expect(updated.organization.slug).toBe('northwind-group');

    const context = await getCurrentContext(owner.agent);
    expect(context.organization.name).toBe('Northwind Group');

    const conflict = await owner.agent
      .patch('/api/organizations/current')
      .send({ slug: 'grace-organization' })
      .expect(409);
    expectFailure(conflict.body, API_ERROR_CODES.ORGANIZATION_SLUG_IN_USE);

    const logs = await getDatabase().client.auditLog.findMany({
      where: { organizationId: owner.orgId },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]?.action).toBe('ORGANIZATION_UPDATED');
    expect(logs[0]?.actorUserId).toBe(owner.userId);
    expect(JSON.stringify(logs[0]?.metadata)).toContain('northwind-group');
    expect(JSON.stringify(logs)).not.toMatch(/passwordHash|tokenHash|peoplecore_session/);
  });

  it('allows admins to administer settings, members, and custom roles within their permission set', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    const admin = await registerUser(app, 'grace');
    const adminMembership = await addMembership(owner.orgId, admin.userId, 'admin');
    await switchOrganization(admin.agent, owner.orgId);

    const context = await getCurrentContext(admin.agent);
    expect(context.membership.roleKey).toBe('admin');
    expect(context.membership.permissions).toContain('members.manage');
    expect(context.membership.permissions).not.toContain('payroll.view');

    await admin.agent
      .patch('/api/organizations/current')
      .send({ name: 'Northwind Admin Group' })
      .expect(200);
    await admin.agent.get('/api/organizations/current/members').expect(200);
    await admin.agent.get('/api/organizations/current/roles').expect(200);

    const roleResponse = await admin.agent
      .post('/api/organizations/current/roles')
      .send({
        key: 'coordinator',
        name: 'Coordinator',
        permissions: ['members.view'],
      })
      .expect(201);
    const coordinator = apiSuccessEnvelopeSchema(organizationRoleDetailDataSchema).parse(
      roleResponse.body as unknown,
    ).data.role;
    expect(coordinator.isSystem).toBe(false);
    expect(coordinator.permissions).toEqual(['members.view']);

    const escalation = await admin.agent
      .post('/api/organizations/current/roles')
      .send({
        key: 'payroll-admin',
        name: 'Payroll Admin',
        permissions: ['payroll.manage'],
      })
      .expect(403);
    expectFailure(escalation.body, API_ERROR_CODES.PERMISSION_ESCALATION);

    const ownerRoleId = await getRoleId(owner.orgId, 'owner');
    const systemUpdate = await admin.agent
      .patch(`/api/organizations/current/roles/${ownerRoleId}`)
      .send({ name: 'Supreme Owner' })
      .expect(409);
    expectFailure(systemUpdate.body, API_ERROR_CODES.SYSTEM_ROLE_PROTECTED);

    const employee = await registerUser(app, 'linus');
    const employeeMembership = await addMembership(owner.orgId, employee.userId, 'employee');

    const assigned = await admin.agent
      .patch(`/api/organizations/current/members/${employeeMembership.id}`)
      .send({ roleId: coordinator.id })
      .expect(200);
    const assignedMember = apiSuccessEnvelopeSchema(organizationMemberDetailDataSchema).parse(
      assigned.body as unknown,
    ).data.member;
    expect(assignedMember.role?.key).toBe('coordinator');

    const hrRoleId = await getRoleId(owner.orgId, 'hr_manager');
    const hrEscalation = await admin.agent
      .patch(`/api/organizations/current/members/${employeeMembership.id}`)
      .send({ roleId: hrRoleId })
      .expect(403);
    expectFailure(hrEscalation.body, API_ERROR_CODES.PERMISSION_ESCALATION);

    const ownerEscalation = await admin.agent
      .patch(`/api/organizations/current/members/${employeeMembership.id}`)
      .send({ roleId: ownerRoleId })
      .expect(403);
    expectFailure(ownerEscalation.body, API_ERROR_CODES.FORBIDDEN);

    const ownerDemotion = await admin.agent
      .patch(`/api/organizations/current/members/${owner.membershipId}`)
      .send({ roleId: await getRoleId(owner.orgId, 'employee') })
      .expect(403);
    expectFailure(ownerDemotion.body, API_ERROR_CODES.FORBIDDEN);

    await admin.agent
      .delete(`/api/organizations/current/members/${owner.membershipId}`)
      .expect(403);

    const removal = await admin.agent
      .delete(`/api/organizations/current/members/${employeeMembership.id}`)
      .expect(200);
    const removalData = apiSuccessEnvelopeSchema(membershipRemovalDataSchema).parse(
      removal.body as unknown,
    ).data;
    expect(removalData.removed).toBe(true);

    expect(adminMembership.id).toBeDefined();

    const actions = (
      await getDatabase().client.auditLog.findMany({
        where: { organizationId: owner.orgId },
        orderBy: { createdAt: 'asc' },
      })
    ).map((log) => log.action);

    expect(actions).toEqual(
      expect.arrayContaining([
        'ORGANIZATION_UPDATED',
        'ROLE_CREATED',
        'MEMBER_ROLE_CHANGED',
        'MEMBER_REMOVED',
      ]),
    );
  });

  it('lets HR managers view members and HR permissions without organization or role administration', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    const hr = await registerUser(app, 'grace');
    await addMembership(owner.orgId, hr.userId, 'hr_manager');
    const session = await switchOrganization(hr.agent, owner.orgId);

    const hrRole = session.memberships.find(
      (membership) => membership.organization.id === owner.orgId,
    )?.role;
    expect(hrRole?.permissions).toContain('employees.create');
    expect(hrRole?.permissions).toContain('leave.manage');
    expect(hrRole?.permissions).not.toContain('payroll.view');
    expect(hrRole?.permissions).not.toContain('roles.view');

    await hr.agent.get('/api/organizations/current').expect(200);
    await hr.agent.get('/api/organizations/current/members').expect(200);
    await hr.agent.get(`/api/organizations/current/members/${owner.membershipId}`).expect(200);

    const rolesDenied = await hr.agent.get('/api/organizations/current/roles').expect(403);
    expectFailure(rolesDenied.body, API_ERROR_CODES.FORBIDDEN);

    await hr.agent.patch('/api/organizations/current').send({ name: 'HR Renamed' }).expect(403);
    await hr.agent
      .post('/api/organizations/current/roles')
      .send({ key: 'hr-ops', name: 'HR Ops', permissions: [] })
      .expect(403);
    await hr.agent
      .patch(`/api/organizations/current/members/${owner.membershipId}`)
      .send({ roleId: await getRoleId(owner.orgId, 'employee') })
      .expect(403);
    await hr.agent.delete(`/api/organizations/current/members/${owner.membershipId}`).expect(403);
  });

  it('gives employees basic organization visibility and rejects administration', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    const employee = await registerUser(app, 'grace');
    await addMembership(owner.orgId, employee.userId, 'employee');
    const session = await switchOrganization(employee.agent, owner.orgId);

    const employeeRole = session.memberships.find(
      (membership) => membership.organization.id === owner.orgId,
    )?.role;
    expect(employeeRole?.permissions).toEqual([
      'organization.view',
      'attendance.self_check_in',
      'attendance.self_view',
      'leave.self_view',
      'leave.self_request',
      'payroll.self_view',
    ]);

    const context = await getCurrentContext(employee.agent);
    expect(context.membership.roleKey).toBe('employee');
    expect(context.organization.id).toBe(owner.orgId);

    await employee.agent.get('/api/organizations/current/members').expect(403);
    await employee.agent.get('/api/organizations/current/roles').expect(403);
    await employee.agent
      .patch('/api/organizations/current')
      .send({ name: 'Employee Renamed' })
      .expect(403);
    await employee.agent
      .post('/api/organizations/current/roles')
      .send({ key: 'employee-ops', name: 'Employee Ops', permissions: [] })
      .expect(403);
    await employee.agent
      .delete(`/api/organizations/current/members/${owner.membershipId}`)
      .expect(403);
  });

  it('isolates tenants and returns 404 for resources outside the active organization', async () => {
    const app = buildApp();
    const first = await registerUser(app, 'ada');
    const second = await registerUser(app, 'grace');
    const secondAdminRoleId = await getRoleId(second.orgId, 'admin');
    const secondOwnerRoleId = await getRoleId(second.orgId, 'owner');
    const secondMembership = second.data.memberships[0];

    if (!secondMembership) {
      throw new Error('Second registration did not create a membership.');
    }

    const memberResponse = await first.agent
      .get(`/api/organizations/current/members/${secondMembership.id}`)
      .expect(404);
    expectFailure(memberResponse.body, API_ERROR_CODES.NOT_FOUND);

    const roleResponse = await first.agent
      .get(`/api/organizations/current/roles/${secondOwnerRoleId}`)
      .expect(404);
    expectFailure(roleResponse.body, API_ERROR_CODES.NOT_FOUND);

    const assignment = await first.agent
      .patch(`/api/organizations/current/members/${first.membershipId}`)
      .send({ roleId: secondAdminRoleId })
      .expect(404);
    expectFailure(assignment.body, API_ERROR_CODES.NOT_FOUND);

    const switchResponse = await first.agent
      .post('/api/auth/organization')
      .send({ organizationId: second.orgId })
      .expect(404);
    expectFailure(switchResponse.body, API_ERROR_CODES.NOT_FOUND);

    const invalidRole = await first.agent
      .get('/api/organizations/current/roles/not-a-uuid')
      .expect(422);
    expectFailure(invalidRole.body, API_ERROR_CODES.VALIDATION_ERROR);
  });

  it('rejects suspended memberships and repairs the active organization fallback', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    const member = await registerUser(app, 'grace');
    const membership = await addMembership(owner.orgId, member.userId, 'admin');
    await switchOrganization(member.agent, owner.orgId);

    await getDatabase().client.membership.update({
      where: { id: membership.id },
      data: { status: 'SUSPENDED' },
    });

    const current = await member.agent.get('/api/organizations/current').expect(200);
    const currentData = apiSuccessEnvelopeSchema(organizationContextDataSchema).parse(
      current.body as unknown,
    ).data;
    expect(currentData.organization.id).toBe(member.orgId);

    const me = await member.agent.get('/api/auth/me').expect(200);
    const meData = apiSuccessEnvelopeSchema(authSessionDataSchema).parse(me.body as unknown).data;
    expect(meData.memberships.some((entry) => entry.organization.id === owner.orgId)).toBe(false);
    expect(meData.activeOrganizationId).toBe(member.orgId);

    const switchBack = await member.agent
      .post('/api/auth/organization')
      .send({ organizationId: owner.orgId })
      .expect(404);
    expectFailure(switchBack.body, API_ERROR_CODES.NOT_FOUND);
  });

  it('protects the last owner from demotion and removal', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    const client = getDatabase().client;

    const demotion = await owner.agent
      .patch(`/api/organizations/current/members/${owner.membershipId}`)
      .send({ roleId: await getRoleId(owner.orgId, 'employee') })
      .expect(409);
    expectFailure(demotion.body, API_ERROR_CODES.LAST_OWNER_PROTECTED);

    const removal = await owner.agent
      .delete(`/api/organizations/current/members/${owner.membershipId}`)
      .expect(409);
    expectFailure(removal.body, API_ERROR_CODES.LAST_OWNER_PROTECTED);

    expect(
      await client.membership.findUniqueOrThrow({ where: { id: owner.membershipId } }),
    ).toMatchObject({ roleId: await getRoleId(owner.orgId, 'owner') });
    expect(await client.auditLog.count({ where: { organizationId: owner.orgId } })).toBe(0);

    const secondOwner = await registerUser(app, 'grace');
    const secondMembership = await addMembership(owner.orgId, secondOwner.userId, 'owner');

    const secondDemotion = await owner.agent
      .patch(`/api/organizations/current/members/${secondMembership.id}`)
      .send({ roleId: await getRoleId(owner.orgId, 'employee') })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(organizationMemberDetailDataSchema).parse(
        secondDemotion.body as unknown,
      ).data.member.role?.key,
    ).toBe('employee');

    const lastOwnerDemotion = await owner.agent
      .patch(`/api/organizations/current/members/${owner.membershipId}`)
      .send({ roleId: await getRoleId(owner.orgId, 'employee') })
      .expect(409);
    expectFailure(lastOwnerDemotion.body, API_ERROR_CODES.LAST_OWNER_PROTECTED);

    const context = await getCurrentContext(owner.agent);
    expect(context.counts.owners).toBe(1);
  });

  it('supports role creation, permission editing, assignment, and safe deletion', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    const member = await registerUser(app, 'grace');
    const memberMembership = await addMembership(owner.orgId, member.userId, 'employee');

    const createResponse = await owner.agent
      .post('/api/organizations/current/roles')
      .send({
        key: 'people-ops',
        name: 'People Operations',
        description: 'Runs people operations.',
        permissions: ['roles.view', 'members.view'],
      })
      .expect(201);
    const created = apiSuccessEnvelopeSchema(organizationRoleDetailDataSchema).parse(
      createResponse.body as unknown,
    ).data.role;
    expect(created.permissions).toEqual(['members.view', 'roles.view']);
    expect(created.memberCount).toBe(0);

    const updateResponse = await owner.agent
      .patch(`/api/organizations/current/roles/${created.id}`)
      .send({
        name: 'People Partner',
        permissions: ['organization.view'],
      })
      .expect(200);
    const updated = apiSuccessEnvelopeSchema(organizationRoleDetailDataSchema).parse(
      updateResponse.body as unknown,
    ).data.role;
    expect(updated.name).toBe('People Partner');
    expect(updated.permissions).toEqual(['organization.view']);

    const assigned = await owner.agent
      .patch(`/api/organizations/current/members/${memberMembership.id}`)
      .send({ roleId: created.id })
      .expect(200);
    expect(
      apiSuccessEnvelopeSchema(organizationMemberDetailDataSchema).parse(assigned.body as unknown)
        .data.member.role?.key,
    ).toBe('people-ops');

    const inUse = await owner.agent
      .delete(`/api/organizations/current/roles/${created.id}`)
      .expect(409);
    expectFailure(inUse.body, API_ERROR_CODES.ROLE_IN_USE);

    await owner.agent
      .patch(`/api/organizations/current/members/${memberMembership.id}`)
      .send({ roleId: await getRoleId(owner.orgId, 'employee') })
      .expect(200);

    const deleted = await owner.agent
      .delete(`/api/organizations/current/roles/${created.id}`)
      .expect(200);
    const deletedData = apiSuccessEnvelopeSchema(roleRemovalDataSchema).parse(
      deleted.body as unknown,
    ).data;
    expect(deletedData.deleted).toBe(true);

    const duplicate = await owner.agent
      .post('/api/organizations/current/roles')
      .send({ key: 'people-ops', name: 'Second People Ops', permissions: [] })
      .expect(201);
    const duplicateRole = apiSuccessEnvelopeSchema(organizationRoleDetailDataSchema).parse(
      duplicate.body as unknown,
    ).data.role;
    const duplicateAgain = await owner.agent
      .post('/api/organizations/current/roles')
      .send({ key: 'people-ops', name: 'Third People Ops', permissions: [] })
      .expect(409);
    expectFailure(duplicateAgain.body, API_ERROR_CODES.ROLE_KEY_IN_USE);

    const reserved = await owner.agent
      .post('/api/organizations/current/roles')
      .send({ key: 'owner', name: 'Another Owner', permissions: [] })
      .expect(409);
    expectFailure(reserved.body, API_ERROR_CODES.SYSTEM_ROLE_PROTECTED);

    const employeeRoleId = await getRoleId(owner.orgId, 'employee');
    const systemDelete = await owner.agent
      .delete(`/api/organizations/current/roles/${employeeRoleId}`)
      .expect(409);
    expectFailure(systemDelete.body, API_ERROR_CODES.SYSTEM_ROLE_PROTECTED);

    await owner.agent.delete(`/api/organizations/current/roles/${duplicateRole.id}`).expect(200);

    const actions = (
      await getDatabase().client.auditLog.findMany({
        where: { organizationId: owner.orgId },
        orderBy: { createdAt: 'asc' },
      })
    ).map((log) => log.action);
    expect(actions).toContain('ROLE_CREATED');
    expect(actions).toContain('ROLE_UPDATED');
    expect(actions).toContain('ROLE_DELETED');
    expect(actions).toContain('MEMBER_ROLE_CHANGED');

    const roleUpdate = await getDatabase().client.auditLog.findFirstOrThrow({
      where: { organizationId: owner.orgId, action: 'ROLE_UPDATED' },
    });
    expect(JSON.stringify(roleUpdate.metadata)).toContain('previousPermissions');
  });

  it('prevents admins from editing or assigning roles more powerful than their own', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    const admin = await registerUser(app, 'grace');
    const employee = await registerUser(app, 'linus');
    await addMembership(owner.orgId, admin.userId, 'admin');
    const employeeMembership = await addMembership(owner.orgId, employee.userId, 'employee');

    const payrollResponse = await owner.agent
      .post('/api/organizations/current/roles')
      .send({
        key: 'payroll-ops',
        name: 'Payroll Operations',
        permissions: ['payroll.manage', 'payroll.view'],
      })
      .expect(201);
    const payrollRole = apiSuccessEnvelopeSchema(organizationRoleDetailDataSchema).parse(
      payrollResponse.body as unknown,
    ).data.role;

    await switchOrganization(admin.agent, owner.orgId);

    const roleEdit = await admin.agent
      .patch(`/api/organizations/current/roles/${payrollRole.id}`)
      .send({ name: 'Renamed Payroll' })
      .expect(403);
    expectFailure(roleEdit.body, API_ERROR_CODES.PERMISSION_ESCALATION);

    const assignment = await admin.agent
      .patch(`/api/organizations/current/members/${employeeMembership.id}`)
      .send({ roleId: payrollRole.id })
      .expect(403);
    expectFailure(assignment.body, API_ERROR_CODES.PERMISSION_ESCALATION);

    const unchanged = await getDatabase().client.membership.findUniqueOrThrow({
      where: { id: employeeMembership.id },
    });
    expect(unchanged.roleId).toBe(await getRoleId(owner.orgId, 'employee'));

    const auditCount = await getDatabase().client.auditLog.count({
      where: { organizationId: owner.orgId },
    });
    expect(auditCount).toBe(1);
  });

  it('switches organizations only for active memberships and persists the choice', async () => {
    const app = buildApp();
    const first = await registerUser(app, 'ada');
    const second = await registerUser(app, 'grace');
    await addMembership(first.orgId, second.userId, 'admin');

    const me = await second.agent.get('/api/auth/me').expect(200);
    const initial = apiSuccessEnvelopeSchema(authSessionDataSchema).parse(me.body as unknown).data;
    expect(initial.memberships).toHaveLength(2);
    expect(initial.activeOrganizationId).toBe(second.orgId);

    const switched = await switchOrganization(second.agent, first.orgId);
    expect(switched.activeOrganizationId).toBe(first.orgId);
    expect((await getCurrentContext(second.agent)).organization.id).toBe(first.orgId);

    const afterSwitch = await second.agent.get('/api/auth/me').expect(200);
    expect(
      apiSuccessEnvelopeSchema(authSessionDataSchema).parse(afterSwitch.body as unknown).data
        .activeOrganizationId,
    ).toBe(first.orgId);

    const switchedBack = await switchOrganization(second.agent, second.orgId);
    expect(switchedBack.activeOrganizationId).toBe(second.orgId);

    const unknown = await second.agent
      .post('/api/auth/organization')
      .send({ organizationId: '8c2f7f4e-11a8-4f4e-86a8-887f6a6c1f0d' })
      .expect(404);
    expectFailure(unknown.body, API_ERROR_CODES.NOT_FOUND);

    const invalid = await second.agent
      .post('/api/auth/organization')
      .send({ organizationId: 'not-a-uuid' })
      .expect(422);
    expectFailure(invalid.body, API_ERROR_CODES.VALIDATION_ERROR);
  });

  it('seeds idempotently and repairs missing default roles for existing organizations', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    const client = getDatabase().client;

    await owner.agent
      .post('/api/organizations/current/roles')
      .send({ key: 'custom-retention', name: 'Custom Retention', permissions: [] })
      .expect(201);

    await seedRbac(client);
    await seedRbac(client);

    const roles = await client.role.findMany({
      where: { organizationId: owner.orgId },
      include: { permissions: true },
    });
    expect(roles).toHaveLength(5);
    expect(roles.map((role) => role.key).sort()).toEqual([
      'admin',
      'custom-retention',
      'employee',
      'hr_manager',
      'owner',
    ]);

    const expectedAssignments = DEFAULT_ROLE_DEFINITIONS.reduce(
      (total, role) => total + role.permissions.length,
      0,
    );
    const systemAssignments = roles
      .filter((role) => role.isSystem)
      .reduce((total, role) => total + role.permissions.length, 0);
    expect(systemAssignments).toBe(expectedAssignments);
    expect(await client.permission.count()).toBe(PERMISSION_KEYS.length);

    await client.role.delete({
      where: {
        organizationId_key: {
          organizationId: owner.orgId,
          key: 'employee',
        },
      },
    });

    await seedRbac(client);

    const repaired = await client.role.findMany({
      where: { organizationId: owner.orgId },
      include: { permissions: true },
    });
    expect(repaired).toHaveLength(5);
    expect(repaired.find((role) => role.key === 'employee')?.permissions).toHaveLength(6);
    const repairedAssignments = repaired
      .filter((role) => role.isSystem)
      .reduce((total, role) => total + role.permissions.length, 0);
    expect(repairedAssignments).toBe(expectedAssignments);
  });

  it('validates identifiers and payloads consistently', async () => {
    const app = buildApp();
    const anonymous = await request(app).get('/api/organizations/current').expect(401);
    expectFailure(anonymous.body, API_ERROR_CODES.UNAUTHENTICATED);

    const owner = await registerUser(app, 'ada');

    const emptyUpdate = await owner.agent.patch('/api/organizations/current').send({}).expect(422);
    expectFailure(emptyUpdate.body, API_ERROR_CODES.VALIDATION_ERROR);

    const badRoleBody = await owner.agent
      .patch(`/api/organizations/current/members/${owner.membershipId}`)
      .send({ roleId: 'not-a-uuid' })
      .expect(422);
    expectFailure(badRoleBody.body, API_ERROR_CODES.VALIDATION_ERROR);

    await owner.agent.get('/api/organizations/current/members/not-a-uuid').expect(422);
    await owner.agent.get('/api/organizations/current/roles/not-a-uuid').expect(422);

    const badPermission = await owner.agent
      .post('/api/organizations/current/roles')
      .send({ key: 'bad-permission', name: 'Bad Permission', permissions: ['root.everything'] })
      .expect(422);
    expectFailure(badPermission.body, API_ERROR_CODES.VALIDATION_ERROR);

    const badSwitch = await owner.agent.post('/api/auth/organization').send({}).expect(422);
    expectFailure(badSwitch.body, API_ERROR_CODES.VALIDATION_ERROR);
  });

  it('returns 403 when a session has no active organization', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');

    await getDatabase().client.membership.delete({ where: { id: owner.membershipId } });

    const me = await owner.agent.get('/api/auth/me').expect(200);
    const meData = apiSuccessEnvelopeSchema(authSessionDataSchema).parse(me.body as unknown).data;
    expect(meData.memberships).toHaveLength(0);
    expect(meData.activeOrganizationId).toBeNull();

    const current = await owner.agent.get('/api/organizations/current').expect(403);
    expectFailure(current.body, API_ERROR_CODES.FORBIDDEN);
  });

  it('returns organization member and role lists with permission-aware projections', async () => {
    const app = buildApp();
    const owner = await registerUser(app, 'ada');
    const member = await registerUser(app, 'grace');
    await addMembership(owner.orgId, member.userId, 'employee');

    const membersResponse = await owner.agent.get('/api/organizations/current/members').expect(200);
    const members = apiSuccessEnvelopeSchema(organizationMemberListDataSchema).parse(
      membersResponse.body as unknown,
    ).data.members;
    expect(members).toHaveLength(2);
    expect(members[0]?.role?.key).toBe('owner');
    expect(members[0]?.role?.permissions).toEqual([...PERMISSION_KEYS]);
    expect(members[1]?.role?.key).toBe('employee');
    expect(JSON.stringify(members)).not.toContain('passwordHash');

    const rolesResponse = await owner.agent.get('/api/organizations/current/roles').expect(200);
    const roles = apiSuccessEnvelopeSchema(organizationRoleListDataSchema).parse(
      rolesResponse.body as unknown,
    ).data.roles;
    expect(roles).toHaveLength(4);
    expect(roles.find((role) => role.key === 'owner')?.memberCount).toBe(1);
    expect(roles.find((role) => role.key === 'employee')?.memberCount).toBe(1);
  });
});
