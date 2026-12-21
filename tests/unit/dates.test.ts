import { describe, expect, it } from 'vitest';
import { addDaysISO, formatDateISO, getMonthKey, parseDateISO } from '../../src/shared/types.ts';

describe('date helpers', () => {
  it('round-trips ISO dates in local time', () => {
    expect(formatDateISO(parseDateISO('2026-12-21'))).toBe('2026-12-21');
  });

  it('adds days across month, year and leap-day borders', () => {
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysISO('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDaysISO('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysISO('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('survives the daylight-saving switch', () => {
    expect(addDaysISO('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDaysISO('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDaysISO('2026-10-24', 2)).toBe('2026-10-26');
  });

  it('gives the month key', () => {
    expect(getMonthKey('2026-12-21')).toBe('2026-12');
  });
});
