import { useMemo } from 'react';
import { addDays } from '@planner/shared';
import { useHistory, useWeeklyReport } from '../api/hooks';
import { Avatar, Loading, ProgressRing } from '../components/ui';
import { useI18n } from '../i18n';
import { useCurrent } from '../lib/current';

function Trend({ points }: { points: number[] }) {
  const w = 220;
  const h = 56;
  if (points.length < 2) return null;
  const step = w / (points.length - 1);
  const d = points
    .map(
      (p, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${(h - (p / 100) * (h - 6) - 3).toFixed(1)}`,
    )
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      height={h}
      role="img"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <path
        d={d}
        fill="none"
        stroke="var(--c)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ReportsPage() {
  const { t, text, lang } = useI18n();
  const { boot, profiles } = useCurrent();
  const report = useWeeklyReport();
  const history = useHistory(14);

  const trends = useMemo(() => {
    const today = boot.data?.today;
    const map = new Map<string, number[]>();
    if (!today) return map;
    for (const p of profiles) {
      map.set(
        p.id,
        Array.from(
          { length: 14 },
          (_, i) =>
            history.data?.find((h) => h.profileId === p.id && h.date === addDays(today, i - 13))?.pct ?? 0,
        ),
      );
    }
    return map;
  }, [boot.data?.today, profiles, history.data]);

  if (boot.isLoading || report.isLoading) return <Loading />;
  const rows = report.data ?? [];
  const ranking = [...rows].sort((a, b) => b.stars - a.stars);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('rep.title')}</h1>
          <p>{t('rep.subtitle')}</p>
        </div>
      </div>
      <div className="grid-auto">
        {rows.map((r) => {
          const p = profiles.find((x) => x.id === r.profileId);
          if (!p) return null;
          return (
            <div key={r.profileId} className="card stack" data-color={p.theme}>
              <div className="row">
                <Avatar profile={p} size={44} />
                <h2 className="grow">{text(p.name)}</h2>
                <ProgressRing pct={r.avgCompletionPct} size={64} stroke={7} />
              </div>
              <div className="stats">
                <div className="stat">
                  ⭐ {r.stars}
                  <small>{t('common.stars')}</small>
                </div>
                <div className="stat">
                  🪙 {r.coins}
                  <small>{t('common.coins')}</small>
                </div>
                <div className="stat">
                  🎁 {r.redemptions}
                  <small>{t('rep.redemptions')}</small>
                </div>
              </div>
              <div>
                <small>{t('rep.trend')}</small>
                <Trend points={trends.get(r.profileId) ?? []} />
              </div>
              {r.badges.length > 0 && (
                <div>
                  <small>{t('rep.badges')}</small>
                  <div className="badge-row">
                    {r.badges.map((b) => {
                      const def = boot.data?.badges.find((x) => x.id === b.id);
                      return def ? (
                        <span key={b.id} title={lang === 'de' ? def.nameDe : def.nameAr}>
                          {def.icon}
                        </span>
                      ) : null;
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {boot.data?.settings.leaderboardEnabled && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2 className="card-title">🏆 {t('rep.leaderboard')}</h2>
          <ol className="stack" style={{ paddingInlineStart: 0, listStyle: 'none', margin: 0 }}>
            {ranking.map((r, i) => {
              const p = profiles.find((x) => x.id === r.profileId);
              return p ? (
                <li key={r.profileId} className="tag-row" data-color={p.theme}>
                  <span className="row">
                    <b>{['🥇', '🥈', '🥉'][i] ?? i + 1}</b>
                    <Avatar profile={p} size={34} />
                    {text(p.name)}
                  </span>
                  <b>⭐ {r.stars}</b>
                </li>
              ) : null;
            })}
          </ol>
        </div>
      )}
    </>
  );
}
