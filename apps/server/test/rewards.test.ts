import { describe, expect, it } from 'vitest';
import { award, balance } from '../src/services/ledger.js';
import { listProfiles } from '../src/services/profiles.js';
import { decideRedemption, listRedemptions, listRewards, requestRedemption } from '../src/services/rewards.js';
import { updateSettings } from '../src/services/settings.js';
import { makeCtx } from './helpers.js';

describe('rewards', () => {
  it('rejects redemption without enough coins', () => {
    const { ctx } = makeCtx();
    const kid = listProfiles(ctx).find((p) => p.role === 'member')!;
    expect(() => requestRedemption(ctx, kid.id, listRewards(ctx)[0]!.id)).toThrow(/insufficient_coins/);
  });

  it('holds member redemptions for approval and deducts only on approve', () => {
    const { ctx } = makeCtx();
    const kid = listProfiles(ctx).find((p) => p.role === 'member')!;
    const reward = listRewards(ctx)[0]!;
    award(ctx, kid.id, 'coin', 50, 'test');
    const red = requestRedemption(ctx, kid.id, reward.id);
    expect(red.status).toBe('pending');
    expect(red.currency).toBe('coin');
    expect(balance(ctx, kid.id, 'coin')).toBe(50);
    expect(decideRedemption(ctx, red.id, true).status).toBe('approved');
    expect(balance(ctx, kid.id, 'coin')).toBe(50 - reward.cost);
    expect(() => decideRedemption(ctx, red.id, true)).toThrow(/already_decided/);
  });

  it('redeems immediately for managers or when approval is disabled', () => {
    const { ctx } = makeCtx();
    const parent = listProfiles(ctx).find((p) => p.role === 'manager')!;
    const reward = listRewards(ctx)[0]!;
    award(ctx, parent.id, 'coin', 20, 'test');
    expect(requestRedemption(ctx, parent.id, reward.id).status).toBe('approved');

    const kid = listProfiles(ctx).find((p) => p.role === 'member')!;
    award(ctx, kid.id, 'coin', 20, 'test');
    updateSettings(ctx, { rewardApprovalRequired: false });
    expect(requestRedemption(ctx, kid.id, reward.id).status).toBe('approved');
  });

  it('denies an approval when the balance dropped in the meantime', () => {
    const { ctx } = makeCtx();
    const kid = listProfiles(ctx).find((p) => p.role === 'member')!;
    const reward = listRewards(ctx)[0]!;
    award(ctx, kid.id, 'coin', reward.cost, 'test', 'seed');
    const red = requestRedemption(ctx, kid.id, reward.id);
    award(ctx, kid.id, 'coin', -reward.cost, 'spent elsewhere');
    expect(decideRedemption(ctx, red.id, true).status).toBe('denied');
  });

  it('preserves star currency for historical pending redemptions', () => {
    const { ctx, clock } = makeCtx();
    const kid = listProfiles(ctx).find((p) => p.role === 'member')!;
    const reward = listRewards(ctx)[0]!;
    award(ctx, kid.id, 'star', reward.cost, 'legacy balance');
    ctx.db
      .prepare(
        'INSERT INTO redemptions (id, profile_id, reward_id, reward_name_ar, reward_name_de, cost, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run('legacy-redemption', kid.id, reward.id, reward.name.ar, reward.name.de, reward.cost, 'pending', clock.now().toISOString());

    const [redemption] = listRedemptions(ctx, { profileId: kid.id });
    expect(redemption?.currency).toBe('star');
    expect(decideRedemption(ctx, 'legacy-redemption', true).status).toBe('approved');
    expect(balance(ctx, kid.id, 'star')).toBe(0);
  });
});
