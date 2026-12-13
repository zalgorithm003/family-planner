import { useEffect, useState } from 'react';
import { useBootstrap } from '../api/hooks';
import { useI18n } from '../i18n';
import { inSleepWindow } from '../lib/format';

/** Blacks out the display during the configured nightly window; a touch wakes it for a minute. */
export function SleepOverlay() {
  const { t, locale } = useI18n();
  const { data } = useBootstrap();
  const [now, setNow] = useState(() => new Date());
  const [wakeUntil, setWakeUntil] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);

  const sleep = data?.settings.sleepMode;
  if (!sleep?.enabled || !inSleepWindow(now, sleep.start, sleep.end) || Date.now() < wakeUntil) return null;
  return (
    <div className="sleep" onPointerDown={() => setWakeUntil(Date.now() + 60_000)} role="presentation">
      <div>
        <div className="clock">{now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</div>
        <div>{t('sleep.wake')}</div>
      </div>
    </div>
  );
}
