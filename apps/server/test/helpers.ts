import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { EventBus, silentLogger, type AppContext } from '../src/context.js';
import { openDatabase } from '../src/db/connection.js';
import { fixedClock } from '../src/lib/clock.js';
import { seed } from '../src/services/seed.js';

export function makeCtx(now = '2026-09-19T10:00:00Z', opts: { demo?: boolean } = {}) {
  const clock = fixedClock(now);
  const ctx: AppContext = {
    db: openDatabase(':memory:'),
    clock,
    config: {
      ...loadConfig({}),
      dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'planner-test-')),
      webDir: null,
      initialAdminPin: '4321',
    },
    bus: new EventBus(),
    log: silentLogger,
  };
  seed(ctx, { demoHousehold: opts.demo !== false });
  return { ctx, clock };
}
