import { describe, expect, it } from 'vitest';
import {
  API_SERVICE_NAME,
  apiFailureEnvelopeSchema,
  apiSuccessEnvelopeSchema,
  createFailureEnvelope,
  createSuccessEnvelope,
  emailSchema,
  healthDataSchema,
  organizationCreateInputSchema,
  readinessUnavailableDetailsSchema,
  slugSchema,
  validateInput,
} from '../src/index.js';

describe('shared validation primitives', () => {
  it('normalizes email addresses', () => {
    expect(emailSchema.parse('  PERSON@Example.COM ')).toBe('person@example.com');
  });

  it('normalizes and validates organization slugs', () => {
    expect(slugSchema.parse('  Acme-HR ')).toBe('acme-hr');
    expect(slugSchema.safeParse('Acme HR').success).toBe(false);
  });

  it('reports validation issues with stable paths', () => {
    const result = validateInput(organizationCreateInputSchema, {
      name: 'A',
      slug: 'Acme HR',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues.map((issue) => issue.path.join('.'))).toEqual(['name', 'slug']);
    }
  });
});

describe('shared API contracts', () => {
  it('builds and parses a health success envelope', () => {
    const timestamp = new Date().toISOString();
    const envelope = createSuccessEnvelope(
      {
        status: 'ok' as const,
        service: API_SERVICE_NAME,
        version: '0.1.0',
        uptimeSeconds: 12.5,
        timestamp,
      },
      { requestId: 'request-test-123', timestamp },
    );

    const result = apiSuccessEnvelopeSchema(healthDataSchema).safeParse(envelope);
    expect(result.success).toBe(true);
  });

  it('builds and parses a failure envelope with readiness details', () => {
    const timestamp = new Date().toISOString();
    const details = {
      status: 'not_ready' as const,
      checks: {
        database: {
          status: 'down' as const,
          latencyMs: 2501,
        },
      },
    };

    const envelope = createFailureEnvelope(
      {
        code: 'SERVICE_NOT_READY',
        message: 'The API is not ready to serve traffic.',
        details,
      },
      { requestId: 'request-test-456', timestamp },
    );

    const result = apiFailureEnvelopeSchema.safeParse(envelope);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(readinessUnavailableDetailsSchema.parse(result.data.error.details).status).toBe(
        'not_ready',
      );
    }
  });
});
