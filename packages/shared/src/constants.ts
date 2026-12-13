export const ROLES = ['admin', 'manager', 'member'] as const;
export type Role = (typeof ROLES)[number];

export const THEMES = ['classic', 'lofi', 'oled', 'material', 'glass', 'forest', 'sunset', 'citrus'] as const;
export type ThemeName = (typeof THEMES)[number];

export const PROFILE_COLORS = ['blue', 'green', 'pink', 'orange', 'purple', 'teal'] as const;
export type ProfileColor = (typeof PROFILE_COLORS)[number];

export const RECURRENCES = ['none', 'daily', 'weekly', 'monthly'] as const;
export type Recurrence = (typeof RECURRENCES)[number];

export const LANGUAGES = ['ar', 'de'] as const;
export type Language = (typeof LANGUAGES)[number];

export const WEEK_STARTS = ['saturday', 'sunday', 'monday'] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];

export const TASK_KINDS = ['timeline', 'chore'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export const TILE_KEYS = [
  'timeline',
  'habits',
  'study',
  'spiritual',
  'sports',
  'hobbies',
  'driving',
  'meals',
  'chores',
  'reading',
  'alarms',
  'balance',
  'motivation',
  'customBlocks',
] as const;
export type TileKey = (typeof TILE_KEYS)[number];

export const PRAYER_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export const AZKAR_KEYS = ['azkarMorning', 'azkarEvening'] as const;

/** Modules whose per-day completion is tracked in the generic `checks` table. */
export const CHECK_MODULES = ['study', 'spiritual', 'sports', 'driving', 'quran', 'customBlocks'] as const;
export type CheckModule = (typeof CHECK_MODULES)[number];

/** Modules that earn a star when checked (worship is deliberately not gamified). */
export const STAR_MODULES: readonly CheckModule[] = ['study', 'sports', 'driving'];

export const REDEMPTION_STATUSES = ['pending', 'approved', 'denied'] as const;
export type RedemptionStatus = (typeof REDEMPTION_STATUSES)[number];

export const REDEMPTION_CURRENCIES = ['coin', 'star'] as const;
export type RedemptionCurrency = (typeof REDEMPTION_CURRENCIES)[number];

export type PluginInput = { name: string; source: string };

export const BADGE_RULES = [
  'streak-3',
  'streak-7',
  'streak-30',
  'stars-50',
  'stars-100',
  'perfect-day',
  'perfect-week',
] as const;
export type BadgeRule = (typeof BADGE_RULES)[number];

export const DEFAULT_ADMIN_PIN = '1234';
