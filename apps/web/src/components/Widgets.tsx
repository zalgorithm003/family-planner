import { useEffect, useState } from 'react';
import { useNetwork, useWeather } from '../api/hooks';
import { useI18n } from '../i18n';
import { weatherEmoji } from '../lib/format';
import { outbox } from '../api/outbox';
import { useSyncExternalStore } from 'react';

export function Clock() {
  const { locale } = useI18n();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="widget" aria-live="off">
      🕒 {now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
      <small>{now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}</small>
    </div>
  );
}

export function WeatherWidget({ enabled }: { enabled: boolean }) {
  const { data } = useWeather(enabled);
  if (!enabled || !data?.enabled || data.temperature === undefined) return null;
  return (
    <div className="widget" title={data.label}>
      {weatherEmoji(data.weatherCode)} {Math.round(data.temperature)}°
      <small>
        {data.label} · {Math.round(data.min ?? 0)}°/{Math.round(data.max ?? 0)}°
      </small>
    </div>
  );
}

export function SyncBadge({ socketUp }: { socketUp: boolean }) {
  const { t } = useI18n();
  const { data } = useNetwork();
  const pending = useSyncExternalStore(outbox.subscribe, outbox.size);
  const state = !socketUp ? 'bad' : pending > 0 ? 'warn' : 'ok';
  return (
    <div className="widget" role="status">
      <span className={`dot ${state}`} />
      {!socketUp ? t('sync.offline') : pending > 0 ? t('sync.pending', { n: pending }) : t('sync.online')}
      {data && !data.online && <small>🌐✕</small>}
    </div>
  );
}
