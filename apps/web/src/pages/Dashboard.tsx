import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { DashboardRotationDTO, ProfileDTO } from '@planner/shared';
import { useDashboardRotation, useRedemptions } from '../api/hooks';
import { Avatar, Loading, ProgressRing, Switch } from '../components/ui';
import { Clock, SyncBadge, WeatherWidget } from '../components/Widgets';
import { useI18n } from '../i18n';
import { useCurrent } from '../lib/current';
import {
  setPrefs,
  usePrefs,
  type DashboardSection,
  type DashboardStat,
  type DashboardWidget,
} from '../state/session';

export function Dashboard({ socketUp }: { socketUp: boolean }) {
  const { t, text, alt } = useI18n();
  const { boot, profiles, isAdmin } = useCurrent();
  const pending = useRedemptions();
  const prefs = usePrefs();
  const navigate = useNavigate();
  const [customizing, setCustomizing] = useState(false);
  const rotation = useDashboardRotation(prefs.dashboardVisible.includes('rotation'));
  const pendingCount = (pending.data ?? []).filter((r) => r.status === 'pending').length;

  if (boot.isLoading) return <Loading />;
  if (boot.isError)
    return (
      <div className="empty">
        {t('common.error')}{' '}
        <button className="btn" onClick={() => void boot.refetch()}>
          {t('common.retry')}
        </button>
      </div>
    );

  const open = (p: ProfileDTO) => {
    setPrefs({ activeProfileId: p.id });
    navigate('/planner');
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('dash.title')}</h1>
          <p>{t('dash.subtitle')}</p>
        </div>
        <div className="widgets">
          {prefs.dashboardVisible.includes('clock') && <Clock />}
          {prefs.dashboardVisible.includes('weather') && (
            <WeatherWidget enabled={boot.data?.settings.weather.enabled ?? false} />
          )}
          {prefs.dashboardVisible.includes('sync') && <SyncBadge socketUp={socketUp} />}
        </div>
        <button
          className="btn"
          onClick={() => setCustomizing((open) => !open)}
          aria-expanded={customizing}
        >
          ⚙️ {t('dash.customize')}
        </button>
      </div>

      {customizing && <DashboardCustomizer onClose={() => setCustomizing(false)} />}

      {prefs.dashboardVisible.includes('pending') && isAdmin && pendingCount > 0 && (
        <button
          className="card"
          style={{ marginBottom: 16, width: '100%', textAlign: 'start', fontWeight: 800 }}
          onClick={() => navigate('/admin')}
        >
          ⏳ {t('dash.pending', { n: pendingCount })}
        </button>
      )}

      {prefs.dashboardOrder
        .filter((section) => prefs.dashboardVisible.includes(section))
        .map((section) =>
          section === 'rotation' ? (
            <RotationOverview key={section} entries={rotation.data ?? []} profiles={profiles} />
          ) : profiles.length === 0 ? (
            <div className="empty" key={section}>
              {t('dash.empty')}
            </div>
          ) : (
            <div className="grid-auto" key={section}>
              {profiles.map((p) => (
                <button key={p.id} className="card person" data-color={p.theme} onClick={() => open(p)}>
                  <div className="person-head">
                    <Avatar profile={p} size={56} />
                    <div className="grow">
                      <h2>{text(p.name)}</h2>
                      <small>
                        {alt(p.name)} · {t(`role.${p.role}`)}
                      </small>
                    </div>
                    {prefs.dashboardStats.includes('today') && (
                      <ProgressRing pct={p.today.pct} label={`${p.today.pct}%`} />
                    )}
                  </div>
                  <div className="stats">
                    {prefs.dashboardStats.includes('stars') && (
                      <div className="stat">⭐ {p.stars}<small>{t('common.stars')}</small></div>
                    )}
                    {prefs.dashboardStats.includes('coins') && (
                      <div className="stat">🪙 {p.coins}<small>{t('common.coins')}</small></div>
                    )}
                    {prefs.dashboardStats.includes('streak') && (
                      <div className="stat">🔥 {p.streak}<small>{t('dash.streak')}</small></div>
                    )}
                    {prefs.dashboardStats.includes('today') && (
                      <div className="stat">✅ {p.today.done}/{p.today.total}<small>{t('dash.today')}</small></div>
                    )}
                  </div>
                  {prefs.dashboardStats.includes('stars') && (
                    <div className="bar" aria-hidden="true">
                      <i style={{ width: `${Math.min(100, (p.stars / p.starTarget) * 100)}%` }} />
                    </div>
                  )}
                  {prefs.dashboardStats.includes('badges') && p.badges.length > 0 && (
                    <div className="badge-row">
                      {p.badges.slice(0, 8).map((b) => <BadgeIcon key={b.id} id={b.id} />)}
                    </div>
                  )}
                </button>
              ))}
            </div>
          ),
        )}
    </>
  );
}

function DashboardCustomizer({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const prefs = usePrefs();
  const toggle = <T extends DashboardWidget | DashboardStat>(
    key: T,
    values: T[],
    setter: (next: T[]) => void,
  ) => setter(values.includes(key) ? values.filter((item) => item !== key) : [...values, key]);
  const move = (section: DashboardSection, direction: -1 | 1) => {
    const order = [...prefs.dashboardOrder];
    const index = order.indexOf(section);
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= order.length) return;
    [order[index], order[nextIndex]] = [order[nextIndex]!, order[index]!];
    setPrefs({ dashboardOrder: order });
  };
  const widgets: { key: DashboardWidget; label: string }[] = [
    { key: 'clock', label: t('dash.showClock') },
    { key: 'weather', label: t('dash.showWeather') },
    { key: 'sync', label: t('dash.showSync') },
    { key: 'pending', label: t('dash.showPending') },
    { key: 'members', label: t('dash.showMembers') },
    { key: 'rotation', label: t('dash.showRotation') },
  ];
  const stats: { key: DashboardStat; label: string }[] = [
    { key: 'stars', label: t('dash.showStars') },
    { key: 'coins', label: t('dash.showCoins') },
    { key: 'streak', label: t('dash.showStreak') },
    { key: 'today', label: t('dash.showToday') },
    { key: 'badges', label: t('dash.showBadges') },
  ];
  return (
    <section className="dashboard-customizer">
      <div className="row">
        <h2 className="grow">{t('dash.customize')}</h2>
        <button className="btn ghost sm" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>
      <div className="dashboard-customizer-grid">
        {widgets.map(({ key, label }) => (
          <Switch
            key={key}
            label={label}
            checked={prefs.dashboardVisible.includes(key)}
            onChange={() =>
              toggle(key, prefs.dashboardVisible, (next) => setPrefs({ dashboardVisible: next }))
            }
          />
        ))}
      </div>
      <h3>{t('dash.stats')}</h3>
      <div className="dashboard-customizer-grid">
        {stats.map(({ key, label }) => (
          <Switch
            key={key}
            label={label}
            checked={prefs.dashboardStats.includes(key)}
            onChange={() =>
              toggle(key, prefs.dashboardStats, (next) => setPrefs({ dashboardStats: next }))
            }
          />
        ))}
      </div>
      <h3>{t('dash.order')}</h3>
      {prefs.dashboardOrder.map((section, index) => (
        <div className="row" key={section}>
          <span className="grow">
            {section === 'members' ? t('dash.showMembers') : t('dash.showRotation')}
          </span>
          <button
            className="btn sm icon"
            disabled={index === 0}
            onClick={() => move(section, -1)}
            aria-label={t('task.moveUp')}
          >
            ↑
          </button>
          <button
            className="btn sm icon"
            disabled={index === prefs.dashboardOrder.length - 1}
            onClick={() => move(section, 1)}
            aria-label={t('task.moveDown')}
          >
            ↓
          </button>
        </div>
      ))}
    </section>
  );
}

function RotationOverview({
  entries,
  profiles,
}: {
  entries: DashboardRotationDTO[];
  profiles: ProfileDTO[];
}) {
  const { t, text, locale } = useI18n();
  const profileName = (id: string | null) => {
    const profile = profiles.find((item) => item.id === id);
    return profile ? text(profile.name) : t('dash.unassigned');
  };
  return (
    <section className="card rotation-overview">
      <h2 className="card-title">🔄 {t('dash.rotation')}</h2>
      {entries.length === 0 ? (
        <div className="empty">{t('dash.rotationNone')}</div>
      ) : (
        <div className="stack">
          {entries.map((entry) => (
            <div className="rotation-row" key={entry.taskId}>
              <b>{entry.icon} {text(entry.title)}</b>
              <span>{t('dash.rotationCurrent', { name: profileName(entry.currentProfileId) })}</span>
              <span>{t('dash.rotationNext', { name: profileName(entry.nextProfileId) })}</span>
              <small className="muted">
                {t('dash.rotationDate', {
                  date: new Date(`${entry.nextRotationDate}T12:00:00`).toLocaleDateString(locale, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'short',
                  }),
                })}
              </small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function BadgeIcon({ id }: { id: string }) {
  const { lang } = useI18n();
  const { boot } = useCurrent();
  const def = boot.data?.badges.find((b) => b.id === id);
  if (!def) return null;
  return <span title={lang === 'de' ? def.nameDe : def.nameAr}>{def.icon}</span>;
}
