import { addDays, type CoinExchangeQuoteDTO } from '@planner/shared';
import type { AppContext } from '../context.js';
import { badRequest, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { award, balance } from './ledger.js';
import { maxStreak } from './progress.js';
import { profileExists } from './profiles.js';
import { getSettings, today as todayKey } from './settings.js';
import { afterChange } from './activity.js';

function weeklyCompletion(ctx: AppContext, profileId: string, today: string): number {
  const from = addDays(today, -6);
  const totals = ctx.db
    .prepare(
      'SELECT COALESCE(SUM(done), 0) AS done, COALESCE(SUM(total), 0) AS total FROM daily_snapshots WHERE profile_id = ? AND date BETWEEN ? AND ?',
    )
    .get(profileId, from, today) as { done: number; total: number };
  return totals.total > 0 ? Math.round((totals.done / totals.total) * 100) : 0;
}

export function getCoinExchangeQuote(
  ctx: AppContext,
  profileId: string,
  coins: number,
): CoinExchangeQuoteDTO {
  if (!profileExists(ctx, profileId)) throw notFound('profile_not_found');
  const settings = getSettings(ctx).coinExchange;
  if (!settings.enabled) throw badRequest('coin_exchange_disabled');

  const today = todayKey(ctx);
  const streakDays = maxStreak(ctx, profileId, today);
  const weeklyCompletionPct = weeklyCompletion(ctx, profileId, today);
  const discounts = settings.tiers.filter((tier) => {
    const checks: boolean[] = [];
    if (tier.streakDays > 0) checks.push(streakDays >= tier.streakDays);
    if (tier.weeklyCompletionPct > 0)
      checks.push(weeklyCompletionPct >= tier.weeklyCompletionPct);
    if (checks.length === 0) return false;
    return tier.match === 'all' ? checks.every(Boolean) : checks.some(Boolean);
  });
  const discountPercent = Math.max(0, ...discounts.map((tier) => tier.discountPct));
  const starsCost = Math.ceil((coins * settings.starsPerCoin * (100 - discountPercent)) / 100);
  return {
    profileId,
    coins,
    starsCost,
    starsPerCoin: settings.starsPerCoin,
    discountPercent,
    streakDays,
    weeklyCompletionPct,
  };
}

export function exchangeStarsForCoins(
  ctx: AppContext,
  profileId: string,
  coins: number,
): CoinExchangeQuoteDTO {
  const quote = getCoinExchangeQuote(ctx, profileId, coins);
  if (balance(ctx, profileId, 'star') < quote.starsCost) throw badRequest('insufficient_stars');
  const ref = newId('exchange');
  ctx.db.transaction(() => {
    if (balance(ctx, profileId, 'star') < quote.starsCost) throw badRequest('insufficient_stars');
    award(ctx, profileId, 'star', -quote.starsCost, 'coin-exchange', `exchange:${ref}`);
    award(ctx, profileId, 'coin', coins, 'star-exchange', `exchange:${ref}`);
  })();
  afterChange(ctx, profileId, 'ledger');
  return quote;
}

