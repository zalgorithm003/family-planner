import type Database from 'better-sqlite3';

/** Append-only. Each entry runs once, in order, inside a transaction (tracked via `PRAGMA user_version`). */
const MIGRATIONS: string[] = [
  /* 1 — initial schema */ `
  CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE profiles (
    id TEXT PRIMARY KEY,
    name_ar TEXT NOT NULL,
    name_de TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','manager','member')),
    icon TEXT NOT NULL,
    theme TEXT NOT NULL,
    avatar TEXT,
    star_target INTEGER NOT NULL DEFAULT 50,
    allowance_amount INTEGER NOT NULL DEFAULT 0,
    allowance_auto INTEGER NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE profile_modules (
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    module TEXT NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (profile_id, module)
  );

  CREATE TABLE tasks (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('timeline','chore')),
    time_label TEXT NOT NULL DEFAULT '',
    title_ar TEXT NOT NULL,
    title_de TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '✅',
    recurrence TEXT NOT NULL CHECK (recurrence IN ('none','daily','weekly','monthly')),
    claimable INTEGER NOT NULL DEFAULT 0,
    photo TEXT,
    source TEXT NOT NULL DEFAULT 'native',
    external_id TEXT,
    ms_task_id TEXT,
    rotation_pool TEXT NOT NULL DEFAULT '[]',
    last_rotation_week TEXT,
    created_on TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX idx_tasks_profile ON tasks(profile_id, kind, sort);

  CREATE TABLE task_assignees (
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, profile_id)
  );

  CREATE TABLE task_completions (
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    completed_by TEXT,
    PRIMARY KEY (task_id, date)
  );

  CREATE TABLE habits (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    name_ar TEXT NOT NULL,
    name_de TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '⭐',
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX idx_habits_profile ON habits(profile_id, sort);

  CREATE TABLE habit_checks (
    habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    PRIMARY KEY (habit_id, date)
  );

  CREATE TABLE checks (
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    module TEXT NOT NULL,
    item_key TEXT NOT NULL,
    date TEXT NOT NULL,
    PRIMARY KEY (profile_id, module, item_key, date)
  );

  CREATE TABLE ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('star','coin')),
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    ref TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (profile_id, kind, ref)
  );
  CREATE INDEX idx_ledger_profile ON ledger(profile_id, kind);

  CREATE TABLE rewards (
    id TEXT PRIMARY KEY,
    name_ar TEXT NOT NULL,
    name_de TEXT NOT NULL,
    icon TEXT NOT NULL,
    cost INTEGER NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE redemptions (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    reward_id TEXT REFERENCES rewards(id) ON DELETE SET NULL,
    reward_name_ar TEXT NOT NULL,
    reward_name_de TEXT NOT NULL,
    cost INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending','approved','denied')),
    created_at TEXT NOT NULL,
    decided_at TEXT
  );

  CREATE TABLE badge_definitions (
    id TEXT PRIMARY KEY,
    name_ar TEXT NOT NULL,
    name_de TEXT NOT NULL,
    icon TEXT NOT NULL,
    rule TEXT NOT NULL
  );

  CREATE TABLE profile_badges (
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    badge_id TEXT NOT NULL REFERENCES badge_definitions(id) ON DELETE CASCADE,
    earned_at TEXT NOT NULL,
    PRIMARY KEY (profile_id, badge_id)
  );

  CREATE TABLE daily_snapshots (
    date TEXT NOT NULL,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    done INTEGER NOT NULL,
    total INTEGER NOT NULL,
    pct INTEGER NOT NULL,
    habit_pct INTEGER NOT NULL,
    PRIMARY KEY (date, profile_id)
  );

  CREATE TABLE audit_log (
    id TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    type TEXT NOT NULL,
    summary TEXT NOT NULL,
    payload TEXT
  );
  CREATE INDEX idx_audit_at ON audit_log(at);

  CREATE TABLE admin_sessions (
    token_hash TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE ms_tokens (
    profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
    access_token TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    list_id TEXT
  );
  `,
  /* 2 — preserve redemption currency and add configurable task completion rewards */ `
  ALTER TABLE redemptions ADD COLUMN currency TEXT NOT NULL DEFAULT 'star' CHECK (currency IN ('star','coin'));
  ALTER TABLE tasks ADD COLUMN star_reward INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE tasks ADD COLUMN coin_reward INTEGER NOT NULL DEFAULT 0;
  `,
  /* 3 — isolated Python completion plugins */ `
  CREATE TABLE plugins (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  ALTER TABLE tasks ADD COLUMN plugin_id TEXT REFERENCES plugins(id) ON DELETE SET NULL;
  `,
];

export function migrate(db: Database.Database): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  for (let v = current; v < MIGRATIONS.length; v++) {
    const sql = MIGRATIONS[v] as string;
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
