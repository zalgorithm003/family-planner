import { z } from 'zod';
import { CHECK_MODULES, PROFILE_COLORS, RECURRENCES, ROLES, TASK_KINDS, WEEK_STARTS } from './constants.js';
import { bi } from './modules.js';

const id = z.string().min(1).max(80);
const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
const emoji = z.string().max(16);

export const coinExchangeTierSchema = z.object({
  id: z.string().min(1).max(40),
  streakDays: z.number().int().min(0).max(400),
  weeklyCompletionPct: z.number().int().min(0).max(100),
  discountPct: z.number().int().min(1).max(50),
  match: z.enum(['all', 'any']),
});
export const coinExchangeSettingsSchema = z
  .object({
    enabled: z.boolean().default(true),
    starsPerCoin: z.number().int().min(1).max(1000).default(5),
    tiers: z
      .array(coinExchangeTierSchema)
      .max(8)
      .default([
        { id: 'consistent-1', streakDays: 7, weeklyCompletionPct: 80, discountPct: 10, match: 'any' },
        { id: 'consistent-2', streakDays: 14, weeklyCompletionPct: 95, discountPct: 20, match: 'any' },
      ]),
  })
  .default({
    enabled: true,
    starsPerCoin: 5,
    tiers: [
      { id: 'consistent-1', streakDays: 7, weeklyCompletionPct: 80, discountPct: 10, match: 'any' },
      { id: 'consistent-2', streakDays: 14, weeklyCompletionPct: 95, discountPct: 20, match: 'any' },
    ],
  });

/* -------------------------------- settings -------------------------------- */

export const settingsSchema = z.object({
  weekStart: z.enum(WEEK_STARTS).default('saturday'),
  timezone: z.string().min(1).max(64).default('Europe/Berlin'),
  leaderboardEnabled: z.boolean().default(true),
  rewardApprovalRequired: z.boolean().default(true),
  choreRotationDay: z.enum(WEEK_STARTS).default('saturday'),
  coinExchange: coinExchangeSettingsSchema,
  sleepMode: z
    .object({ enabled: z.boolean().default(false), start: hhmm.default('22:00'), end: hhmm.default('06:30') })
    .default({ enabled: false, start: '22:00', end: '06:30' }),
  weather: z
    .object({
      enabled: z.boolean().default(true),
      lat: z.number().min(-90).max(90).default(52.52),
      lon: z.number().min(-180).max(180).default(13.405),
      label: z.string().max(80).default('Berlin'),
    })
    .default({ enabled: true, lat: 52.52, lon: 13.405, label: 'Berlin' }),
  notifications: z
    .object({
      telegramBotToken: z.string().max(200).default(''),
      telegramChatId: z.string().max(80).default(''),
      webhookUrl: z.string().max(500).default(''),
    })
    .default({ telegramBotToken: '', telegramChatId: '', webhookUrl: '' }),
  donetick: z
    .object({ url: z.string().max(500).default(''), apiToken: z.string().max(300).default('') })
    .default({ url: '', apiToken: '' }),
  microsoft: z
    .object({
      clientId: z.string().max(100).default(''),
      clientSecret: z.string().max(300).default(''),
      tenant: z.string().max(100).default('common'),
      redirectUri: z.string().max(500).default(''),
    })
    .default({ clientId: '', clientSecret: '', tenant: 'common', redirectUri: '' }),
});
export type Settings = z.infer<typeof settingsSchema>;
export type CoinExchangeSettings = z.infer<typeof coinExchangeSettingsSchema>;

/** Secrets are never sent to clients; `*Set` flags say whether one is stored. */
export interface PublicSettings extends Omit<Settings, 'notifications' | 'donetick' | 'microsoft'> {
  notifications: { telegramChatId: string; webhookUrl: string; telegramBotTokenSet: boolean };
  donetick: { url: string; apiTokenSet: boolean };
  microsoft: { clientId: string; tenant: string; redirectUri: string; clientSecretSet: boolean };
}

export const settingsUpdateSchema = z.object({
  weekStart: z.enum(WEEK_STARTS).optional(),
  timezone: z.string().min(1).max(64).optional(),
  leaderboardEnabled: z.boolean().optional(),
  rewardApprovalRequired: z.boolean().optional(),
  choreRotationDay: z.enum(WEEK_STARTS).optional(),
  coinExchange: coinExchangeSettingsSchema.unwrap().partial().optional(),
  sleepMode: z.object({ enabled: z.boolean(), start: hhmm, end: hhmm }).optional(),
  weather: settingsSchema.shape.weather.unwrap().partial().optional(),
  notifications: settingsSchema.shape.notifications.unwrap().partial().optional(),
  donetick: settingsSchema.shape.donetick.unwrap().partial().optional(),
  microsoft: settingsSchema.shape.microsoft.unwrap().partial().optional(),
});
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;

/* --------------------------------- inputs --------------------------------- */

export const pinSchema = z.string().regex(/^\d{4,8}$/, 'PIN must be 4-8 digits');
export const loginInput = z.object({ pin: pinSchema });
export const changePinInput = z.object({ newPin: pinSchema });

export const profileInput = z.object({
  name: bi,
  role: z.enum(ROLES),
  icon: emoji,
  theme: z.enum(PROFILE_COLORS),
});
export const profileUpdateInput = profileInput.partial();

export const taskCreateInput = z.object({
  profileId: id,
  kind: z.enum(TASK_KINDS).default('timeline'),
  time: z.string().max(30).default(''),
  title: bi,
  icon: emoji.default('✅'),
  recurrence: z.enum(RECURRENCES).default('daily'),
  starReward: z.number().int().min(0).max(1000).default(1),
  coinReward: z.number().int().min(0).max(100000).default(0),
  pluginId: id.nullable().optional(),
  assigneeIds: z.array(id).max(20).optional(),
  claimable: z.boolean().default(false),
});
export const taskUpdateInput = z.object({
  time: z.string().max(30).optional(),
  title: bi.optional(),
  icon: emoji.optional(),
  recurrence: z.enum(RECURRENCES).optional(),
  starReward: z.number().int().min(0).max(1000).optional(),
  coinReward: z.number().int().min(0).max(100000).optional(),
  pluginId: id.nullable().optional(),
  assigneeIds: z.array(id).max(20).optional(),
  claimable: z.boolean().optional(),
  rotationPool: z.array(id).max(20).optional(),
});
export const taskOrderInput = z.object({ taskIds: z.array(id).min(1).max(200) });
export const pluginInput = z.object({
  name: z.string().trim().min(1).max(60),
  source: z.string().min(1).max(32768),
});
export const taskStateInput = z.object({
  done: z.boolean(),
  photo: z.string().max(200).nullable().optional(),
});
export const taskClaimInput = z.object({ profileId: id });

export const habitInput = z.object({ name: bi, icon: emoji.default('⭐') });
export const habitCheckInput = z.object({ checked: z.boolean() });

export const checkInput = z.object({
  module: z.enum(CHECK_MODULES),
  itemKey: z.string().min(1).max(40),
  date: dateKeySchema,
  checked: z.boolean(),
});

export const rewardInput = z.object({ name: bi, icon: emoji, cost: z.number().int().min(1).max(100000) });
export const redemptionInput = z.object({ profileId: id, rewardId: id });
export const redemptionDecisionInput = z.object({ approve: z.boolean() });
export const grantCoinsInput = z.object({
  profileId: id,
  amount: z.number().int().min(-100000).max(100000),
  note: z.string().max(200).optional(),
});
export const coinExchangeInput = z.object({
  profileId: id,
  coins: z.number().int().min(1).max(100000),
});
export const coinExchangeQuoteQuery = z.object({ coins: z.coerce.number().int().min(1).max(100000).default(1) });
export const allowanceInput = z.object({
  weeklyAmount: z.number().int().min(0).max(100000),
  autoGrant: z.boolean(),
});

export const weekQuery = z.object({ date: dateKeySchema.optional() });
export const historyQuery = z.object({ days: z.coerce.number().int().min(1).max(366).default(14) });

export const msConfigInput = z.object({
  clientId: z.string().max(100).optional(),
  clientSecret: z.string().max(300).optional(),
  tenant: z.string().max(100).optional(),
  redirectUri: z.string().max(500).optional(),
});

export { dateKeySchema };

export type TaskCreateInput = z.infer<typeof taskCreateInput>;
export type TaskUpdateInput = z.infer<typeof taskUpdateInput>;
export type ProfileInput = z.infer<typeof profileInput>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateInput>;
export type HabitInput = z.infer<typeof habitInput>;
export type RewardInput = z.infer<typeof rewardInput>;
export type CheckInput = z.infer<typeof checkInput>;
