import { useState } from 'react';
import { WEEK_START_TO_WEEKDAY, addDays, weekDates } from '@planner/shared';
import { useHistory } from '../api/hooks';
import { Avatar, Loading } from '../components/ui';
import { useI18n } from '../i18n';
import { useCurrent } from '../lib/current';
import { formatDay, pctColor } from '../lib/format';

export function CalendarPage() {
  const { t, text, locale } = useI18n();
  const { boot, profiles } = useCurrent();
  const [offset, setOffset] = useState(0);
  const history = useHistory(120);
  if (boot.isLoading || history.isLoading || !boot.data) return <Loading />;

  const today = boot.data.today;
  const first = WEEK_START_TO_WEEKDAY[boot.data.settings.weekStart];
  const dates = weekDates(addDays(today, offset * 7), first);
  const byKey = new Map((history.data ?? []).map((h) => [`${h.date}|${h.profileId}`, h]));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('cal.title')}</h1>
          <p>{t('cal.subtitle')}</p>
        </div>
        <div className="row">
          <button className="btn icon" onClick={() => setOffset((o) => o - 1)} aria-label={t('cal.prev')}>
            ‹
          </button>
          <strong>
            {formatDay(dates[0] as string, locale)} – {formatDay(dates[6] as string, locale)}
          </strong>
          <button
            className="btn icon"
            onClick={() => setOffset((o) => o + 1)}
            disabled={offset >= 0}
            aria-label={t('cal.next')}
          >
            ›
          </button>
          {offset !== 0 && (
            <button className="btn" onClick={() => setOffset(0)}>
              {t('common.today')}
            </button>
          )}
        </div>
      </div>
      <div className="card">
        <div className="cal">
          <div />
          {dates.map((d) => (
            <div key={d} className="cal-head">
              {formatDay(d, locale, { weekday: 'short' })}
              <br />
              {formatDay(d, locale, { day: 'numeric' })}
            </div>
          ))}
          {profiles.map((p) => (
            <div key={p.id} style={{ display: 'contents' }}>
              <div className="row" data-color={p.theme}>
                <Avatar profile={p} size={34} />
                <strong>{text(p.name)}</strong>
              </div>
              {dates.map((d) => {
                const rec = byKey.get(`${d}|${p.id}`);
                return (
                  <div
                    key={d}
                    className={`cal-cell ${d === today ? 'today' : ''}`}
                    style={rec && d <= today ? { background: pctColor(rec.pct) } : undefined}
                    title={rec ? `${rec.done}/${rec.total}` : t('cal.noData')}
                  >
                    {rec && d <= today ? `${rec.pct}%` : '·'}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="legend">
          <span>
            <i style={{ background: pctColor(90) }} />≥ 80%
          </span>
          <span>
            <i style={{ background: pctColor(60) }} />
            50–79%
          </span>
          <span>
            <i style={{ background: pctColor(20) }} />
            &lt; 50%
          </span>
        </div>
      </div>
    </>
  );
}
