import { useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { startRealtime } from './api/realtime';
import { useBootstrap } from './api/hooks';
import { Layout } from './components/Layout';
import { useI18n } from './i18n';
import { AdminPage } from './pages/Admin';
import { CalendarPage } from './pages/Calendar';
import { Dashboard } from './pages/Dashboard';
import { Planner } from './pages/Planner';
import { ReportsPage } from './pages/Reports';
import { RewardsPage } from './pages/Rewards';
import { SettingsPage } from './pages/Settings';
import { setPrefs, usePrefs } from './state/session';

/** Mirrors preferences onto <html> so CSS can react (theme, mode, direction, motion). */
function useDocumentPrefs() {
  const { theme, mode, motion } = usePrefs();
  const { lang, dir } = useI18n();
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'oled' || mode === 'dark' || (mode === 'system' && media.matches);
      root.dataset.mode = dark ? 'dark' : 'light';
      root.style.colorScheme = dark ? 'dark' : 'light';
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', dark ? '#0f172a' : '#eef2f7');
    };
    apply();
    media.addEventListener('change', apply);
    root.dataset.theme = theme;
    root.dataset.motion = motion;
    root.lang = lang;
    root.dir = dir;
    return () => media.removeEventListener('change', apply);
  }, [theme, mode, motion, lang, dir]);
}

export function App() {
  useDocumentPrefs();
  const qc = useQueryClient();
  const { data } = useBootstrap();
  const { activeProfileId } = usePrefs();
  const [socketUp, setSocketUp] = useState(false);

  useEffect(() => startRealtime(qc, setSocketUp), [qc]);

  // Make sure this device always acts as a profile that exists.
  useEffect(() => {
    if (data && data.profiles.length > 0 && !data.profiles.some((p) => p.id === activeProfileId))
      setPrefs({ activeProfileId: data.profiles[0]?.id ?? null });
  }, [data, activeProfileId]);

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard socketUp={socketUp} />} />
        <Route path="planner" element={<Planner />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="rewards" element={<RewardsPage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Dashboard socketUp={socketUp} />} />
      </Route>
    </Routes>
  );
}
