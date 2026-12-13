import { weekDates, type PlanDTO } from '@planner/shared';
import type { AppContext } from '../context.js';
import { listHabits } from './habits.js';
import { listChecks, getModules } from './modules.js';
import { firstWeekday } from './progress.js';
import { getProfile } from './profiles.js';
import { today as todayKey } from './settings.js';
import { listTasks } from './tasks.js';

export function buildPlan(ctx: AppContext, profileId: string, anchorDate?: string): PlanDTO {
  const today = todayKey(ctx);
  const dates = weekDates(anchorDate ?? today, firstWeekday(ctx));
  return {
    profile: getProfile(ctx, profileId),
    tasks: listTasks(ctx, profileId),
    habits: listHabits(ctx, profileId, dates),
    modules: getModules(ctx, profileId),
    checks: listChecks(ctx, profileId, dates),
    weekDates: dates,
    today,
  };
}
