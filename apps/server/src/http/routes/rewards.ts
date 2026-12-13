import {
  allowanceInput,
  coinExchangeInput,
  grantCoinsInput,
  redemptionDecisionInput,
  redemptionInput,
  rewardInput,
} from '@planner/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { record } from '../../services/audit.js';
import { grantCoins } from '../../services/coins.js';
import { exchangeStarsForCoins } from '../../services/coin-exchange.js';
import { setAllowance } from '../../services/profiles.js';
import {
  createReward,
  decideRedemption,
  deleteReward,
  requestRedemption,
  updateReward,
} from '../../services/rewards.js';
import { parse, requireAdmin, requireSelfOrManager } from '../guards.js';

export function rewardRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post('/api/coins/exchange', async (req) => {
    const input = parse(coinExchangeInput, req.body);
    requireSelfOrManager(ctx, req, input.profileId);
    return exchangeStarsForCoins(ctx, input.profileId, input.coins);
  });

  app.post('/api/redemptions', async (req, reply) => {
    const input = parse(redemptionInput, req.body);
    requireSelfOrManager(ctx, req, input.profileId);
    return reply.status(201).send(requestRedemption(ctx, input.profileId, input.rewardId));
  });

  app.post<{ Params: { id: string } }>('/api/redemptions/:id/decision', async (req) => {
    requireAdmin(ctx, req);
    const { approve } = parse(redemptionDecisionInput, req.body);
    const result = decideRedemption(ctx, req.params.id, approve);
    record(ctx, 'admin', 'redemption', `${result.status}: ${result.rewardName.de}`);
    return result;
  });

  app.post('/api/rewards', async (req, reply) => {
    requireAdmin(ctx, req);
    return reply.status(201).send(createReward(ctx, parse(rewardInput, req.body)));
  });
  app.put<{ Params: { id: string } }>('/api/rewards/:id', async (req) => {
    requireAdmin(ctx, req);
    return updateReward(ctx, req.params.id, parse(rewardInput, req.body));
  });
  app.delete<{ Params: { id: string } }>('/api/rewards/:id', async (req) => {
    requireAdmin(ctx, req);
    deleteReward(ctx, req.params.id);
    return { ok: true };
  });

  app.post('/api/coins/grant', async (req) => {
    requireAdmin(ctx, req);
    const { profileId, amount, note } = parse(grantCoinsInput, req.body);
    grantCoins(ctx, profileId, amount, note);
    record(ctx, 'admin', 'coins', `Coins ${amount >= 0 ? '+' : ''}${amount} → ${profileId}`);
    return { ok: true };
  });

  app.put<{ Params: { id: string } }>('/api/profiles/:id/allowance', async (req) => {
    requireAdmin(ctx, req);
    const { weeklyAmount, autoGrant } = parse(allowanceInput, req.body);
    setAllowance(ctx, req.params.id, weeklyAmount, autoGrant);
    return { ok: true };
  });
}
