import {
  API_ERROR_CODES,
  apiFailureEnvelopeSchema,
  apiSuccessEnvelopeSchema,
  authSessionDataSchema,
  logoutDataSchema,
  type RegisterInput,
} from '@peoplecore/shared';
import { verify } from '@node-rs/argon2';
import { Router } from 'express';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthModule } from '../src/auth/index.js';
import { hashSessionToken, SESSION_COOKIE_NAME } from '../src/auth/tokens.js';
import { createDatabase, type Database } from '../src/db/database.js';
import type { AuthRouterOptions } from '../src/routes/auth.js';

const logger = pino({ level: 'silent' });
const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

const registerPayload: RegisterInput = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  organizationName: 'Northwind People',
  organizationSlug: 'northwind-people',
  password: 'correct horse battery staple',
  confirmPassword: 'correct horse battery staple',
};

const describeWithDatabase = databaseUrl ? describe : describe.skip;

interface BuildAppOptions {
  now?: () => Date;
  sessionTtlMs?: number;
  sessionRotationMs?: number;
  secureCookies?: boolean;
  loginRateLimit?: {
    max?: number;
    windowMs?: number;
    now?: () => number;
  };
}

let database: Database | null = null;

function getDatabase(): Database {
  if (!database) {
    throw new Error('The test database has not been initialized.');
  }

  return database;
}

function buildApp(overrides: BuildAppOptions = {}) {
  const now = overrides.now ?? (() => new Date());
  const authModule = createAuthModule({
    client: getDatabase().client,
    sessionTtlMs: overrides.sessionTtlMs ?? 60 * 60 * 1000,
    sessionRotationMs: overrides.sessionRotationMs ?? 12 * 60 * 60 * 1000,
    now,
  });

  const auth: AuthRouterOptions = {
    authService: authModule.authService,
    sessionService: authModule.sessionService,
    secureCookies: overrides.secureCookies ?? false,
    loginRateLimit: {
      windowMs: overrides.loginRateLimit?.windowMs ?? 60_000,
      max: overrides.loginRateLimit?.max ?? 50,
      ...(overrides.loginRateLimit?.now ? { now: overrides.loginRateLimit.now } : {}),
    },
  };

  return createApp({
    logger,
    corsOrigins: ['http://localhost:5173'],
    checkDatabase: async () => {},
    readinessTimeoutMs: 200,
    serviceVersion: '0.1.0-test',
    auth,
    organizations: Router(),
  });
}

function getSetCookies(headers: Record<string, string | string[] | undefined>): string[] {
  const raw = headers['set-cookie'];
  if (Array.isArray(raw)) {
    return raw;
  }
  return raw ? [raw] : [];
}

function findSessionCookie(headers: Record<string, string | string[] | undefined>): string {
  const cookie = getSetCookies(headers).find((value) =>
    value.startsWith(`${SESSION_COOKIE_NAME}=`),
  );

  if (!cookie) {
    throw new Error('The response did not set a session cookie.');
  }

  return cookie;
}

function cookieToken(cookie: string): string {
  const value = cookie.split(';', 1)[0]?.split('=')[1];
  if (!value) {
    throw new Error('The session cookie did not contain a token.');
  }
  return value;
}

function cookieHeader(token: string): string {
  return `${SESSION_COOKIE_NAME}=${token}`;
}

function register(app: ReturnType<typeof buildApp>, payload = registerPayload) {
  return request(app).post('/api/auth/register').send(payload);
}

describeWithDatabase('authentication API', () => {
  beforeAll(() => {
    database = createDatabase({
      connectionString: databaseUrl ?? '',
      poolMax: 3,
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
    await client.session.deleteMany();
    await client.membership.deleteMany();
    await client.role.deleteMany();
    await client.organization.deleteMany();
    await client.user.deleteMany();
  });

  it('registers a user, organization, owner membership, and hashed credentials', async () => {
    const app = buildApp();
    const response = await register(app).expect(201);
    const body: unknown = response.body;
    const parsed = apiSuccessEnvelopeSchema(authSessionDataSchema).safeParse(body);

    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      throw new Error('Registration did not match the shared auth contract.');
    }

    expect(parsed.data.data.user.email).toBe('ada@example.com');
    expect(parsed.data.data.memberships).toHaveLength(1);
    expect(parsed.data.data.memberships[0]?.status).toBe('ACTIVE');
    expect(parsed.data.data.memberships[0]?.role?.key).toBe('owner');
    expect(parsed.data.data.memberships[0]?.organization.slug).toBe('northwind-people');
    expect(parsed.data.data.activeOrganizationId).toBe(
      parsed.data.data.memberships[0]?.organization.id,
    );

    const setCookie = findSessionCookie(response.headers);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Path=\//i);
    expect(setCookie).toMatch(/Max-Age=/i);
    expect(setCookie).not.toMatch(/;\s*Secure/i);

    const token = cookieToken(setCookie);
    expect(JSON.stringify(body)).not.toContain(token);
    expect(JSON.stringify(body)).not.toContain('passwordHash');
    expect(JSON.stringify(body)).not.toContain('tokenHash');

    const client = getDatabase().client;
    const user = await client.user.findUniqueOrThrow({
      where: { email: 'ada@example.com' },
    });

    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.passwordHash).not.toContain(registerPayload.password);
    await expect(verify(user.passwordHash, registerPayload.password)).resolves.toBe(true);
    await expect(verify(user.passwordHash, 'not-the-password')).resolves.toBe(false);

    const session = await client.session.findUniqueOrThrow({
      where: { tokenHash: hashSessionToken(token) },
    });
    expect(session.userId).toBe(user.id);
    expect(session.tokenHash).not.toBe(token);
    expect(session.revokedAt).toBeNull();
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now());

    const organizations = await client.organization.findMany();
    expect(organizations).toHaveLength(1);
    expect(organizations[0]?.name).toBe('Northwind People');

    const membership = await client.membership.findFirstOrThrow({
      include: { role: true, organization: true },
    });
    expect(membership.userId).toBe(user.id);
    expect(membership.organizationId).toBe(organizations[0]?.id);
    expect(membership.role?.key).toBe('owner');
    expect(membership.role?.isSystem).toBe(true);
    expect(membership.status).toBe('ACTIVE');
    expect(membership.joinedAt).not.toBeNull();
  });

  it('marks the session cookie Secure when configured for production', async () => {
    const response = await register(buildApp({ secureCookies: true })).expect(201);
    expect(findSessionCookie(response.headers)).toMatch(/;\s*Secure/i);
  });

  it('rejects duplicate email addresses without creating another organization', async () => {
    const app = buildApp();
    await register(app).expect(201);

    const response = await register(app, {
      ...registerPayload,
      email: 'ada@example.com',
      organizationSlug: 'another-org',
    }).expect(409);

    const parsed = apiFailureEnvelopeSchema.safeParse(response.body as unknown);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.error.code).toBe(API_ERROR_CODES.EMAIL_IN_USE);
    }

    const client = getDatabase().client;
    await expect(client.user.count()).resolves.toBe(1);
    await expect(client.organization.count()).resolves.toBe(1);
  });

  it('rejects duplicate organization slugs without creating another user', async () => {
    const app = buildApp();
    await register(app).expect(201);

    const response = await register(app, {
      ...registerPayload,
      email: 'grace@example.com',
      firstName: 'Grace',
      lastName: 'Hopper',
    }).expect(409);

    const parsed = apiFailureEnvelopeSchema.safeParse(response.body as unknown);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.error.code).toBe(API_ERROR_CODES.ORGANIZATION_SLUG_IN_USE);
    }

    const client = getDatabase().client;
    await expect(client.user.count()).resolves.toBe(1);
    await expect(client.organization.count()).resolves.toBe(1);
  });

  it('logs in with valid credentials and creates a fresh session', async () => {
    const app = buildApp();
    const registration = await register(app).expect(201);
    const registrationToken = cookieToken(findSessionCookie(registration.headers));

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ADA@example.com', password: registerPayload.password })
      .expect(200);

    const parsed = apiSuccessEnvelopeSchema(authSessionDataSchema).safeParse(
      response.body as unknown,
    );
    expect(parsed.success).toBe(true);

    const loginToken = cookieToken(findSessionCookie(response.headers));
    expect(loginToken).not.toBe(registrationToken);
    await expect(getDatabase().client.session.count()).resolves.toBe(2);
  });

  it('returns the same generic response for an unknown email and a wrong password', async () => {
    const app = buildApp();
    await register(app).expect(201);

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: 'this is not the password' })
      .expect(401);

    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: registerPayload.password })
      .expect(401);

    const wrongParsed = apiFailureEnvelopeSchema.parse(wrongPassword.body as unknown);
    const unknownParsed = apiFailureEnvelopeSchema.parse(unknownEmail.body as unknown);

    expect(wrongParsed.error.code).toBe(API_ERROR_CODES.INVALID_CREDENTIALS);
    expect(unknownParsed.error.code).toBe(API_ERROR_CODES.INVALID_CREDENTIALS);
    expect(wrongParsed.error.message).toBe(unknownParsed.error.message);
    expect(wrongParsed.error.message).toBe('Invalid email or password.');
    await expect(getDatabase().client.session.count()).resolves.toBe(1);
  });

  it('rejects unauthenticated and invalid session cookies', async () => {
    const app = buildApp();

    const missing = await request(app).get('/api/auth/me').expect(401);
    const missingParsed = apiFailureEnvelopeSchema.parse(missing.body as unknown);
    expect(missingParsed.error.code).toBe(API_ERROR_CODES.UNAUTHENTICATED);

    const invalid = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookieHeader('a'.repeat(43)))
      .expect(401);
    expect(findSessionCookie(invalid.headers)).toMatch(
      new RegExp(`^${SESSION_COOKIE_NAME}=;`, 'i'),
    );
  });

  it('returns the authenticated user and active membership data', async () => {
    const app = buildApp();
    const agent = request.agent(app);
    const registration = await agent.post('/api/auth/register').send(registerPayload).expect(201);

    const response = await agent.get('/api/auth/me').expect(200);
    const parsed = apiSuccessEnvelopeSchema(authSessionDataSchema).parse(response.body as unknown);

    const registrationData = apiSuccessEnvelopeSchema(authSessionDataSchema).parse(
      registration.body as unknown,
    );

    expect(parsed.data.user.id).toBe(registrationData.data.user.id);
    expect(parsed.data.memberships).toHaveLength(1);
    expect(parsed.data.memberships[0]?.organization.name).toBe('Northwind People');
    expect(parsed.data.activeOrganizationId).toBe(registrationData.data.activeOrganizationId);
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    expect(JSON.stringify(response.body)).not.toContain('tokenHash');
  });

  it('invalidates the session on logout', async () => {
    const app = buildApp();
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send(registerPayload).expect(201);

    const logout = await agent.post('/api/auth/logout').expect(200);
    const parsed = apiSuccessEnvelopeSchema(logoutDataSchema).parse(logout.body as unknown);
    expect(parsed.data.signedOut).toBe(true);

    await agent.get('/api/auth/me').expect(401);

    const client = getDatabase().client;
    const sessions = await client.session.findMany();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.revokedAt).not.toBeNull();
  });

  it('honors session expiry', async () => {
    let currentTime = new Date('2026-01-01T00:00:00.000Z');
    const app = buildApp({
      now: () => currentTime,
      sessionTtlMs: 60_000,
    });
    const agent = request.agent(app);

    await agent.post('/api/auth/register').send(registerPayload).expect(201);
    await agent.get('/api/auth/me').expect(200);

    currentTime = new Date(currentTime.getTime() + 61_000);
    await agent.get('/api/auth/me').expect(401);
  });

  it('rejects a session revoked directly in the database', async () => {
    const app = buildApp();
    const registration = await register(app).expect(201);
    const token = cookieToken(findSessionCookie(registration.headers));

    const client = getDatabase().client;
    const session = await client.session.findUniqueOrThrow({
      where: { tokenHash: hashSessionToken(token) },
    });
    await client.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    await request(app).get('/api/auth/me').set('Cookie', cookieHeader(token)).expect(401);
  });

  it('rotates the session token and rejects the previous token', async () => {
    let currentTime = new Date('2026-01-01T00:00:00.000Z');
    const app = buildApp({
      now: () => currentTime,
      sessionRotationMs: 60_000,
    });
    const registration = await register(app).expect(201);
    const firstToken = cookieToken(findSessionCookie(registration.headers));
    currentTime = new Date(currentTime.getTime() + 61_000);

    const firstMe = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookieHeader(firstToken))
      .expect(200);
    const secondToken = cookieToken(findSessionCookie(firstMe.headers));
    expect(secondToken).not.toBe(firstToken);

    await request(app).get('/api/auth/me').set('Cookie', cookieHeader(firstToken)).expect(401);

    await request(app).get('/api/auth/me').set('Cookie', cookieHeader(secondToken)).expect(200);

    const sessions = await getDatabase().client.session.findMany();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.tokenHash).toBe(hashSessionToken(secondToken));
  });

  it('persists sessions across application instances', async () => {
    const firstApp = buildApp();
    const registration = await register(firstApp).expect(201);
    const token = cookieToken(findSessionCookie(registration.headers));

    const secondApp = buildApp();
    await request(secondApp).get('/api/auth/me').set('Cookie', cookieHeader(token)).expect(200);
  });

  it('rate limits repeated login attempts', async () => {
    const app = buildApp({
      loginRateLimit: {
        max: 2,
        windowMs: 60_000,
        now: () => 1_000,
      },
    });

    const attempt = () =>
      request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'not-a-real-password' });

    await attempt().expect(401);
    await attempt().expect(401);
    const limited = await attempt().expect(429);

    const parsed = apiFailureEnvelopeSchema.parse(limited.body as unknown);
    expect(parsed.error.code).toBe(API_ERROR_CODES.RATE_LIMITED);
    expect(limited.headers['retry-after']).toBe('60');
  });

  it('validates registration and login payloads', async () => {
    const app = buildApp();

    const weakPassword = await request(app)
      .post('/api/auth/register')
      .send({ ...registerPayload, password: 'short', confirmPassword: 'short' })
      .expect(422);
    const weakParsed = apiFailureEnvelopeSchema.parse(weakPassword.body as unknown);
    expect(weakParsed.error.code).toBe(API_ERROR_CODES.VALIDATION_ERROR);

    const mismatch = await request(app)
      .post('/api/auth/register')
      .send({ ...registerPayload, confirmPassword: 'something else entirely' })
      .expect(422);
    const mismatchParsed = apiFailureEnvelopeSchema.parse(mismatch.body as unknown);
    expect(mismatchParsed.error.code).toBe(API_ERROR_CODES.VALIDATION_ERROR);
  });
});
