import { describe, expect, it } from 'vitest';
import { exportDump, importDump } from '../src/services/backup.js';
import { award, balance } from '../src/services/ledger.js';
import { listProfiles } from '../src/services/profiles.js';
import { listTasks } from '../src/services/tasks.js';
import { makeCtx } from './helpers.js';

describe('backup', () => {
  it('round-trips the full state and keeps ledger balances', () => {
    const { ctx } = makeCtx();
    const kid = listProfiles(ctx)[3]!;
    award(ctx, kid.id, 'star', 7, 'x');
    const dump = JSON.parse(JSON.stringify(exportDump(ctx)));

    award(ctx, kid.id, 'star', 100, 'later');
    ctx.db.prepare('DELETE FROM tasks').run();
    expect(listTasks(ctx, kid.id)).toHaveLength(0);

    importDump(ctx, dump);
    expect(balance(ctx, kid.id, 'star')).toBe(7);
    expect(listTasks(ctx, kid.id).length).toBeGreaterThan(0);
    expect(listProfiles(ctx)).toHaveLength(4);
  });

  it('never exports or overwrites the admin PIN hash', () => {
    const { ctx } = makeCtx();
    const dump = exportDump(ctx);
    expect(dump.tables.kv!.some((r) => r.key === 'admin')).toBe(false);
    importDump(ctx, dump);
    expect(ctx.db.prepare("SELECT 1 FROM kv WHERE key = 'admin'").get()).toBeTruthy();
  });

  it('rejects malformed dumps', () => {
    const { ctx } = makeCtx();
    expect(() => importDump(ctx, { nope: true })).toThrow(/invalid_backup/);
  });
});
