import type { DateKey } from './dates.js';
import type { PlanModules, Bi } from './modules.js';
import type { PublicSettings } from './schemas.js';
import type {
  BadgeRule,
  CheckModule,
  ProfileColor,
  Recurrence,
  RedemptionCurrency,
  RedemptionStatus,
  Role,
  TaskKind,
} from './constants.js';

export type { Bi };

export interface EarnedBadge {
  id: string;
  earnedAt: string;
}

export interface BadgeDefinition {
  id: string;
  nameAr: string;
  nameDe: string;
  icon: string;
  rule: BadgeRule;
}

export interface ProfileDTO {
  id: string;
  name: Bi;
  role: Role;
  icon: string;
  theme: ProfileColor;
  avatar: string | null;
  stars: number;
  coins: number;
  starTarget: number;
  allowance: { weeklyAmount: number; autoGrant: boolean };
  badges: EarnedBadge[];
  /** Today's timeline completion. */
  today: { done: number; total: number; pct: number };
  /** Longest currently running streak across tasks and habits. */
  streak: number;
}

export interface TaskDTO {
  id: string;
  profileId: string;
  kind: TaskKind;
  time: string;
  title: Bi;
  icon: string;
  recurrence: Recurrence;
  starReward: number;
  coinReward: number;
  done: boolean;
  streak: number;
  bestStreak: number;
  photo: string | null;
  claimable: boolean;
  pluginId: string | null;
  source: 'native' | 'donetick';
  externalId: string | null;
  assigneeIds: string[];
  rotationPool: string[];
  sort: number;
}

export interface PluginDTO {
  id: string;
  name: string;
  createdAt: string;
}

export interface AdminPluginDTO extends PluginDTO {
  source: string;
}

export interface CoinExchangeQuoteDTO {
  profileId: string;
  coins: number;
  starsCost: number;
  starsPerCoin: number;
  discountPercent: number;
  streakDays: number;
  weeklyCompletionPct: number;
}

export interface DashboardRotationDTO {
  taskId: string;
  profileId: string;
  title: Bi;
  icon: string;
  currentProfileId: string | null;
  nextProfileId: string;
  rotationPool: string[];
  nextRotationDate: DateKey;
}

export interface HabitDTO {
  id: string;
  profileId: string;
  name: Bi;
  icon: string;
  streak: number;
  bestStreak: number;
  /** Checked dates inside the requested week. */
  checkedDates: DateKey[];
}

export interface CheckDTO {
  module: CheckModule;
  itemKey: string;
  date: DateKey;
}

export interface PlanDTO {
  profile: ProfileDTO;
  tasks: TaskDTO[];
  habits: HabitDTO[];
  modules: PlanModules;
  checks: CheckDTO[];
  weekDates: DateKey[];
  today: DateKey;
}

export interface RewardDTO {
  id: string;
  name: Bi;
  icon: string;
  cost: number;
}

export interface RedemptionDTO {
  id: string;
  profileId: string;
  rewardId: string | null;
  rewardName: Bi;
  cost: number;
  currency: RedemptionCurrency;
  status: RedemptionStatus;
  createdAt: string;
  decidedAt: string | null;
}

export interface BootstrapDTO {
  settings: PublicSettings;
  profiles: ProfileDTO[];
  rewards: RewardDTO[];
  badges: BadgeDefinition[];
  today: DateKey;
  revision: number;
  mustChangePin: boolean;
}

export interface HistoryPointDTO {
  date: DateKey;
  profileId: string;
  done: number;
  total: number;
  pct: number;
  habitPct: number;
}

export interface WeeklyReportRow {
  profileId: string;
  avgCompletionPct: number;
  daysCounted: number;
  stars: number;
  coins: number;
  redemptions: number;
  badges: EarnedBadge[];
}

export interface WeatherDTO {
  enabled: boolean;
  label?: string;
  temperature?: number;
  weatherCode?: number;
  humidity?: number;
  windSpeed?: number;
  max?: number;
  min?: number;
}

export interface AuditEntryDTO {
  id: string;
  at: string;
  actor: string;
  type: string;
  summary: string;
  undoable: boolean;
}

export interface BackupInfo {
  filename: string;
  size: number;
  createdAt: string;
}

export interface WsEvent {
  type: 'changed';
  revision: number;
  scope: string;
}

export interface ApiError {
  error: string;
  message?: string;
}
