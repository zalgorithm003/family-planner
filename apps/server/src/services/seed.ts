import { DEFAULT_BADGES, DEFAULT_REWARDS, defaultModules } from '@planner/shared';
import type { AppContext } from '../context.js';
import { newId } from '../lib/ids.js';
import { ensureAdmin } from './auth.js';
import { createProfile } from './profiles.js';
import { getSettings, updateSettings } from './settings.js';

/** Ensures reference data exists; on a completely empty database also seeds a starter household. */
export function seed(ctx: AppContext, opts: { demoHousehold?: boolean } = {}): void {
  ensureAdmin(ctx);
  if (!ctx.db.prepare("SELECT 1 FROM kv WHERE key = 'settings'").get()) updateSettings(ctx, getSettings(ctx));

  const insertBadge = ctx.db.prepare(
    'INSERT OR IGNORE INTO badge_definitions (id, name_ar, name_de, icon, rule) VALUES (?, ?, ?, ?, ?)',
  );
  for (const b of DEFAULT_BADGES) insertBadge.run(b.id, b.nameAr, b.nameDe, b.icon, b.rule);

  const hasRewards = ctx.db.prepare('SELECT 1 FROM rewards LIMIT 1').get();
  const hasProfiles = ctx.db.prepare('SELECT 1 FROM profiles LIMIT 1').get();
  if (!hasRewards && !hasProfiles) {
    const insertReward = ctx.db.prepare(
      'INSERT INTO rewards (id, name_ar, name_de, icon, cost, sort) VALUES (?, ?, ?, ?, ?, ?)',
    );
    DEFAULT_REWARDS.forEach((r, i) =>
      insertReward.run(newId('reward'), r.nameAr, r.nameDe, r.icon, r.cost, i),
    );
  }

  if (!hasProfiles && opts.demoHousehold !== false) {
    const base = defaultModules();
    createProfile(
      ctx,
      { name: { ar: 'الأب', de: 'Vater' }, role: 'admin', icon: '🛡️', theme: 'blue' },
      { modules: base },
    );
    createProfile(
      ctx,
      { name: { ar: 'الأم', de: 'Mutter' }, role: 'manager', icon: '💚', theme: 'green' },
      { modules: base },
    );
    createProfile(
      ctx,
      { name: { ar: 'البنت', de: 'Tochter' }, role: 'member', icon: '💗', theme: 'pink' },
      { modules: base },
    );
    createProfile(
      ctx,
      { name: { ar: 'الولد', de: 'Sohn' }, role: 'member', icon: '💙', theme: 'blue' },
      { modules: base },
    );
  }
}
