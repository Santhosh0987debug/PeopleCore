/**
 * Time-zone-aware attendance helpers.
 *
 * Attendance dates are calendar dates in the owning organization's time zone,
 * while every stored instant is UTC. These helpers deliberately use `Intl`
 * rather than the host machine's local time zone so behaviour is identical in
 * every deployment and in tests.
 */

export interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function zonedFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);

  if (cached) {
    return cached;
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  formatterCache.set(timeZone, formatter);
  return formatter;
}

export function zonedDateTimeParts(date: Date, timeZone: string): ZonedDateTimeParts {
  const parts = zonedFormatter(timeZone).formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, part.value]));

  return {
    year: Number(values.get('year')),
    month: Number(values.get('month')),
    day: Number(values.get('day')),
    hour: Number(values.get('hour')),
    minute: Number(values.get('minute')),
    second: Number(values.get('second')),
  };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Calendar date (`YYYY-MM-DD`) of an instant in the supplied IANA zone. */
export function isoDateInTimeZone(date: Date, timeZone: string): string {
  const parts = zonedDateTimeParts(date, timeZone);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

/** Minutes elapsed since local midnight for an instant in the supplied zone. */
export function localMinutesInTimeZone(date: Date, timeZone: string): number {
  const parts = zonedDateTimeParts(date, timeZone);
  return parts.hour * 60 + parts.minute;
}

/** Parse a calendar date into a UTC-midnight `Date` suitable for Prisma `@db.Date`. */
export function parseIsoDateUtc(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

/** Format a Prisma `@db.Date` value without applying the machine time zone. */
export function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Whole-day difference between two calendar dates; positive when `to` is later. */
export function daysBetweenIsoDates(from: string, to: string): number {
  const fromMs = parseIsoDateUtc(from).getTime();
  const toMs = parseIsoDateUtc(to).getTime();
  return Math.round((toMs - fromMs) / 86_400_000);
}

/** ISO weekday (Sunday = 0) for a calendar date, independent of the host zone. */
export function weekdayForIsoDate(isoDate: string): number {
  // Noon UTC avoids any date rollover while reading the weekday.
  return new Date(`${isoDate}T12:00:00.000Z`).getUTCDay();
}

function offsetMilliseconds(date: Date, timeZone: string): number {
  const parts = zonedDateTimeParts(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );

  return asUtc - date.getTime();
}

/**
 * Convert a wall-clock date and time in an IANA zone into a UTC instant.
 *
 * Ambiguous fall-back times resolve to the first occurrence. Times inside a
 * spring-forward gap are shifted forward by the size of the gap, matching the
 * behaviour of `Temporal.ZonedDateTime`'s `compatible` disambiguation mode.
 */
export function zonedTimeToUtc(isoDate: string, clockTime: string, timeZone: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  const [hour, minute] = clockTime.split(':').map(Number);

  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined
  ) {
    throw new Error('Invalid ISO date or clock time.');
  }

  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let utc = naiveUtc - offsetMilliseconds(new Date(naiveUtc), timeZone);
  utc = naiveUtc - offsetMilliseconds(new Date(utc), timeZone);

  const roundTrip = zonedDateTimeParts(new Date(utc), timeZone);

  if (
    roundTrip.year === year &&
    roundTrip.month === month &&
    roundTrip.day === day &&
    roundTrip.hour === hour &&
    roundTrip.minute === minute
  ) {
    return new Date(utc);
  }

  // The requested wall-clock time does not exist (DST gap). Use the offset
  // from the previous day, which shifts the result forward across the gap.
  const previousOffset = offsetMilliseconds(new Date(naiveUtc - 86_400_000), timeZone);
  return new Date(naiveUtc - previousOffset);
}

/** Inclusive end-of-range helper for converting a date bound to an instant. */
export function startOfIsoDateUtc(isoDate: string): Date {
  return parseIsoDateUtc(isoDate);
}

/** Exclusive upper bound for an inclusive calendar-date filter. */
export function endOfIsoDateUtc(isoDate: string): Date {
  return new Date(parseIsoDateUtc(isoDate).getTime() + 86_400_000);
}
