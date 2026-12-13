import { settingsSchema, type PublicSettings, type Settings, type SettingsUpdate } from '@planner/shared';
import type { AppContext } from '../context.js';

const KEY = 'settings';

export function getSettings(ctx: AppContext): Settings {
  const row = ctx.db.prepare('SELECT value FROM kv WHERE key = ?').get(KEY) as { value: string } | undefined;
  let raw: unknown = {};
  if (row) {
    try {
      raw = JSON.parse(row.value);
    } catch {
      raw = {};
    }
  }
  const parsed = settingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : settingsSchema.parse({});
}

function save(ctx: AppContext, settings: Settings): void {
  ctx.db
    .prepare(
      'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    .run(KEY, JSON.stringify(settings));
}

/** Blank/absent secret fields keep the stored value so clients never need to echo secrets back. */
export function updateSettings(ctx: AppContext, patch: SettingsUpdate): Settings {
  const current = getSettings(ctx);
  const next = settingsSchema.parse({
    ...current,
    ...patch,
    sleepMode: { ...current.sleepMode, ...patch.sleepMode },
    weather: { ...current.weather, ...patch.weather },
    coinExchange: { ...current.coinExchange, ...patch.coinExchange },
    notifications: { ...current.notifications, ...patch.notifications },
    donetick: { ...current.donetick, ...patch.donetick },
    microsoft: { ...current.microsoft, ...patch.microsoft },
  });
  next.notifications.telegramBotToken =
    patch.notifications?.telegramBotToken || current.notifications.telegramBotToken;
  next.donetick.apiToken = patch.donetick?.apiToken || current.donetick.apiToken;
  next.microsoft.clientSecret = patch.microsoft?.clientSecret || current.microsoft.clientSecret;
  save(ctx, next);
  ctx.bus.emit('settings');
  return next;
}

export function toPublicSettings(s: Settings): PublicSettings {
  return {
    ...s,
    notifications: {
      telegramChatId: s.notifications.telegramChatId,
      webhookUrl: s.notifications.webhookUrl,
      telegramBotTokenSet: s.notifications.telegramBotToken !== '',
    },
    donetick: { url: s.donetick.url, apiTokenSet: s.donetick.apiToken !== '' },
    microsoft: {
      clientId: s.microsoft.clientId,
      tenant: s.microsoft.tenant,
      redirectUri: s.microsoft.redirectUri,
      clientSecretSet: s.microsoft.clientSecret !== '',
    },
  };
}

export const today = (ctx: AppContext): string => ctx.clock.today(getSettings(ctx).timezone);
