import { describe, expect, it } from 'vitest';
import { formatRelativeTime, formatUptime } from './format';
import { cn } from './cn';

describe('cn', () => {
  it('joins truthy class names', () => {
    expect(cn('a', false, undefined, 'b', null, 'c')).toBe('a b c');
  });
});

describe('formatUptime', () => {
  it('formats seconds, minutes, hours, and days', () => {
    expect(formatUptime(12)).toBe('12s');
    expect(formatUptime(125)).toBe('2m 5s');
    expect(formatUptime(7_320)).toBe('2h 2m');
    expect(formatUptime(93_600)).toBe('1d 2h');
  });

  it('never returns a negative duration', () => {
    expect(formatUptime(-10)).toBe('0s');
  });
});

describe('formatRelativeTime', () => {
  const now = new Date('2026-01-01T12:00:00.000Z');

  it('formats recent and historical timestamps', () => {
    expect(formatRelativeTime(new Date('2026-01-01T11:59:58.000Z'), now)).toBe('just now');
    expect(formatRelativeTime(new Date('2026-01-01T11:59:30.000Z'), now)).toBe('30s ago');
    expect(formatRelativeTime(new Date('2026-01-01T11:45:00.000Z'), now)).toBe('15m ago');
    expect(formatRelativeTime(new Date('2026-01-01T09:00:00.000Z'), now)).toBe('3h ago');
    expect(formatRelativeTime(new Date('2025-12-30T12:00:00.000Z'), now)).toBe('2d ago');
  });
});
