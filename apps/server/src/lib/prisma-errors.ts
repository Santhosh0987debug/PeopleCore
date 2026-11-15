/**
 * Prisma 7 with the `pg` driver adapter reports unique constraint violations
 * with the constraint name nested under `meta.driverAdapterError` instead of the
 * legacy `meta.target` field. Both shapes are understood here so callers can
 * map a violation to a stable API error code.
 */
export function uniqueConstraintTarget(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const candidate = error as {
    code?: unknown;
    meta?: {
      target?: unknown;
      driverAdapterError?: {
        cause?: {
          constraint?: { index?: unknown; fields?: unknown };
          originalMessage?: unknown;
        };
      };
    };
  };

  if (candidate.code !== 'P2002') {
    return null;
  }

  const target = candidate.meta?.target;
  if (Array.isArray(target)) {
    return target.join(',');
  }
  if (typeof target === 'string') {
    return target;
  }

  const cause = candidate.meta?.driverAdapterError?.cause;
  const fields = cause?.constraint?.fields;
  if (Array.isArray(fields)) {
    return fields.join(',');
  }

  const parts = [cause?.constraint?.index, cause?.originalMessage].filter(
    (value): value is string => typeof value === 'string',
  );

  return parts.length > 0 ? parts.join(' ') : '';
}
