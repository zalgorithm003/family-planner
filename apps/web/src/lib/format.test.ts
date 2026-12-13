import { describe, expect, it } from 'vitest';
import { inSleepWindow } from './format';

const at = (h: number, m = 0) => new Date(2026, 8, 19, h, m);

describe('inSleepWindow', () => {
  it('handles windows that wrap past midnight', () => {
    expect(inSleepWindow(at(23), '22:00', '06:30')).toBe(true);
    expect(inSleepWindow(at(3), '22:00', '06:30')).toBe(true);
    expect(inSleepWindow(at(6, 30), '22:00', '06:30')).toBe(false);
    expect(inSleepWindow(at(12), '22:00', '06:30')).toBe(false);
  });
  it('handles same-day windows and empty windows', () => {
    expect(inSleepWindow(at(13), '12:00', '14:00')).toBe(true);
    expect(inSleepWindow(at(15), '12:00', '14:00')).toBe(false);
    expect(inSleepWindow(at(10), '08:00', '08:00')).toBe(false);
  });
});
