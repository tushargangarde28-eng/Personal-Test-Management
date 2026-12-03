import { describe, it, expect } from 'vitest';
import {
  formatCountdown,
  formatDateIST,
  formatDurationSeconds,
  istInputToUTC,
  toISTInputValue,
} from '../lib/date';

describe('IST date & timer formatting', () => {
  it('formats UTC timestamps in DD/MM/YYYY Asia/Kolkata', () => {
    // 2026-05-10T20:00:00Z is 2026-05-11 01:30 AM IST
    expect(formatDateIST('2026-05-10T20:00:00.000Z')).toBe('11/05/2026');
  });

  it('converts between IST datetime-local inputs and UTC ISO strings accurately', () => {
    const utc = istInputToUTC('2026-06-15T14:30');
    expect(utc).toBe('2026-06-15T09:00:00.000Z');
    expect(toISTInputValue(utc)).toBe('2026-06-15T14:30');
  });

  it('formats countdown timers cleanly', () => {
    expect(formatCountdown(65)).toBe('01:05');
    expect(formatCountdown(3661)).toBe('01:01:01');
    expect(formatCountdown(-5)).toBe('00:00');
  });

  it('formats duration seconds', () => {
    expect(formatDurationSeconds(125)).toBe('2m 5s');
  });
});
