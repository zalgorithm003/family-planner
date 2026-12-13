import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { setPrefs, usePrefs } from '../state/session';

/** Admin PIN session: a bearer token kept in local prefs and verified against the server. */
export function useAdmin() {
  const { adminToken } = usePrefs();
  const qc = useQueryClient();
  const session = useQuery({
    queryKey: ['admin-session', adminToken],
    queryFn: () => api.get<{ valid: boolean; mustChangePin: boolean }>('/api/admin/session'),
    enabled: !!adminToken,
    staleTime: 60_000,
  });
  const isAdmin = !!adminToken && session.data?.valid !== false;

  return {
    isAdmin,
    mustChangePin: isAdmin && !!session.data?.mustChangePin,
    async login(pin: string): Promise<boolean> {
      try {
        const res = await api.post<{ token: string; mustChangePin: boolean }>('/api/admin/login', { pin });
        setPrefs({ adminToken: res.token });
        void qc.invalidateQueries();
        return true;
      } catch {
        return false;
      }
    },
    async logout(): Promise<void> {
      try {
        await api.post('/api/admin/logout');
      } finally {
        setPrefs({ adminToken: null });
        qc.removeQueries({ queryKey: ['adminSettings'] });
        void qc.invalidateQueries();
      }
    },
  };
}
