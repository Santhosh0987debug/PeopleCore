import { z } from 'zod';

export const uuidSchema = z.uuid();

export const isoDateTimeSchema = z.iso.datetime({ offset: true });

export const isoDateSchema = z.iso.date();

/**
 * IANA time-zone identifier. Validation uses the runtime's Intl implementation
 * so both the browser and the API reject unknown zones before persistence.
 */
export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export const timeZoneSchema = z
  .string()
  .trim()
  .min(1, { error: 'Select a time zone.' })
  .max(64, { error: 'Use 64 characters or fewer.' })
  .refine(isValidTimeZone, { error: 'Select a valid IANA time zone.' });

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    error: 'Use lowercase letters, numbers, and single hyphens.',
  });

export const roleKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, {
    error: 'Use lowercase letters, numbers, hyphens, or underscores.',
  });

/**
 * Stable short codes for organization structure records such as departments and
 * job titles. Codes are normalized to upper case so uniqueness is effectively
 * case-insensitive within an organization.
 */
export const entityCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(
    z
      .string()
      .min(1, { error: 'Enter a code.' })
      .max(24, { error: 'Use 24 characters or fewer.' })
      .regex(/^[A-Z0-9][A-Z0-9_-]*$/, {
        error: 'Use letters, numbers, hyphens, or underscores.',
      }),
  );

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address.' }));

export function boundedStringSchema(maxLength: number, minLength = 1) {
  return z.string().trim().min(minLength).max(maxLength);
}
