import { useSyncExternalStore } from 'react';
import type { Language, ThemeName } from '@planner/shared';

export type Mode = 'system' | 'light' | 'dark';
export type Motion = 'normal' | 'fast' | 'off';
export type DashboardSection = 'members' | 'rotation';
export type DashboardWidget = DashboardSection | 'clock' | 'weather' | 'sync' | 'pending';
export type DashboardStat = 'stars' | 'coins' | 'streak' | 'today' | 'badges';

export interface Prefs {
  lang: Language;
  theme: ThemeName;
  mode: Mode;
  motion: Motion;
  sound: boolean;
  /** The family member this device is currently acting as (also the plan being viewed). */
  activeProfileId: string | null;
  adminToken: string | null;
  dashboardOrder: DashboardSection[];
  dashboardVisible: DashboardWidget[];
  dashboardStats: DashboardStat[];
}

const KEY = 'planner.prefs.v1';
const defaults: Prefs = {
  lang: 'ar',
  theme: 'classic',
  mode: 'system',
  motion: 'normal',
  sound: true,
  activeProfileId: null,
  adminToken: null,
  dashboardOrder: ['members', 'rotation'],
  dashboardVisible: ['clock', 'weather', 'sync', 'pending', 'members', 'rotation'],
  dashboardStats: ['stars', 'coins', 'streak', 'today', 'badges'],
};

function load(): Prefs {
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) };
  } catch {
    return defaults;
  }
}

let state: Prefs = load();
const listeners = new Set<() => void>();

export const getPrefs = (): Prefs => state;

export function setPrefs(patch: Partial<Prefs>): void {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable (private mode) — keep in memory */
  }
  listeners.forEach((l) => l());
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getPrefs,
    getPrefs,
  );
}
