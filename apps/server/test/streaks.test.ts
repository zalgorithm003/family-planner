import { describe, expect, it } from 'vitest';
import { bestStreak, currentStreak } from '../src/services/streaks.js';

describe('streaks', () => {
  it('counts consecutive days ending today', () => {
    expect(currentStreak(new Set(['2026-09-17', '2026-09-18', '2026-09-19']), '2026-09-19')).toBe(3);
  });
  it('stays alive when today is not done yet but yesterday was', () => {
    expect(currentStreak(new Set(['2026-09-17', '2026-09-18']), '2026-09-19')).toBe(2);
  });
  it('breaks after a missed day', () => {
    expect(currentStreak(new Set(['2026-09-16', '2026-09-17']), '2026-09-19')).toBe(0);
  });
  it('finds the best run', () => {
    expect(
      bestStreak(['2026-09-01', '2026-09-02', '2026-09-05', '2026-09-06', '2026-09-07', '2026-09-07']),
    ).toBe(3);
    expect(bestStreak([])).toBe(0);
  });
});
