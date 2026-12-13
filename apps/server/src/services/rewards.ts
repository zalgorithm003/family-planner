import type { RedemptionDTO, RewardDTO, RewardInput } from '@planner/shared';
import type { AppContext } from '../context.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { afterChange } from './activity.js';
import { award, balance } from './ledger.js';
import { notify } from './notify.js';
import { getRole } from './profiles.js';
import { getSettings } from './settings.js';

interface RewardRow {
  id: string;
  name_ar: string;
  name_de: string;
  icon: string;
  cost: number;
}
interface RedemptionRow {
  id: string;
  profile_id: string;
  reward_id: string | null;
  reward_name_ar: string;
  reward_name_de: string;
  cost: number;
  currency: RedemptionDTO['currency'];
  status: RedemptionDTO['status'];
  created_at: string;
  decided_at: string | null;
}

const rewardDto = (r: RewardRow): RewardDTO => ({
  id: r.id,
  name: { ar: r.name_ar, de: r.name_de },
  icon: r.icon,
  cost: r.cost,
});

export function listRewards(ctx: AppContext): RewardDTO[] {
  return (ctx.db.prepare('SELECT * FROM rewards ORDER BY cost, sort').all() as RewardRow[]).map(rewardDto);
}

export function createReward(ctx: AppContext, input: RewardInput): RewardDTO {
  const id = newId('reward');
  const sort = (ctx.db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM rewards').get() as { n: number })
    .n;
  ctx.db
    .prepare('INSERT INTO rewards (id, name_ar, name_de, icon, cost, sort) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, input.name.ar, input.name.de, input.icon, input.cost, sort);
  ctx.bus.emit('rewards');
  return rewardDto(ctx.db.prepare('SELECT * FROM rewards WHERE id = ?').get(id) as RewardRow);
}

export function updateReward(ctx: AppContext, id: string, input: RewardInput): RewardDTO {
  const res = ctx.db
    .prepare('UPDATE rewards SET name_ar = ?, name_de = ?, icon = ?, cost = ? WHERE id = ?')
    .run(input.name.ar, input.name.de, input.icon, input.cost, id);
  if (res.changes === 0) throw notFound('reward_not_found');
  ctx.bus.emit('rewards');
  return rewardDto(ctx.db.prepare('SELECT * FROM rewards WHERE id = ?').get(id) as RewardRow);
}

export function deleteReward(ctx: AppContext, id: string): void {
  if (ctx.db.prepare('DELETE FROM rewards WHERE id = ?').run(id).changes === 0)
    throw notFound('reward_not_found');
  ctx.bus.emit('rewards');
}

const redemptionDto = (r: RedemptionRow): RedemptionDTO => ({
  id: r.id,
  profileId: r.profile_id,
  rewardId: r.reward_id,
  rewardName: { ar: r.reward_name_ar, de: r.reward_name_de },
  cost: r.cost,
  currency: r.currency,
  status: r.status,
  createdAt: r.created_at,
  decidedAt: r.decided_at,
});

export function listRedemptions(
  ctx: AppContext,
  opts: { profileId?: string; limit?: number } = {},
): RedemptionDTO[] {
  const limit = opts.limit ?? 100;
  const rows = opts.profileId
    ? (ctx.db
        .prepare('SELECT * FROM redemptions WHERE profile_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(opts.profileId, limit) as RedemptionRow[])
    : (ctx.db
        .prepare('SELECT * FROM redemptions ORDER BY created_at DESC LIMIT ?')
        .all(limit) as RedemptionRow[]);
  return rows.map(redemptionDto);
}

export function requestRedemption(ctx: AppContext, profileId: string, rewardId: string): RedemptionDTO {
  const role = getRole(ctx, profileId);
  if (!role) throw notFound('profile_not_found');
  const reward = ctx.db.prepare('SELECT * FROM rewards WHERE id = ?').get(rewardId) as RewardRow | undefined;
  if (!reward) throw notFound('reward_not_found');
  if (balance(ctx, profileId, 'coin') < reward.cost) throw badRequest('insufficient_coins');

  const needsApproval = getSettings(ctx).rewardApprovalRequired && role === 'member';
  const id = newId('red');
  const now = ctx.clock.now().toISOString();
  ctx.db.transaction(() => {
    ctx.db
      .prepare(
        'INSERT INTO redemptions (id, profile_id, reward_id, reward_name_ar, reward_name_de, cost, currency, status, created_at, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        id,
        profileId,
        reward.id,
        reward.name_ar,
        reward.name_de,
        reward.cost,
        'coin',
        needsApproval ? 'pending' : 'approved',
        now,
        needsApproval ? null : now,
      );
    if (!needsApproval)
      award(ctx, profileId, 'coin', -reward.cost, `redeem:${reward.name_de}`, `redeem:${id}`);
  })();

  afterChange(ctx, profileId, 'redemptions');
  const name = (
    ctx.db.prepare('SELECT name_de FROM profiles WHERE id = ?').get(profileId) as { name_de: string }
  ).name_de;
  void notify(
    ctx,
    `⭐ ${name}: ${needsApproval ? 'Belohnung angefragt' : 'Belohnung eingelöst'} — ${reward.name_de}`,
  );
  return redemptionDto(ctx.db.prepare('SELECT * FROM redemptions WHERE id = ?').get(id) as RedemptionRow);
}

export function decideRedemption(ctx: AppContext, id: string, approve: boolean): RedemptionDTO {
  const row = ctx.db.prepare('SELECT * FROM redemptions WHERE id = ?').get(id) as RedemptionRow | undefined;
  if (!row) throw notFound('redemption_not_found');
  if (row.status !== 'pending') throw conflict('already_decided');
  const canPay = balance(ctx, row.profile_id, row.currency) >= row.cost;
  const status = approve && canPay ? 'approved' : 'denied';
  ctx.db.transaction(() => {
    ctx.db
      .prepare('UPDATE redemptions SET status = ?, decided_at = ? WHERE id = ?')
      .run(status, ctx.clock.now().toISOString(), id);
    if (status === 'approved')
      award(ctx, row.profile_id, row.currency, -row.cost, `redeem:${row.reward_name_de}`, `redeem:${id}`);
  })();
  ctx.bus.emit('redemptions');
  return redemptionDto(ctx.db.prepare('SELECT * FROM redemptions WHERE id = ?').get(id) as RedemptionRow);
}
