import fs from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import type { WsEvent } from '@planner/shared';
import type { AppContext } from '../context.js';
import { uploadsDir } from '../services/uploads.js';
import { registerErrorHandling } from './errors.js';
import { adminRoutes } from './routes/admin.js';
import { integrationRoutes } from './routes/integrations.js';
import { planRoutes } from './routes/plan.js';
import { pluginRoutes } from './routes/plugins.js';
import { readRoutes } from './routes/read.js';
import { rewardRoutes } from './routes/rewards.js';

export async function buildApp(ctx: AppContext, opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger === false ? false : { level: ctx.config.logLevel },
    trustProxy: ctx.config.trustProxy,
    bodyLimit: 2 * 1024 * 1024,
  });
  ctx.log = app.log;

  // The app is served over plain HTTP on a home LAN, so HTTPS-only directives are switched off.
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'", 'ws:', 'wss:'],
        'style-src': ["'self'", "'unsafe-inline'"],
        'upgrade-insecure-requests': null,
      },
    },
    strictTransportSecurity: false,
    crossOriginOpenerPolicy: false,
    originAgentCluster: false,
  });
  await app.register(rateLimit, { max: 600, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: 8 * 1024 * 1024, files: 1 } });
  await app.register(websocket);

  registerErrorHandling(app);

  app.get('/ws', { websocket: true }, (socket) => {
    const send = (e: WsEvent) => socket.readyState === 1 && socket.send(JSON.stringify(e));
    send({ type: 'changed', revision: ctx.bus.current, scope: 'hello' });
    const unsubscribe = ctx.bus.subscribe((e) => send({ type: 'changed', ...e }));
    const ping = setInterval(() => socket.readyState === 1 && socket.ping(), 30_000);
    socket.on('close', () => {
      clearInterval(ping);
      unsubscribe();
    });
  });

  readRoutes(app, ctx);
  planRoutes(app, ctx);
  pluginRoutes(app, ctx);
  rewardRoutes(app, ctx);
  adminRoutes(app, ctx);
  integrationRoutes(app, ctx);

  fs.mkdirSync(uploadsDir(ctx.config.dataDir), { recursive: true });
  await app.register(fastifyStatic, {
    root: uploadsDir(ctx.config.dataDir),
    prefix: '/uploads/',
    decorateReply: false,
    maxAge: '7d',
    immutable: true,
  });

  if (ctx.config.webDir && fs.existsSync(ctx.config.webDir)) {
    await app.register(fastifyStatic, {
      root: ctx.config.webDir,
      wildcard: false,
      setHeaders(res, filePath) {
        const hashed = /[\\/]assets[\\/]/.test(filePath);
        res.setHeader('cache-control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }

  return app;
}
