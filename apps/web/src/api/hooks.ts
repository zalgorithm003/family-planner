import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type {
  AuditEntryDTO,
  AdminPluginDTO,
  BackupInfo,
  BadgeDefinition,
  BootstrapDTO,
  CheckInput,
  CoinExchangeQuoteDTO,
  DashboardRotationDTO,
  HabitInput,
  HistoryPointDTO,
  ModuleKey,
  PluginDTO,
  PluginInput,
  PlanDTO,
  ProfileDTO,
  ProfileInput,
  PublicSettings,
  RedemptionDTO,
  RewardInput,
  SettingsUpdate,
  TaskCreateInput,
  TaskUpdateInput,
  WeatherDTO,
  WeeklyReportRow,
} from '@planner/shared';
import { api, upload } from './client';

export const qk = {
  bootstrap: ['bootstrap'] as const,
  plan: (id: string | null, date?: string) => ['plan', id, date ?? 'current'] as const,
  history: (days: number) => ['history', days] as const,
  report: ['report'] as const,
  redemptions: (id?: string) => ['redemptions', id ?? 'all'] as const,
  weather: ['weather'] as const,
  network: ['network'] as const,
  backups: ['backups'] as const,
  audit: ['audit'] as const,
  adminSettings: ['adminSettings'] as const,
  msStatus: ['msStatus'] as const,
  plugins: ['plugins'] as const,
  rotation: ['rotation'] as const,
};

export const useBootstrap = () =>
  useQuery({
    queryKey: qk.bootstrap,
    queryFn: () => api.get<BootstrapDTO>('/api/bootstrap'),
    staleTime: 30_000,
  });

export const usePlan = (profileId: string | null, date?: string) =>
  useQuery({
    queryKey: qk.plan(profileId, date),
    queryFn: () => api.get<PlanDTO>(`/api/profiles/${profileId}/plan${date ? `?date=${date}` : ''}`),
    enabled: !!profileId,
    staleTime: 15_000,
  });

export const useHistory = (days: number) =>
  useQuery({
    queryKey: qk.history(days),
    queryFn: () => api.get<HistoryPointDTO[]>(`/api/history?days=${days}`),
    staleTime: 60_000,
  });
export const useWeeklyReport = () =>
  useQuery({
    queryKey: qk.report,
    queryFn: () => api.get<WeeklyReportRow[]>('/api/reports/weekly'),
    staleTime: 60_000,
  });
export const useRedemptions = (profileId?: string) =>
  useQuery({
    queryKey: qk.redemptions(profileId),
    queryFn: () => api.get<RedemptionDTO[]>(`/api/redemptions${profileId ? `?profileId=${profileId}` : ''}`),
  });
export const useWeather = (enabled: boolean) =>
  useQuery({
    queryKey: qk.weather,
    queryFn: () => api.get<WeatherDTO>('/api/widgets/weather'),
    enabled,
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    retry: false,
  });
export const useNetwork = () =>
  useQuery({
    queryKey: qk.network,
    queryFn: () => api.get<{ online: boolean }>('/api/widgets/network'),
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: false,
  });
export const useDashboardRotation = (enabled = true) =>
  useQuery({
    queryKey: qk.rotation,
    queryFn: () => api.get<DashboardRotationDTO[]>('/api/widgets/rotation'),
    enabled,
    staleTime: 30_000,
  });
export const useCoinExchangeQuote = (profileId: string | null, coins: number) =>
  useQuery({
    queryKey: ['coinExchange', profileId, coins],
    queryFn: () =>
      api.get<CoinExchangeQuoteDTO>(`/api/profiles/${profileId}/coin-exchange?coins=${coins}`),
    enabled: !!profileId && Number.isInteger(coins) && coins > 0,
  });

/* ------------------------------ optimistic helpers ------------------------------ */

function patchPlans(qc: QueryClient, profileId: string, fn: (plan: PlanDTO) => PlanDTO): unknown {
  const snapshot = qc.getQueriesData<PlanDTO>({ queryKey: ['plan', profileId] });
  for (const [key, plan] of snapshot) if (plan) qc.setQueryData(key, fn(plan));
  return snapshot;
}
function restore(qc: QueryClient, snapshot: unknown): void {
  for (const [key, data] of snapshot as [readonly unknown[], PlanDTO | undefined][])
    qc.setQueryData(key, data);
}

interface BadgeResult {
  badges?: BadgeDefinition[];
}

/* --------------------------------- mutations --------------------------------- */

export function useSetTaskState(profileId: string, onBadges: (b: BadgeDefinition[]) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, done }: { taskId: string; done: boolean }) =>
      api.put<BadgeResult>(`/api/tasks/${taskId}/state`, { done }, { queue: true }),
    onMutate: ({ taskId, done }) =>
      patchPlans(qc, profileId, (p) => ({
        ...p,
        tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, done } : t)),
      })),
    onError: (_e, _v, snapshot) => restore(qc, snapshot),
    onSuccess: (res) => res.badges?.length && onBadges(res.badges),
    onSettled: () => void qc.invalidateQueries(),
  });
}

export function useSetHabitCheck(profileId: string, onBadges: (b: BadgeDefinition[]) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ habitId, date, checked }: { habitId: string; date: string; checked: boolean }) =>
      api.put<BadgeResult>(`/api/habits/${habitId}/checks/${date}`, { checked }, { queue: true }),
    onMutate: ({ habitId, date, checked }) =>
      patchPlans(qc, profileId, (p) => ({
        ...p,
        habits: p.habits.map((h) =>
          h.id === habitId
            ? {
                ...h,
                checkedDates: checked
                  ? [...new Set([...h.checkedDates, date])]
                  : h.checkedDates.filter((d) => d !== date),
              }
            : h,
        ),
      })),
    onError: (_e, _v, snapshot) => restore(qc, snapshot),
    onSuccess: (res) => res.badges?.length && onBadges(res.badges),
    onSettled: () => void qc.invalidateQueries(),
  });
}

export function useSetCheck(profileId: string, onBadges: (b: BadgeDefinition[]) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CheckInput) =>
      api.put<BadgeResult>(`/api/profiles/${profileId}/checks`, input, { queue: true }),
    onMutate: (input) =>
      patchPlans(qc, profileId, (p) => ({
        ...p,
        checks: input.checked
          ? [
              ...p.checks.filter(
                (c) => !(c.module === input.module && c.itemKey === input.itemKey && c.date === input.date),
              ),
              { module: input.module, itemKey: input.itemKey, date: input.date },
            ]
          : p.checks.filter(
              (c) => !(c.module === input.module && c.itemKey === input.itemKey && c.date === input.date),
            ),
      })),
    onError: (_e, _v, snapshot) => restore(qc, snapshot),
    onSuccess: (res) => res.badges?.length && onBadges(res.badges),
    onSettled: () => void qc.invalidateQueries(),
  });
}

/** A mutation that simply calls the API and refreshes everything. */
function useAction<V, R = unknown>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => void qc.invalidateQueries() });
}

export const useCreateTask = () => useAction((input: TaskCreateInput) => api.post('/api/tasks', input));
export const useUpdateTask = () =>
  useAction(({ id, ...patch }: { id: string } & TaskUpdateInput) => api.patch(`/api/tasks/${id}`, patch));
export const useDeleteTask = () => useAction((id: string) => api.del(`/api/tasks/${id}`));
export const useReorderTasks = () =>
  useAction(({ profileId, taskIds }: { profileId: string; taskIds: string[] }) =>
    api.put(`/api/profiles/${profileId}/tasks/order`, { taskIds }),
  );
export const useClaimTask = () =>
  useAction(({ id, profileId }: { id: string; profileId: string }) =>
    api.post(`/api/tasks/${id}/claim`, { profileId }),
  );
export const useTaskPhoto = () =>
  useAction(({ id, file }: { id: string; file: File }) => upload('POST', `/api/tasks/${id}/photo`, file));
export const usePlugins = () =>
  useQuery({ queryKey: qk.plugins, queryFn: () => api.get<PluginDTO[]>('/api/plugins') });
export const useCreateHabit = () =>
  useAction(({ profileId, ...input }: { profileId: string } & HabitInput) =>
    api.post(`/api/profiles/${profileId}/habits`, input),
  );
export const useDeleteHabit = () => useAction((id: string) => api.del(`/api/habits/${id}`));
export const useSaveModule = () =>
  useAction(({ profileId, module, data }: { profileId: string; module: ModuleKey; data: unknown }) =>
    api.put(`/api/profiles/${profileId}/modules/${module}`, data),
  );

export const useRedeem = () =>
  useAction((v: { profileId: string; rewardId: string }) => api.post<RedemptionDTO>('/api/redemptions', v));
export const useDecideRedemption = () =>
  useAction(({ id, approve }: { id: string; approve: boolean }) =>
    api.post(`/api/redemptions/${id}/decision`, { approve }),
  );
export const useSaveReward = () =>
  useAction(({ id, ...input }: { id?: string } & RewardInput) =>
    id ? api.put(`/api/rewards/${id}`, input) : api.post('/api/rewards', input),
  );
export const useDeleteReward = () => useAction((id: string) => api.del(`/api/rewards/${id}`));
export const useGrantCoins = () =>
  useAction((v: { profileId: string; amount: number; note?: string }) => api.post('/api/coins/grant', v));
export const useExchangeStars = () =>
  useAction((v: { profileId: string; coins: number }) => api.post('/api/coins/exchange', v));
export const useSetAllowance = () =>
  useAction(({ id, ...v }: { id: string; weeklyAmount: number; autoGrant: boolean }) =>
    api.put(`/api/profiles/${id}/allowance`, v),
  );

export const useSaveProfile = () =>
  useAction(({ id, ...input }: { id?: string } & ProfileInput) =>
    id
      ? api.patch<ProfileDTO>(`/api/admin/profiles/${id}`, input)
      : api.post<ProfileDTO>('/api/admin/profiles', input),
  );
export const useDeleteProfile = () => useAction((id: string) => api.del(`/api/admin/profiles/${id}`));
export const useUploadAvatar = () =>
  useAction(({ id, file }: { id: string; file: File }) =>
    upload('PUT', `/api/admin/profiles/${id}/avatar`, file),
  );

export const useAdminSettings = (enabled: boolean) =>
  useQuery({
    queryKey: qk.adminSettings,
    queryFn: () => api.get<PublicSettings>('/api/admin/settings'),
    enabled,
  });
export const useSaveSettings = () =>
  useAction((patch: SettingsUpdate) => api.put<PublicSettings>('/api/admin/settings', patch));
export const useBackups = (enabled: boolean) =>
  useQuery({ queryKey: qk.backups, queryFn: () => api.get<BackupInfo[]>('/api/admin/backups'), enabled });
export const useCreateBackup = () => useAction(() => api.post('/api/admin/backups'));
export const useRestoreBackup = () =>
  useAction((filename: string) => api.post('/api/admin/backups/restore', { filename }));
export const useAudit = (enabled: boolean) =>
  useQuery({ queryKey: qk.audit, queryFn: () => api.get<AuditEntryDTO[]>('/api/admin/audit'), enabled });
export const useUndoAudit = () => useAction((id: string) => api.post(`/api/admin/audit/${id}/undo`));
export const useChangePin = () => useAction((newPin: string) => api.post('/api/admin/pin', { newPin }));
export const useAdminPlugins = (enabled: boolean) =>
  useQuery({
    queryKey: ['adminPlugins'],
    queryFn: () => api.get<AdminPluginDTO[]>('/api/admin/plugins'),
    enabled,
  });
export const useSavePlugin = () =>
  useAction(({ id, ...input }: PluginInput & { id?: string }) =>
    id ? api.put(`/api/admin/plugins/${id}`, input) : api.post('/api/admin/plugins', input),
  );
export const useDeletePlugin = () =>
  useAction((id: string) => api.del(`/api/admin/plugins/${id}`));

export const useDonetickSync = () =>
  useAction((profileId: string) =>
    api.post<{ added: number; open: number }>('/api/integrations/donetick/sync', { profileId }),
  );
export const useMsStatus = (enabled: boolean) =>
  useQuery({
    queryKey: qk.msStatus,
    queryFn: () =>
      api.get<{ configured: boolean; linkedProfiles: string[] }>('/api/integrations/microsoft/status'),
    enabled,
  });
export const useMsSync = () =>
  useAction((profileId: string) =>
    api.post<{ synced: number }>('/api/integrations/microsoft/sync', { profileId }),
  );
