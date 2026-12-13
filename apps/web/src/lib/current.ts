import type { ProfileDTO } from '@planner/shared';
import { useBootstrap } from '../api/hooks';
import { usePrefs } from '../state/session';
import { useAdmin } from './admin';

/** The profile this device acts as, plus what that role may edit. */
export function useCurrent() {
  const boot = useBootstrap();
  const { activeProfileId } = usePrefs();
  const { isAdmin } = useAdmin();
  const profiles = boot.data?.profiles ?? [];
  const active: ProfileDTO | undefined = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  return {
    boot,
    profiles,
    active,
    isAdmin,
    /** Managers and admins (or an unlocked admin session) may restructure plans. */
    canManage: isAdmin || active?.role === 'admin' || active?.role === 'manager',
  };
}
