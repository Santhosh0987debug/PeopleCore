import {
  API_SERVICE_NAME,
  apiFailureEnvelopeSchema,
  apiSuccessEnvelopeSchema,
  healthDataSchema,
  readinessDataSchema,
  readinessUnavailableDetailsSchema,
} from '@peoplecore/shared';
import { Router } from 'express';
import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp, type CreateAppOptions } from '../src/app.js';
import type { AuthRouterOptions } from '../src/routes/auth.js';

const logger = pino({ level: 'silent' });

const unusedAuthOptions: AuthRouterOptions = {
  authService: {
    register: () => Promise.reject(new Error('Auth is not configured in this test.')),
    login: () => Promise.reject(new Error('Auth is not configured in this test.')),
    logout: () => Promise.resolve(),
  },
  sessionService: {
    authenticate: () => Promise.resolve(null),
    setActiveOrganization: () => Promise.resolve(null),
  },
  secureCookies: false,
  loginRateLimit: {
    windowMs: 60_000,
    max: 10,
  },
};

function buildApp(
  overrides: {
    checkDatabase?: () => Promise<void>;
    readinessTimeoutMs?: number;
  } = {},
) {
  const options: CreateAppOptions = {
    logger,
    corsOrigins: ['http://localhost:5173'],
    checkDatabase: async () => {},
    readinessTimeoutMs: 200,
    serviceVersion: '0.1.0-test',
    auth: unusedAuthOptions,
    organizations: Router(),
    ...overrides,
  };

  return createApp(options);
}

describe('GET /api/health', () => {
  it('returns a liveness payload and a request id', async () => {
    const response = await request(buildApp())
      .get('/api/health')
      .set('Origin', 'http://localhost:5173')
      .expect(200);

    expect(response.headers['x-request-id']).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(response.headers['cache-control']).toBe('no-store');

    const body: unknown = response.body;
    const parsed = apiSuccessEnvelopeSchema(healthDataSchema).safeParse(body);

    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      throw new Error('Health response did not match the shared contract.');
    }

    expect(parsed.data.data.service).toBe(API_SERVICE_NAME);
    expect(parsed.data.data.version).toBe('0.1.0-test');
    expect(parsed.data.data.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(parsed.data.meta.requestId).toBe(response.headers['x-request-id']);
  });

  it('echoes a valid caller-supplied request id', async () => {
    const response = await request(buildApp())
      .get('/api/health')
      .set('x-request-id', 'caller-request-123')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('caller-request-123');
  });
});

describe('GET /api/ready', () => {
  it('reports readiness when the database check succeeds', async () => {
    const checkDatabase = vi.fn(async () => {});
    const response = await request(buildApp({ checkDatabase })).get('/api/ready').expect(200);

    const parsed = apiSuccessEnvelopeSchema(readinessDataSchema).safeParse(
      response.body as unknown,
    );

    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      throw new Error('Readiness response did not match the shared contract.');
    }

    expect(parsed.data.data.status).toBe('ready');
    expect(parsed.data.data.checks.database.status).toBe('up');
    expect(parsed.data.data.checks.database.latencyMs).toBeGreaterThanOrEqual(0);
    expect(checkDatabase).toHaveBeenCalledOnce();
  });

  it('returns 503 with typed details when the database is unavailable', async () => {
    const checkDatabase = vi.fn(() => {
      throw new Error('connection refused');
    });

    const response = await request(buildApp({ checkDatabase })).get('/api/ready').expect(503);
    const parsed = apiFailureEnvelopeSchema.safeParse(response.body as unknown);

    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      throw new Error('Readiness failure did not match the shared contract.');
    }

    expect(parsed.data.error.code).toBe('SERVICE_NOT_READY');
    const details = readinessUnavailableDetailsSchema.parse(parsed.data.error.details);
    expect(details.checks.database.status).toBe('down');
  });

  it('times out a hanging database check', async () => {
    const checkDatabase = () => new Promise<void>(() => {});
    await request(buildApp({ checkDatabase, readinessTimeoutMs: 20 }))
      .get('/api/ready')
      .expect(503);
  });
});

describe('API error handling', () => {
  it('returns the shared error envelope for unknown routes', async () => {
    const response = await request(buildApp()).get('/api/unknown').expect(404);
    const parsed = apiFailureEnvelopeSchema.safeParse(response.body as unknown);

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.error.code).toBe('NOT_FOUND');
      expect(parsed.data.meta.requestId).toBe(response.headers['x-request-id']);
    }
  });

  it('returns 400 for malformed JSON bodies', async () => {
    const response = await request(buildApp())
      .post('/api/unknown')
      .set('Content-Type', 'application/json')
      .send('{"unfinished":')
      .expect(400);

    const parsed = apiFailureEnvelopeSchema.safeParse(response.body as unknown);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.error.code).toBe('BAD_REQUEST');
    }
  });
});
