import type { AppContext } from '../context.js';

export type LedgerKind = 'star' | 'coin';

/** Idempotent when `ref` is given: the same (profile, kind, ref) can only be awarded once. */
export function award(
  ctx: AppContext,
  profileId: string,
  kind: LedgerKind,
  amount: number,
  reason: string,
  ref: string | null = null,
): boolean {
  const res = ctx.db
    .prepare(
      'INSERT OR IGNORE INTO ledger (profile_id, kind, amount, reason, ref, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(profileId, kind, amount, reason, ref, ctx.clock.now().toISOString());
  return res.changes > 0;
}

export function revoke(ctx: AppContext, profileId: string, kind: LedgerKind, ref: string): boolean {
  return (
    ctx.db
      .prepare('DELETE FROM ledger WHERE profile_id = ? AND kind = ? AND ref = ?')
      .run(profileId, kind, ref).changes > 0
  );
}

export function balance(ctx: AppContext, profileId: string, kind: LedgerKind): number {
  const row = ctx.db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM ledger WHERE profile_id = ? AND kind = ?')
    .get(profileId, kind) as { total: number };
  return row.total;
}

/** Stars ever earned (spending on rewards does not reduce it) — drives milestone badges. */
export function lifetimeStars(ctx: AppContext, profileId: string): number {
  const row = ctx.db
    .prepare(
      "SELECT COALESCE(SUM(amount), 0) AS total FROM ledger WHERE profile_id = ? AND kind = 'star' AND amount > 0",
    )
    .get(profileId) as { total: number };
  return row.total;
}

export function balances(ctx: AppContext): Map<string, { stars: number; coins: number }> {
  const rows = ctx.db
    .prepare('SELECT profile_id, kind, SUM(amount) AS total FROM ledger GROUP BY profile_id, kind')
    .all() as { profile_id: string; kind: LedgerKind; total: number }[];
  const map = new Map<string, { stars: number; coins: number }>();
  for (const r of rows) {
    const entry = map.get(r.profile_id) ?? { stars: 0, coins: 0 };
    if (r.kind === 'star') entry.stars = r.total;
    else entry.coins = r.total;
    map.set(r.profile_id, entry);
  }
  return map;
}
