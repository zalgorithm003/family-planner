import { dateKey, type DateKey } from '@planner/shared';

export interface Clock {
  now(): Date;
  today(timeZone: string): DateKey;
}

export const systemClock: Clock = {
  now: () => new Date(),
  today: (tz) => dateKey(new Date(), tz),
};

export function fixedClock(iso: string): Clock & { set(iso: string): void } {
  let current = new Date(iso);
  return {
    now: () => current,
    today: (tz) => dateKey(current, tz),
    set(next: string) {
      current = new Date(next);
    },
  };
}
