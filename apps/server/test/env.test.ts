import { describe, expect, it } from 'vitest';
import { EnvironmentValidationError, parseEnvironment } from '../src/config/env.js';

const validEnvironment = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://peoplecore:local@localhost:5432/peoplecore?schema=public',
};

describe('environment validation', () => {
  it('applies safe defaults', () => {
    const config = parseEnvironment(validEnvironment);

    expect(config.nodeEnv).toBe('test');
    expect(config.host).toBe('0.0.0.0');
    expect(config.port).toBe(4000);
    expect(config.corsOrigins).toEqual(['http://localhost:5173']);
    expect(config.logLevel).toBe('info');
    expect(config.databasePoolMax).toBe(10);
    expect(config.serviceVersion).toBe('0.1.0');
  });

  it('coerces numbers and parses multiple CORS origins', () => {
    const config = parseEnvironment({
      ...validEnvironment,
      PORT: '4100',
      READINESS_TIMEOUT_MS: '1200',
      CORS_ORIGIN: 'http://localhost:5173, https://app.example.com',
    });

    expect(config.port).toBe(4100);
    expect(config.readinessTimeoutMs).toBe(1200);
    expect(config.corsOrigins).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('rejects missing or non-PostgreSQL database URLs without echoing credentials', () => {
    expect(() => parseEnvironment({ NODE_ENV: 'test' })).toThrowError(EnvironmentValidationError);

    let message = '';
    try {
      parseEnvironment({
        ...validEnvironment,
        DATABASE_URL: 'mysql://user:private-password@localhost/database',
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('private-password');
  });

  it('rejects invalid ports', () => {
    expect(() => parseEnvironment({ ...validEnvironment, PORT: '70000' })).toThrowError(
      EnvironmentValidationError,
    );
  });
});
