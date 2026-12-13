import {
  AZKAR_KEYS,
  MODULE_SCHEMAS,
  PRAYER_KEYS,
  STAR_MODULES,
  addDays,
  defaultModules,
  type BadgeDefinition,
  type CheckDTO,
  type CheckInput,
  type CheckModule,
  type DateKey,
  type ModuleKey,
  type PlanModules,
} from '@planner/shared';
import type { AppContext } from '../context.js';
import { badRequest } from '../lib/errors.js';
import { afterChange } from './activity.js';
import { award, revoke } from './ledger.js';
import { today as todayKey } from './settings.js';

export function getModules(ctx: AppContext, profileId: string): PlanModules {
  const result = defaultModules() as unknown as Record<string, unknown>;
  const rows = ctx.db
    .prepare('SELECT module, data FROM profile_modules WHERE profile_id = ?')
    .all(profileId) as { module: string; data: string }[];
  for (const row of rows) {
    const schema = MODULE_SCHEMAS[row.module as ModuleKey];
    if (!schema) continue;
    try {
      const parsed = schema.safeParse(JSON.parse(row.data));
      if (parsed.success) result[row.module] = parsed.data;
    } catch {
      /* fall back to the default for this module */
    }
  }
  return result as unknown as PlanModules;
}

export function putModule(ctx: AppContext, profileId: string, module: ModuleKey, data: unknown): void {
  const schema = MODULE_SCHEMAS[module];
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw badRequest('invalid_module', parsed.error.issues[0]?.message);
  ctx.db
    .prepare(
      'INSERT INTO profile_modules (profile_id, module, data) VALUES (?, ?, ?) ON CONFLICT(profile_id, module) DO UPDATE SET data = excluded.data',
    )
    .run(profileId, module, JSON.stringify(parsed.data));
  ctx.bus.emit('modules');
}

export function seedModules(ctx: AppContext, profileId: string, overrides: Partial<PlanModules> = {}): void {
  const merged = { ...defaultModules(), ...overrides } as Record<string, unknown>;
  const insert = ctx.db.prepare(
    'INSERT OR REPLACE INTO profile_modules (profile_id, module, data) VALUES (?, ?, ?)',
  );
  for (const [key, value] of Object.entries(merged)) insert.run(profileId, key, JSON.stringify(value));
}

export function listChecks(ctx: AppContext, profileId: string, dates: DateKey[]): CheckDTO[] {
  if (dates.length === 0) return [];
  const rows = ctx.db
    .prepare(
      `SELECT module, item_key, date FROM checks WHERE profile_id = ? AND date IN (${dates.map(() => '?').join(',')})`,
    )
    .all(profileId, ...dates) as { module: CheckModule; item_key: string; date: string }[];
  return rows.map((r) => ({ module: r.module, itemKey: r.item_key, date: r.date }));
}

function validateItem(ctx: AppContext, profileId: string, input: CheckInput): void {
  const { module, itemKey } = input;
  if (module === 'spiritual') {
    if (![...PRAYER_KEYS, ...AZKAR_KEYS].includes(itemKey as never)) throw badRequest('invalid_item');
  } else if (module === 'customBlocks') {
    const items = getModules(ctx, profileId).customBlocks.blocks.flatMap((block) => block.items);
    if (!items.some((item) => item.id === itemKey)) throw badRequest('invalid_item');
  } else if (module === 'study') {
    const subjects = getModules(ctx, profileId).study.subjects;
    if (!subjects.some((s) => s.key === itemKey)) throw badRequest('invalid_item');
  } else if (!/^[0-6]$/.test(itemKey)) {
    throw badRequest('invalid_item'); // weekday index for sports / driving / quran
  }
}

export function setCheck(ctx: AppContext, profileId: string, input: CheckInput): BadgeDefinition[] {
  validateItem(ctx, profileId, input);
  const today = todayKey(ctx);
  if (input.date > today) throw badRequest('future_date');
  if (input.date < addDays(today, -60)) throw badRequest('date_too_old');
  const ref = `check:${input.module}:${input.itemKey}:${input.date}`;
  ctx.db.transaction(() => {
    if (input.checked) {
      const res = ctx.db
        .prepare('INSERT OR IGNORE INTO checks (profile_id, module, item_key, date) VALUES (?, ?, ?, ?)')
        .run(profileId, input.module, input.itemKey, input.date);
      if (res.changes > 0 && STAR_MODULES.includes(input.module))
        award(ctx, profileId, 'star', 1, `check:${input.module}`, ref);
    } else {
      ctx.db
        .prepare('DELETE FROM checks WHERE profile_id = ? AND module = ? AND item_key = ? AND date = ?')
        .run(profileId, input.module, input.itemKey, input.date);
      revoke(ctx, profileId, 'star', ref);
    }
  })();
  return afterChange(ctx, profileId, 'checks');
}
