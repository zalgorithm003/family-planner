import type { BadgeDefinition } from '@planner/shared';
import type { AppContext } from '../context.js';
import { evaluate } from './badges.js';
import { snapshotProfile } from './history.js';

/** Common tail of every state-changing operation: refresh the snapshot, award badges, notify clients. */
export function afterChange(ctx: AppContext, profileId: string, scope: string): BadgeDefinition[] {
  snapshotProfile(ctx, profileId);
  const earned = evaluate(ctx, profileId);
  ctx.bus.emit(scope);
  return earned;
}
