import fs from 'node:fs';
import path from 'node:path';
import type { BackupInfo } from '@planner/shared';
import type { AppContext } from '../context.js';
import { badRequest, notFound } from '../lib/errors.js';
import { today as todayKey } from './settings.js';

/** Tables in dependency order (parents first); reversed for deletes. `ledger` keeps its ids. */
const TABLES = [
  'profiles',
  'rewards',
  'badge_definitions',
  'profile_modules',
  'tasks',
  'task_assignees',
  'task_completions',
  'habits',
  'habit_checks',
  'checks',
  'ledger',
  'redemptions',
  'profile_badges',
  'daily_snapshots',
  'audit_log',
  'kv',
] as const;

interface Dump {
  format: 'family-planner-backup';
  version: 1;
  createdAt: string;
  tables: Record<string, Record<string, unknown>[]>;
}

const backupDir = (ctx: AppContext) => path.join(ctx.config.dataDir, 'backups');
const MAX_BACKUPS = 30;

export function exportDump(ctx: AppContext): Dump {
  const tables: Dump['tables'] = {};
  for (const t of TABLES) {
    const rows = ctx.db.prepare(`SELECT * FROM ${t}`).all() as Record<string, unknown>[];
    // The PIN hash never leaves the database via backups.
    tables[t] = t === 'kv' ? rows.filter((r) => r.key !== 'admin') : rows;
  }
  return { format: 'family-planner-backup', version: 1, createdAt: ctx.clock.now().toISOString(), tables };
}

export function importDump(ctx: AppContext, dump: unknown): void {
  const d = dump as Dump;
  if (!d || d.format !== 'family-planner-backup' || d.version !== 1 || typeof d.tables !== 'object')
    throw badRequest('invalid_backup');
  ctx.db.transaction(() => {
    ctx.db.pragma('defer_foreign_keys = ON');
    for (const t of [...TABLES].reverse()) {
      if (t === 'kv') ctx.db.prepare("DELETE FROM kv WHERE key != 'admin'").run();
      else ctx.db.prepare(`DELETE FROM ${t}`).run();
    }
    for (const t of TABLES) {
      for (const row of d.tables[t] ?? []) {
        if (t === 'kv' && row.key === 'admin') continue;
        const cols = Object.keys(row);
        ctx.db
          .prepare(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map((c) => `@${c}`).join(',')})`)
          .run(row);
      }
    }
  })();
  ctx.bus.emit('restore');
}

export function createBackup(ctx: AppContext, name?: string): BackupInfo {
  fs.mkdirSync(backupDir(ctx), { recursive: true });
  const filename = name ?? `planner-${todayKey(ctx)}.json`;
  const file = path.join(backupDir(ctx), filename);
  fs.writeFileSync(file, JSON.stringify(exportDump(ctx)));
  pruneBackups(ctx);
  const stat = fs.statSync(file);
  return { filename, size: stat.size, createdAt: stat.mtime.toISOString() };
}

/** One automatic backup per day. */
export function createDailyBackup(ctx: AppContext): void {
  const file = path.join(backupDir(ctx), `planner-${todayKey(ctx)}.json`);
  if (!fs.existsSync(file)) createBackup(ctx);
}

function pruneBackups(ctx: AppContext): void {
  const files = fs
    .readdirSync(backupDir(ctx))
    .filter((f) => /^planner-.*\.json$/.test(f))
    .sort();
  while (files.length > MAX_BACKUPS) fs.unlinkSync(path.join(backupDir(ctx), files.shift() as string));
}

export function listBackups(ctx: AppContext): BackupInfo[] {
  if (!fs.existsSync(backupDir(ctx))) return [];
  return fs
    .readdirSync(backupDir(ctx))
    .filter((f) => f.endsWith('.json'))
    .map((filename) => {
      const stat = fs.statSync(path.join(backupDir(ctx), filename));
      return { filename, size: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.filename.localeCompare(a.filename));
}

export function backupPath(ctx: AppContext, filename: string): string {
  const safe = path.basename(filename);
  const file = path.join(backupDir(ctx), safe);
  if (!fs.existsSync(file)) throw notFound('backup_not_found');
  return file;
}

export function restoreBackup(ctx: AppContext, filename: string): void {
  // Snapshot the current state first so a bad restore can itself be undone.
  createBackup(ctx, `planner-pre-restore-${ctx.clock.now().toISOString().replace(/[:.]/g, '-')}.json`);
  importDump(ctx, JSON.parse(fs.readFileSync(backupPath(ctx, filename), 'utf8')));
}
