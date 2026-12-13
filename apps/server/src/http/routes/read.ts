import { coinExchangeQuoteQuery, dateKeySchema, historyQuery, type BootstrapDTO } from '@planner/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { mustChangePin } from '../../services/auth.js';
import { listDefinitions } from '../../services/badges.js';
import { getHistory, weeklyReport } from '../../services/history.js';
import { getCoinExchangeQuote } from '../../services/coin-exchange.js';
import { buildIcs } from '../../services/ics.js';
import { getModules } from '../../services/modules.js';
import { buildPlan } from '../../services/plan.js';
import { getProfile, listProfiles } from '../../services/profiles.js';
import { listRedemptions, listRewards } from '../../services/rewards.js';
import { dashboardRotations } from '../../services/rotation.js';
import { getSettings, today, toPublicSettings } from '../../services/settings.js';
import { checkOnline, getWeather } from '../../services/weather.js';
import { parse, requireSelfOrManager } from '../guards.js';
import { z } from 'zod';

export function readRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/health', async () => ({ status: 'ok', time: ctx.clock.now().toISOString() }));

  app.get('/api/bootstrap', async (): Promise<BootstrapDTO> => ({
    settings: toPublicSettings(getSettings(ctx)),
    profiles: listProfiles(ctx),
    rewards: listRewards(ctx),
    badges: listDefinitions(ctx),
    today: today(ctx),
    revision: ctx.bus.current,
    mustChangePin: mustChangePin(ctx),
  }));

  app.get<{ Params: { id: string }; Querystring: { date?: string } }>(
    '/api/profiles/:id/plan',
    async (req) => {
      const date = req.query.date ? parse(dateKeySchema, req.query.date) : undefined;
      getProfile(ctx, req.params.id);
      return buildPlan(ctx, req.params.id, date);
    },
  );

  app.get<{ Params: { id: string }; Querystring: { lang?: string } }>(
    '/api/profiles/:id/alarms.ics',
    async (req, reply) => {
      const profile = getProfile(ctx, req.params.id);
      const lang = req.query.lang === 'de' ? 'de' : 'ar';
      const body = buildIcs(
        profile.name[lang],
        getModules(ctx, profile.id).alarms.items,
        lang,
        today(ctx),
        ctx.clock.now(),
      );
      return reply
        .header('content-type', 'text/calendar; charset=utf-8')
        .header('content-disposition', `attachment; filename="${profile.id}-alarms.ics"`)
        .send(body);
    },
  );

  app.get<{ Querystring: { profileId?: string } }>('/api/redemptions', async (req) => {
    const { profileId } = parse(z.object({ profileId: z.string().optional() }), req.query);
    return listRedemptions(ctx, profileId ? { profileId } : {});
  });

  app.get('/api/history', async (req) => getHistory(ctx, parse(historyQuery, req.query).days));
  app.get('/api/reports/weekly', async () => weeklyReport(ctx));

  app.get('/api/widgets/weather', async (_req, reply) => {
    try {
      return await getWeather(ctx);
    } catch (err) {
      ctx.log.warn({ err: String(err) }, 'weather fetch failed');
      return reply.status(502).send({ error: 'weather_unavailable' });
    }
  });
  app.get('/api/widgets/network', async () => checkOnline());

  app.get('/api/widgets/rotation', async () => dashboardRotations(ctx));

  app.get<{ Params: { id: string } }>('/api/profiles/:id/coin-exchange', async (req) => {
    requireSelfOrManager(ctx, req, req.params.id);
    const { coins } = parse(coinExchangeQuoteQuery, req.query);
    return getCoinExchangeQuote(ctx, req.params.id, coins);
  });
}
