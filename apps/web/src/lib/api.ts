import type { HealthData, ReadinessData, ReadinessUnavailableDetails } from '@peoplecore/shared';
import {
  apiFailureEnvelopeSchema,
  apiSuccessEnvelopeSchema,
  healthDataSchema,
  readinessDataSchema,
  readinessUnavailableDetailsSchema,
} from '@peoplecore/shared';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export class ApiRequestError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
  }
}

export interface ReadinessResult {
  readiness: ReadinessData | null;
  details: ReadinessUnavailableDetails | null;
  message: string | null;
}

export interface SystemSnapshot {
  health: HealthData;
  readiness: ReadinessData | null;
  readinessDetails: ReadinessUnavailableDetails | null;
  readinessMessage: string | null;
  checkedAt: Date;
}

function endpoint(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ApiRequestError('The API returned an unreadable response.', response.status);
  }
}

function getFailureMessage(body: unknown, status: number): string {
  const parsed = apiFailureEnvelopeSchema.safeParse(body);
  return parsed.success ? parsed.data.error.message : `The API responded with HTTP ${status}.`;
}

async function fetchHealth(signal?: AbortSignal): Promise<HealthData> {
  const response = await fetch(endpoint('/api/health'), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: signal ?? null,
  });
  const body = await readJson(response);

  if (!response.ok) {
    throw new ApiRequestError(getFailureMessage(body, response.status), response.status);
  }

  const parsed = apiSuccessEnvelopeSchema(healthDataSchema).safeParse(body);
  if (!parsed.success) {
    throw new ApiRequestError(
      'The health response did not match the shared API contract.',
      response.status,
    );
  }

  return parsed.data.data;
}

async function fetchReadiness(signal?: AbortSignal): Promise<ReadinessResult> {
  let response: Response;

  try {
    response = await fetch(endpoint('/api/ready'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: signal ?? null,
    });
  } catch {
    return {
      readiness: null,
      details: null,
      message: 'The readiness endpoint is unreachable.',
    };
  }

  const body = await readJson(response);

  if (response.ok) {
    const parsed = apiSuccessEnvelopeSchema(readinessDataSchema).safeParse(body);
    if (parsed.success) {
      return {
        readiness: parsed.data.data,
        details: null,
        message: null,
      };
    }

    return {
      readiness: null,
      details: null,
      message: 'The readiness response did not match the shared API contract.',
    };
  }

  if (response.status === 503) {
    const parsed = apiFailureEnvelopeSchema.safeParse(body);
    if (parsed.success) {
      const details = readinessUnavailableDetailsSchema.safeParse(parsed.data.error.details);
      return {
        readiness: null,
        details: details.success ? details.data : null,
        message: parsed.data.error.message,
      };
    }
  }

  return {
    readiness: null,
    details: null,
    message: getFailureMessage(body, response.status),
  };
}

export async function fetchSystemSnapshot(signal?: AbortSignal): Promise<SystemSnapshot> {
  const health = await fetchHealth(signal);
  const readiness = await fetchReadiness(signal);

  return {
    health,
    readiness: readiness.readiness,
    readinessDetails: readiness.details,
    readinessMessage: readiness.message,
    checkedAt: new Date(),
  };
}
