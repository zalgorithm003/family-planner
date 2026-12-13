import path from 'node:path';
import { loadConfig } from './config.js';
import { EventBus, silentLogger, type AppContext } from './context.js';
import { openDatabase } from './db/connection.js';
import { buildApp } from './http/app.js';
import { systemClock } from './lib/clock.js';
import { startEngine } from './services/engine.js';
import { seed } from './services/seed.js';

const config = loadConfig();
const db = openDatabase(path.join(config.dataDir, 'planner.db'));
const ctx: AppContext = { db, clock: systemClock, config, bus: new EventBus(), log: silentLogger };

const app = await buildApp(ctx); // replaces ctx.log with the Fastify logger
seed(ctx);
const stopEngine = startEngine(ctx);

await app.listen({ port: config.port, host: config.host });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopEngine();
    void app.close().then(() => {
      db.close();
      process.exit(0);
    });
  });
}
