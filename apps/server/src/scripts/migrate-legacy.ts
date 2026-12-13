/* eslint-disable @typescript-eslint/no-explicit-any -- the legacy JSON schema is untyped and versioned loosely */
/**
 * One-time import of the v7–v9 JSON data files (dashboard-state.json, history-log.json, admin.json, …)
 * into the new SQLite database.
 *
 *   npm run migrate:legacy -- --from <old data dir> --to ./data [--force]
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  TILE_KEYS,
  WEEK_START_TO_WEEKDAY,
  addDays,
  dateKey,
  defaultModules,
  weekDates,
  type ModuleKey,
  type PlanModules,
} from '@planner/shared';
import type { AppContext } from '../context.js';
import { EventBus, silentLogger } from '../context.js';
import { openDatabase } from '../db/connection.js';
import { systemClock } from '../lib/clock.js';
import { newId } from '../lib/ids.js';
import { seed } from '../services/seed.js';
import { updateSettings } from '../services/settings.js';
import { loadConfig } from '../config.js';

type L = any;

const DAY_NAMES: Record<string, number> = {
  السبت: 6,
  الأحد: 0,
  الإثنين: 1,
  الاثنين: 1,
  الثلاثاء: 2,
  الأربعاء: 3,
  الخميس: 4,
  الجمعة: 5,
  Samstag: 6,
  Sonntag: 0,
  Montag: 1,
  Dienstag: 2,
  Mittwoch: 3,
  Donnerstag: 4,
  Freitag: 5,
};
const FALLBACK_WEEKDAYS = [6, 0, 1, 2, 3, 4, 5];
const COLORS = new Set(['blue', 'green', 'pink', 'orange', 'purple', 'teal']);

const readJson = (file: string): L | null => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
};
const bi = (ar: unknown, de: unknown) => ({ ar: String(ar ?? ''), de: String(de ?? ar ?? '') });
const weekdayOfRow = (row: L, i: number): number =>
  DAY_NAMES[row.dayDe] ?? DAY_NAMES[row.day] ?? FALLBACK_WEEKDAYS[i % 7]!;

export interface MigrationReport {
  profiles: number;
  tasks: number;
  habits: number;
  redemptions: number;
  snapshots: number;
  warnings: string[];
}

export function migrateLegacy(ctx: AppContext, legacyDir: string): MigrationReport {
  const state = readJson(path.join(legacyDir, 'dashboard-state.json'));
  if (!state?.profiles || !state?.sheets) throw new Error(`No usable dashboard-state.json in ${legacyDir}`);
  const history = readJson(path.join(legacyDir, 'history-log.json')) ?? { days: {} };
  const admin = readJson(path.join(legacyDir, 'admin.json'));
  const ms = readJson(path.join(legacyDir, 'ms-config.json'));
  const warnings: string[] = [];
  const report: MigrationReport = {
    profiles: 0,
    tasks: 0,
    habits: 0,
    redemptions: 0,
    snapshots: 0,
    warnings,
  };

  const settings = state.settings ?? {};
  updateSettings(ctx, {
    weekStart: settings.weekStart ?? 'saturday',
    leaderboardEnabled: settings.leaderboardEnabled ?? true,
    rewardApprovalRequired: settings.rewardApprovalRequired ?? true,
    choreRotationDay: settings.choreRotationDay ?? 'saturday',
    sleepMode: settings.sleepMode,
    weather: settings.weather,
    notifications: {
      telegramBotToken: settings.notifications?.telegramBotToken ?? '',
      telegramChatId: settings.notifications?.telegramChatId ?? '',
      webhookUrl: settings.notifications?.emailWebhookUrl ?? '',
    },
    donetick: { url: settings.donetick?.url ?? '', apiToken: settings.donetick?.apiToken ?? '' },
    microsoft: ms
      ? {
          clientId: ms.clientId ?? '',
          clientSecret: ms.clientSecret ?? '',
          tenant: ms.tenant ?? 'common',
          redirectUri: ms.redirectUri ?? '',
        }
      : undefined,
  });
  const tz = 'Europe/Berlin';
  const today = dateKey(new Date(), tz);
  const anchor = state.lastUpdated ? dateKey(new Date(state.lastUpdated), tz) : today;
  const firstWd =
    WEEK_START_TO_WEEKDAY[(settings.weekStart ?? 'saturday') as keyof typeof WEEK_START_TO_WEEKDAY];
  const anchorWeek = weekDates(anchor, firstWd);
  const dateForWeekday = (wd: number) =>
    anchorWeek.find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === wd) ?? anchor;

  const db = ctx.db;
  const insertTask = db.prepare(
    `INSERT INTO tasks (id, profile_id, kind, time_label, title_ar, title_de, icon, recurrence, claimable, photo, source, external_id, ms_task_id, rotation_pool, last_rotation_week, created_on, sort)
     VALUES (@id, @profile_id, @kind, @time_label, @title_ar, @title_de, @icon, @recurrence, @claimable, @photo, @source, @external_id, @ms_task_id, @rotation_pool, @last_rotation_week, @created_on, @sort)`,
  );
  const insertAssignee = db.prepare(
    'INSERT OR IGNORE INTO task_assignees (task_id, profile_id) VALUES (?, ?)',
  );
  const insertCompletion = db.prepare(
    'INSERT OR IGNORE INTO task_completions (task_id, date, completed_by) VALUES (?, ?, ?)',
  );
  const insertCheck = db.prepare(
    'INSERT OR IGNORE INTO checks (profile_id, module, item_key, date) VALUES (?, ?, ?, ?)',
  );
  const profileIds = new Set<string>((state.profiles as L[]).map((p) => p.id));

  const importTask = (profileId: string, kind: 'timeline' | 'chore', t: L, i: number) => {
    const id = String(t.id ?? newId('task'));
    const done = !!t.done;
    const recurrence = ['none', 'daily', 'weekly', 'monthly'].includes(t.recurrence)
      ? t.recurrence
      : kind === 'chore'
        ? 'daily'
        : 'daily';
    insertTask.run({
      id: `${profileId}:${id}`,
      profile_id: profileId,
      kind,
      time_label: kind === 'timeline' ? String(t.time ?? '') : '',
      title_ar: String(t.taskAr ?? t.text ?? ''),
      title_de: String(t.taskDe ?? t.textDe ?? t.taskAr ?? t.text ?? ''),
      icon: String(t.icon ?? (kind === 'chore' ? '🧹' : '✅')),
      recurrence,
      claimable: t.claimable ? 1 : 0,
      photo: typeof t.photo === 'string' && t.photo.startsWith('/uploads/') ? t.photo : null,
      source: t.source === 'donetick' ? 'donetick' : 'native',
      external_id: t.donetickId ? String(t.donetickId) : null,
      ms_task_id: t.msTaskId ?? null,
      rotation_pool: JSON.stringify((t.rotationPool ?? []).filter((x: string) => profileIds.has(x))),
      last_rotation_week: t.lastRotationWeek ?? null,
      created_on: today,
      sort: i,
    });
    const assignees: string[] = (t.assignedTo ?? []).filter((x: string) => profileIds.has(x));
    for (const a of assignees.length ? assignees : [profileId]) insertAssignee.run(`${profileId}:${id}`, a);
    // Rebuild completion history from the stored flag and streak counters.
    const last: string = t.lastCompletedDate ?? (done ? String(t.lastReset ?? today) : '');
    if (last && (done || (t.streak ?? 0) > 0)) {
      const streak = Math.max(t.streak ?? 0, done ? 1 : 0);
      for (let k = 0; k < streak; k++)
        insertCompletion.run(`${profileId}:${id}`, addDays(last, -k), profileId);
    }
    report.tasks++;
  };

  db.transaction(() => {
    db.pragma('defer_foreign_keys = ON');

    // Rewards (ids preserved so redemption history keeps its link).
    const insertReward = db.prepare(
      'INSERT OR REPLACE INTO rewards (id, name_ar, name_de, icon, cost, sort) VALUES (?, ?, ?, ?, ?, ?)',
    );
    db.prepare('DELETE FROM rewards').run();
    (state.globalRewards ?? []).forEach((r: L, i: number) =>
      insertReward.run(
        String(r.id),
        r.nameAr ?? '',
        r.nameDe ?? r.nameAr ?? '',
        r.icon ?? '🎁',
        r.cost ?? 10,
        i,
      ),
    );
    const rewardIds = new Set<string>((state.globalRewards ?? []).map((r: L) => String(r.id)));

    (state.profiles as L[]).forEach((p, sort) => {
      const sheet: L | undefined = (state.sheets as L[]).find(
        (s) => s.id === p.sheetId || s.ownerProfileId === p.id,
      );
      if (!sheet) warnings.push(`Profile ${p.id} has no plan sheet — imported with an empty plan.`);
      const theme = COLORS.has(p.theme) ? p.theme : 'blue';
      db.prepare(
        'INSERT INTO profiles (id, name_ar, name_de, role, icon, theme, avatar, star_target, allowance_amount, allowance_auto, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        p.id,
        p.name ?? '',
        p.nameDe ?? p.name ?? '',
        ['admin', 'manager', 'member'].includes(p.role) ? p.role : 'member',
        p.icon ?? '⭐',
        theme,
        typeof p.avatar === 'string' && p.avatar.startsWith('/uploads/') ? p.avatar : null,
        sheet?.stars?.target ?? 50,
        sheet?.allowance?.weeklyAmount ?? 0,
        sheet?.allowance?.autoGrant ? 1 : 0,
        sort,
        new Date().toISOString(),
      );
      report.profiles++;

      const modules: Partial<PlanModules> = {};
      if (sheet) {
        const rows = <T>(list: L[] | undefined, map: (r: L) => T) =>
          (list ?? []).map((r, i) => ({ weekday: weekdayOfRow(r, i), ...map(r) }));
        modules.header = {
          title: bi(sheet.profile?.titleAr, sheet.profile?.titleDe),
          subtitle: bi(sheet.profile?.subtitleAr, sheet.profile?.subtitleDe),
          motto: bi(sheet.profile?.motto, sheet.profile?.mottoDe),
        };
        if (sheet.studyPlanner) {
          const meta: Record<string, [string, string, string]> = {
            german: ['الألمانية', 'Deutsch', '#0284c7'],
            math: ['الرياضيات', 'Mathematik', '#ea580c'],
            english: ['الإنجليزية', 'Englisch', '#9333ea'],
            arabic: ['العربية', 'Arabisch', '#16a34a'],
          };
          modules.study = {
            subjects: Object.entries(sheet.studyPlanner).map(([key, s]: [string, any]) => ({
              key,
              label: bi(meta[key]?.[0] ?? key, meta[key]?.[1] ?? key),
              color: meta[key]?.[2] ?? '#0284c7',
              target: bi(s.target, s.targetDe),
              goal: bi(s.goal, s.goalDe),
            })),
          };
        }
        if (sheet.quranHifz)
          modules.quran = {
            rows: rows(sheet.quranHifz, (r) => ({
              child: bi(r.child, r.childDe),
              review: bi(r.review, r.reviewDe),
            })),
          };
        if (sheet.sportsLog)
          modules.sports = {
            rows: rows(sheet.sportsLog, (r) => ({ activity: bi(r.activity, r.activityDe) })),
          };
        if (sheet.hobbies)
          modules.hobbies = {
            rows: rows(sheet.hobbies, (r) => ({
              activity: bi(r.activity, r.activityDe),
              icon: String(r.icon ?? '⭐'),
            })),
          };
        if (sheet.drivingTheory?.days)
          modules.driving = {
            rows: rows(sheet.drivingTheory.days, (r) => ({ questions: bi(r.questions, r.questionsDe) })),
          };
        if (sheet.mealMatrix)
          modules.meals = {
            rows: rows(sheet.mealMatrix, (r) => ({
              lunch: bi(r.lunch, r.lunchDe),
              dinner: bi(r.dinner, r.dinnerDe),
            })),
          };
        if (sheet.homeChores?.weekly)
          modules.weeklyChores = {
            rows: rows(sheet.homeChores.weekly, (r) => ({ task: bi(r.task, r.taskDe) })),
          };
        if (sheet.weeklyReadingBoth)
          modules.reading = {
            rows: rows(sheet.weeklyReadingBoth, (r) => ({
              arabic: String(r.ar ?? ''),
              german: String(r.de ?? ''),
            })),
          };
        if (sheet.alarms)
          modules.alarms = {
            items: sheet.alarms.map((a: L, i: number) => ({
              id: String(a.id ?? `al${i}`),
              time: String(a.time),
              label: bi(a.label, a.labelDe),
              icon: String(a.icon ?? '⏰'),
              notify: a.notify !== false,
            })),
          };
        if (sheet.balanceRule) {
          const b = sheet.balanceRule;
          modules.balance = {
            self: { ar: b.self ?? [], de: b.selfDe ?? [] },
            family: { ar: b.family ?? [], de: b.familyDe ?? [] },
            soul: { ar: b.soul ?? [], de: b.soulDe ?? [] },
          };
        }
        if (sheet.motivation)
          modules.motivation = {
            verse: bi(sheet.motivation.verse, sheet.motivation.verseDe),
            verseRef: bi(sheet.motivation.verseRef, sheet.motivation.verseRefDe),
            quote: bi(sheet.motivation.quote, sheet.motivation.quoteDe),
            quoteRef: bi(sheet.motivation.quoteRef, sheet.motivation.quoteRefDe),
          };
        const order = (sheet.tileOrder ?? []).filter((k: string) =>
          (TILE_KEYS as readonly string[]).includes(k),
        );
        if (order.length)
          modules.layout = {
            tileOrder: [...new Set([...order, ...TILE_KEYS])] as PlanModules['layout']['tileOrder'],
            hiddenTileKeys: [],
          };
      }
      const put = db.prepare('INSERT INTO profile_modules (profile_id, module, data) VALUES (?, ?, ?)');
      for (const [key, value] of Object.entries({ ...defaultModules(), ...modules }))
        put.run(p.id, key as ModuleKey, JSON.stringify(value));

      if (!sheet) return;
      (sheet.timeline ?? []).forEach((t: L, i: number) => importTask(p.id, 'timeline', t, i));
      (sheet.homeChores?.daily ?? []).forEach((c: L, i: number) =>
        importTask(p.id, 'chore', { ...c, taskAr: c.text, taskDe: c.textDe }, i),
      );

      (sheet.lifeHabits ?? []).forEach((h: L, i: number) => {
        const hid = `${p.id}:${h.id ?? newId('habit')}`;
        db.prepare(
          'INSERT INTO habits (id, profile_id, name_ar, name_de, icon, sort) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(hid, p.id, h.nameAr ?? '', h.nameDe ?? h.nameAr ?? '', h.icon ?? '⭐', i);
        (h.days ?? []).forEach((on: boolean, di: number) => {
          const date = anchorWeek[di];
          if (on && date && date <= today)
            db.prepare('INSERT OR IGNORE INTO habit_checks (habit_id, date) VALUES (?, ?)').run(hid, date);
        });
        const streak = sheet.streaks?.[h.id];
        if (streak?.current > 0 && streak.lastDate)
          for (let k = 0; k < streak.current; k++)
            db.prepare('INSERT OR IGNORE INTO habit_checks (habit_id, date) VALUES (?, ?)').run(
              hid,
              addDays(streak.lastDate, -k),
            );
        report.habits++;
      });

      Object.entries(sheet.studyPlanner ?? {}).forEach(([key, s]: [string, any]) =>
        (s.doneDays ?? []).forEach(
          (v: number, di: number) =>
            v && anchorWeek[di] && insertCheck.run(p.id, 'study', key, anchorWeek[di]),
        ),
      );
      (sheet.sportsLog ?? []).forEach(
        (r: L, i: number) =>
          r.status &&
          insertCheck.run(p.id, 'sports', String(weekdayOfRow(r, i)), dateForWeekday(weekdayOfRow(r, i))),
      );
      (sheet.drivingTheory?.days ?? []).forEach(
        (r: L, i: number) =>
          r.reviewed &&
          insertCheck.run(p.id, 'driving', String(weekdayOfRow(r, i)), dateForWeekday(weekdayOfRow(r, i))),
      );
      const keys = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
      (sheet.spiritual?.prayers ?? []).forEach(
        (pr: L, i: number) => pr.done && keys[i] && insertCheck.run(p.id, 'spiritual', keys[i], anchor),
      );
      if (sheet.spiritual?.azkarMorning) insertCheck.run(p.id, 'spiritual', 'azkarMorning', anchor);
      if (sheet.spiritual?.azkarEvening) insertCheck.run(p.id, 'spiritual', 'azkarEvening', anchor);

      // Balances carry over as opening ledger entries — the legacy numbers are already net of past redemptions.
      const stars = sheet.stars?.earned ?? 0;
      const coins = sheet.coins?.balance ?? 0;
      if (stars)
        db.prepare(
          "INSERT INTO ledger (profile_id, kind, amount, reason, ref, created_at) VALUES (?, 'star', ?, 'legacy-import', 'legacy-balance', ?)",
        ).run(p.id, stars, new Date().toISOString());
      if (coins)
        db.prepare(
          "INSERT INTO ledger (profile_id, kind, amount, reason, ref, created_at) VALUES (?, 'coin', ?, 'legacy-import', 'legacy-balance', ?)",
        ).run(p.id, coins, new Date().toISOString());
      for (const b of sheet.badges ?? [])
        db.prepare(
          'INSERT OR IGNORE INTO profile_badges (profile_id, badge_id, earned_at) SELECT ?, id, ? FROM badge_definitions WHERE id = ?',
        ).run(p.id, b.earnedAt ?? new Date().toISOString(), b.id);
      if (ms?.tokens?.[p.id]) {
        const t = ms.tokens[p.id];
        db.prepare(
          'INSERT OR REPLACE INTO ms_tokens (profile_id, access_token, refresh_token, expires_at, list_id) VALUES (?, ?, ?, ?, ?)',
        ).run(p.id, t.accessToken, t.refreshToken, t.expiresAt ?? 0, sheet.msToDo?.listId ?? null);
      }
    });

    for (const r of state.redemptions ?? []) {
      if (!profileIds.has(r.profileId)) continue;
      db.prepare(
        'INSERT OR IGNORE INTO redemptions (id, profile_id, reward_id, reward_name_ar, reward_name_de, cost, status, created_at, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        String(r.id),
        r.profileId,
        rewardIds.has(String(r.rewardId)) ? String(r.rewardId) : null,
        r.rewardNameAr ?? '',
        r.rewardNameDe ?? r.rewardNameAr ?? '',
        r.cost ?? 0,
        ['pending', 'approved', 'denied'].includes(r.status) ? r.status : 'approved',
        r.timestamp ?? new Date().toISOString(),
        r.status === 'pending' ? null : (r.timestamp ?? null),
      );
      report.redemptions++;
    }

    for (const [date, perProfile] of Object.entries<L>(history.days ?? {})) {
      for (const [pid, rec] of Object.entries<L>(perProfile)) {
        if (!profileIds.has(pid)) continue;
        db.prepare(
          'INSERT OR REPLACE INTO daily_snapshots (date, profile_id, done, total, pct, habit_pct) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(date, pid, rec.completedTasks ?? 0, rec.totalTasks ?? 0, rec.pct ?? 0, rec.habitPct ?? 0);
        report.snapshots++;
      }
    }

    if (admin?.pinHash)
      db.prepare(
        "INSERT INTO kv (key, value) VALUES ('admin', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      ).run(JSON.stringify({ pinHash: admin.pinHash, mustChange: false }));
  })();

  // Photos and avatars referenced from imported records.
  const legacyUploads = path.join(legacyDir, 'uploads');
  if (fs.existsSync(legacyUploads))
    fs.cpSync(legacyUploads, path.join(ctx.config.dataDir, 'uploads'), { recursive: true });
  return report;
}

/* ---------------------------------- CLI ---------------------------------- */
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const flag = (name: string) => args[args.indexOf(name) + 1];
  const fromArg = flag('--from');
  if (!fromArg) {
    console.error('Usage: migrate-legacy --from <old data dir> [--to <data dir>] [--force]');
    process.exit(1);
  }
  const from = path.resolve(fromArg);
  const to = path.resolve(flag('--to') ?? './data');
  const config = { ...loadConfig(), dataDir: to };
  const db = openDatabase(path.join(to, 'planner.db'));
  const ctx: AppContext = { db, clock: systemClock, config, bus: new EventBus(), log: silentLogger };
  if (
    (db.prepare('SELECT COUNT(*) AS n FROM profiles').get() as { n: number }).n > 0 &&
    !args.includes('--force')
  ) {
    console.error(
      `Target database at ${to} already has profiles. Re-run with --force to wipe and re-import.`,
    );
    process.exit(1);
  }
  if (args.includes('--force'))
    for (const t of ['profiles', 'rewards', 'kv', 'badge_definitions', 'audit_log'])
      db.prepare(`DELETE FROM ${t}`).run();
  seed(ctx, { demoHousehold: false });
  const report = migrateLegacy(ctx, from);
  console.log(
    `Imported ${report.profiles} profiles, ${report.tasks} tasks, ${report.habits} habits, ${report.redemptions} redemptions, ${report.snapshots} history days.`,
  );
  for (const w of report.warnings) console.warn(`warning: ${w}`);
  db.close();
}
