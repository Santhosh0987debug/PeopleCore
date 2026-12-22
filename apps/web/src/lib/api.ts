import type {
  ApiFieldIssue,
  HealthData,
  ReadinessData,
  ReadinessUnavailableDetails,
} from '@peoplecore/shared';
import {
  apiFailureEnvelopeSchema,
  apiFieldIssueSchema,
  apiSuccessEnvelopeSchema,
  healthDataSchema,
  readinessDataSchema,
  readinessUnavailableDetailsSchema,
} from '@peoplecore/shared';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

interface ApiRequestErrorOptions {
  code?: string;
  issues?: ApiFieldIssue[];
}

export class ApiRequestError extends Error {
  readonly status: number | undefined;
  readonly code: string | undefined;
  readonly issues: ApiFieldIssue[];

  constructor(message: string, status?: number, options: ApiRequestErrorOptions = {}) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = options.code;
    this.issues = options.issues ?? [];
  }
}

interface ResponseSchema<T> {
  safeParse: (input: unknown) => { success: true; data: T } | { success: false };
}

interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

function readFieldIssues(details: unknown): ApiFieldIssue[] {
  if (typeof details !== 'object' || details === null) {
    return [];
  }

  const raw = (details as { issues?: unknown }).issues;
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.flatMap((issue) => {
    const parsed = apiFieldIssueSchema.safeParse(issue);
    return parsed.success ? [parsed.data] : [];
  });
}

function toApiError(body: unknown, status: number): ApiRequestError {
  const parsed = apiFailureEnvelopeSchema.safeParse(body);

  if (!parsed.success) {
    return new ApiRequestError(`The API responded with HTTP ${status}.`, status);
  }

  return new ApiRequestError(parsed.data.error.message, status, {
    code: parsed.data.error.code,
    issues: readFieldIssues(parsed.data.error.details),
  });
}

export async function apiRequest<T>(
  path: string,
  dataSchema: ResponseSchema<T>,
  options: ApiRequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const requestInit: RequestInit = {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers,
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    requestInit.body = JSON.stringify(options.body);
  }

  if (options.signal) {
    requestInit.signal = options.signal;
  }

  const response = await fetch(endpoint(path), requestInit);
  const body = await readJson(response);

  if (!response.ok) {
    throw toApiError(body, response.status);
  }

  const envelope = body as { success?: unknown; data?: unknown };
  if (envelope.success !== true) {
    throw new ApiRequestError(
      'The API response did not match the shared success envelope.',
      response.status,
    );
  }

  const parsed = dataSchema.safeParse(envelope.data);
  if (!parsed.success) {
    throw new ApiRequestError(
      'The API response did not match the shared response contract.',
      response.status,
    );
  }

  return parsed.data;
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

export function apiUrl(path: string): string {
  return endpoint(path);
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
