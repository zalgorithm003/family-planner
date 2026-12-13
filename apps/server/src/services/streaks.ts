import { addDays, type DateKey } from '@planner/shared';

/** Consecutive days ending today; a streak stays alive through the current day if yesterday was completed. */
export function currentStreak(dates: ReadonlySet<DateKey>, today: DateKey): number {
  let cursor = dates.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (dates.has(cursor)) {
    count++;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function bestStreak(dates: Iterable<DateKey>): number {
  const sorted = [...new Set(dates)].sort();
  let best = 0;
  let run = 0;
  let prev: DateKey | null = null;
  for (const d of sorted) {
    run = prev !== null && addDays(prev, 1) === d ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  }
  return best;
}
