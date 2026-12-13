import { addDays } from '@planner/shared';
import { describe, expect, it } from 'vitest';
import { makeCtx } from './helpers.js';
import { exchangeStarsForCoins, getCoinExchangeQuote } from '../src/services/coin-exchange.js';
import { award, balance } from '../src/services/ledger.js';
import { listProfiles } from '../src/services/profiles.js';
import { updateSettings } from '../src/services/settings.js';

describe('star to coin exchange', () => {
  it('applies configurable all/any consistency tiers using weekly snapshots', () => {
    const { ctx } = makeCtx();
    const profile = listProfiles(ctx).find((item) => item.role === 'member')!;
    const today = '2026-09-19';
    const saveSnapshot = ctx.db.prepare(
      'INSERT OR REPLACE INTO daily_snapshots (date, profile_id, done, total, pct, habit_pct) VALUES (?, ?, 2, 2, 100, 0)',
    );
    for (let offset = 0; offset < 7; offset++) saveSnapshot.run(addDays(today, -offset), profile.id);

    const tier = {
      id: 'consistent',
      streakDays: 7,
      weeklyCompletionPct: 80,
      discountPct: 20,
      match: 'all' as const,
    };
    updateSettings(ctx, {
      coinExchange: { starsPerCoin: 5, tiers: [tier] },
    });
    expect(getCoinExchangeQuote(ctx, profile.id, 2).discountPercent).toBe(0);

    updateSettings(ctx, {
      coinExchange: { tiers: [{ ...tier, match: 'any' }] },
    });
    const quote = getCoinExchangeQuote(ctx, profile.id, 2);
    expect(quote.weeklyCompletionPct).toBe(100);
    expect(quote.discountPercent).toBe(20);
    expect(quote.starsCost).toBe(8);
  });

  it('debits stars and credits coins atomically at the configured rate', () => {
    const { ctx } = makeCtx();
    const profile = listProfiles(ctx).find((item) => item.role === 'member')!;
    updateSettings(ctx, { coinExchange: { starsPerCoin: 3, tiers: [] } });
    award(ctx, profile.id, 'star', 12, 'test-seed');

    const quote = exchangeStarsForCoins(ctx, profile.id, 4);
    expect(quote.starsCost).toBe(12);
    expect(balance(ctx, profile.id, 'star')).toBe(0);
    expect(balance(ctx, profile.id, 'coin')).toBe(4);
  });

  it('does not change either balance when stars are insufficient or exchange is disabled', () => {
    const { ctx } = makeCtx();
    const profile = listProfiles(ctx).find((item) => item.role === 'member')!;
    expect(() => exchangeStarsForCoins(ctx, profile.id, 1)).toThrow(/insufficient_stars/);
    expect(balance(ctx, profile.id, 'star')).toBe(0);
    expect(balance(ctx, profile.id, 'coin')).toBe(0);

    updateSettings(ctx, { coinExchange: { enabled: false } });
    expect(() => getCoinExchangeQuote(ctx, profile.id, 1)).toThrow(/coin_exchange_disabled/);
  });
});