import { useEffect, useState } from 'react';
import {
  THEMES,
  WEEK_STARTS,
  type PublicSettings,
  type CoinExchangeSettings,
  type SettingsUpdate,
  type ThemeName,
  type WeekStart,
} from '@planner/shared';
import { useAdminSettings, useDonetickSync, useMsStatus, useMsSync, useSaveSettings } from '../api/hooks';
import { PinPad } from '../components/PinPad';
import { useToast } from '../components/toast';
import { Field, Loading, Modal, Segmented, Switch } from '../components/ui';
import { useI18n } from '../i18n';
import { useAdmin } from '../lib/admin';
import { useCurrent } from '../lib/current';
import { createClientId } from '../lib/ids';
import { setPrefs, usePrefs, type Mode, type Motion } from '../state/session';

const THEME_SWATCH: Record<ThemeName, string> = {
  classic: 'linear-gradient(135deg,#0369a1,#eef2f7)',
  lofi: 'linear-gradient(135deg,#8b5e3c,#efe6dc)',
  oled: 'linear-gradient(135deg,#22d3ee,#000)',
  material: 'linear-gradient(135deg,#6750a4,#fef7ff)',
  glass: 'linear-gradient(135deg,#007aff,#ede9fe)',
  forest: 'linear-gradient(135deg,#2f7d4a,#e7f0e5)',
  sunset: 'linear-gradient(135deg,#dd5a2c,#fff1e6)',
  citrus: 'linear-gradient(135deg,#16845b,#e9f5d0)',
};
const THEME_LABEL: Record<ThemeName, string> = {
  classic: 'Classic',
  lofi: 'Lofi Mocha',
  oled: 'OLED',
  material: 'Material You',
  glass: 'iOS Glass',
  forest: 'Forest',
  sunset: 'Sunset',
  citrus: 'Citrus',
};

export function SettingsPage() {
  const { t } = useI18n();
  const prefs = usePrefs();
  const admin = useAdmin();
  const [unlocking, setUnlocking] = useState(false);
  const [section, setSection] = useState<'display' | 'household'>('display');

  return (
    <>
      <div className="page-head">
        <h1>{t('set.title')}</h1>
      </div>
      <div className="section-tabs" role="tablist" aria-label={t('set.title')}>
        {(['display', 'household'] as const).map((key) => (
          <button
            key={key}
            role="tab"
            aria-selected={section === key}
            className={`section-tab ${section === key ? 'active' : ''}`}
            onClick={() => setSection(key)}
          >
            {t(`set.tab.${key}`)}
          </button>
        ))}
      </div>
      <div className="stack" style={{ gap: 16 }} role="tabpanel">
        {section === 'display' && (
        <section className="card stack">
          <h2>🎨 {t('set.display')}</h2>
          <Field label={t('set.language')}>
            <Segmented
              label={t('set.language')}
              value={prefs.lang}
              onChange={(lang) => setPrefs({ lang })}
              options={[
                { value: 'ar', label: 'العربية' },
                { value: 'de', label: 'Deutsch' },
              ]}
            />
          </Field>
          <div className="field">
            <span className="label">{t('set.theme')}</span>
            <div className="row">
              {THEMES.map((th) => (
                <button
                  key={th}
                  className="chip"
                  style={{
                    padding: 6,
                    paddingInlineEnd: 12,
                    outline: prefs.theme === th ? '3px solid var(--accent-2)' : undefined,
                  }}
                  aria-pressed={prefs.theme === th}
                  onClick={() => setPrefs({ theme: th })}
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: THEME_SWATCH[th],
                      border: '1px solid var(--border)',
                    }}
                  />{' '}
                  {THEME_LABEL[th]}
                </button>
              ))}
            </div>
          </div>
          <Field label={t('set.mode')}>
            <Segmented<Mode>
              label={t('set.mode')}
              value={prefs.mode}
              onChange={(mode) => setPrefs({ mode })}
              options={(['system', 'light', 'dark'] as const).map((m) => ({
                value: m,
                label: t(`set.mode.${m}`),
              }))}
            />
          </Field>
          <Field label={t('set.motion')}>
            <Segmented<Motion>
              label={t('set.motion')}
              value={prefs.motion}
              onChange={(motion) => setPrefs({ motion })}
              options={(['normal', 'fast', 'off'] as const).map((m) => ({
                value: m,
                label: t(`set.motion.${m}`),
              }))}
            />
          </Field>
          <Switch label={t('set.sound')} checked={prefs.sound} onChange={(sound) => setPrefs({ sound })} />
        </section>
        )}
        {section === 'household' && (
          <>
        <h2>🏠 {t('set.household')}</h2>
        {admin.isAdmin ? (
          <Household />
        ) : (
          <section className="card row" style={{ justifyContent: 'space-between' }}>
            <span>🔐 {t('set.locked')}</span>
            <button className="btn primary" onClick={() => setUnlocking(true)}>
              {t('set.unlock')}
            </button>
          </section>
        )}
          </>
        )}
      </div>
      {unlocking && (
        <Modal title={t('admin.pinTitle')} onClose={() => setUnlocking(false)}>
          <PinPad
            onSubmit={async (pin) => {
              const ok = await admin.login(pin);
              if (ok) setUnlocking(false);
              return ok;
            }}
          />
        </Modal>
      )}
    </>
  );
}

function Household() {
  const { t } = useI18n();
  const query = useAdminSettings(true);
  const save = useSaveSettings();
  const toast = useToast();
  const [draft, setDraft] = useState<PublicSettings | null>(null);
  const [secrets, setSecrets] = useState({ telegramBotToken: '', donetickToken: '', msSecret: '' });

  useEffect(() => {
    if (query.data && !draft) setDraft(query.data);
  }, [query.data, draft]);
  if (!draft) return <Loading />;

  const set = <K extends keyof PublicSettings>(key: K, value: PublicSettings[K]) =>
    setDraft({ ...draft, [key]: value });
  const submit = () => {
    const patch: SettingsUpdate = {
      weekStart: draft.weekStart,
      timezone: draft.timezone,
      leaderboardEnabled: draft.leaderboardEnabled,
      rewardApprovalRequired: draft.rewardApprovalRequired,
      choreRotationDay: draft.choreRotationDay,
      coinExchange: draft.coinExchange,
      sleepMode: draft.sleepMode,
      weather: draft.weather,
      notifications: {
        telegramChatId: draft.notifications.telegramChatId,
        webhookUrl: draft.notifications.webhookUrl,
        telegramBotToken: secrets.telegramBotToken,
      },
      donetick: { url: draft.donetick.url, apiToken: secrets.donetickToken },
      microsoft: {
        clientId: draft.microsoft.clientId,
        tenant: draft.microsoft.tenant,
        redirectUri: draft.microsoft.redirectUri,
        clientSecret: secrets.msSecret,
      },
    };
    save.mutate(patch, {
      onSuccess: () => {
        toast.show(t('admin.saved'));
        setSecrets({ telegramBotToken: '', donetickToken: '', msSecret: '' });
      },
      onError: () => toast.show(t('common.error'), 'error'),
    });
  };
  const dayOptions = WEEK_STARTS.map((d) => ({ value: d, label: t(`set.day.${d}`) }));

  return (
    <>
      <section className="card stack">
        <Field label={t('set.weekStart')}>
          <Segmented<WeekStart>
            label={t('set.weekStart')}
            value={draft.weekStart}
            onChange={(v) => set('weekStart', v)}
            options={dayOptions}
          />
        </Field>
        <Field label={t('set.rotationDay')}>
          <Segmented<WeekStart>
            label={t('set.rotationDay')}
            value={draft.choreRotationDay}
            onChange={(v) => set('choreRotationDay', v)}
            options={dayOptions}
          />
        </Field>
        <Field label={t('set.timezone')}>
          <input
            className="input"
            value={draft.timezone}
            onChange={(e) => set('timezone', e.target.value)}
            placeholder="Europe/Berlin"
          />
        </Field>
        <Switch
          label={t('set.leaderboard')}
          checked={draft.leaderboardEnabled}
          onChange={(v) => set('leaderboardEnabled', v)}
        />
        <Switch
          label={t('set.approval')}
          hint={t('set.approvalHint')}
          checked={draft.rewardApprovalRequired}
          onChange={(v) => set('rewardApprovalRequired', v)}
        />
      </section>

      <CoinExchangeSettingsCard
        value={draft.coinExchange}
        onChange={(value) => set('coinExchange', value)}
      />

      <section className="card stack">
        <h2>🌙 {t('set.sleep')}</h2>
        <Switch
          label={t('set.sleepEnable')}
          checked={draft.sleepMode.enabled}
          onChange={(v) => set('sleepMode', { ...draft.sleepMode, enabled: v })}
        />
        <div className="form-grid">
          <Field label={t('set.sleepStart')}>
            <input
              className="input"
              type="time"
              value={draft.sleepMode.start}
              onChange={(e) => set('sleepMode', { ...draft.sleepMode, start: e.target.value })}
            />
          </Field>
          <Field label={t('set.sleepEnd')}>
            <input
              className="input"
              type="time"
              value={draft.sleepMode.end}
              onChange={(e) => set('sleepMode', { ...draft.sleepMode, end: e.target.value })}
            />
          </Field>
        </div>
      </section>

      <section className="card stack">
        <h2>🌤️ {t('set.weather')}</h2>
        <Switch
          label={t('set.weatherEnable')}
          checked={draft.weather.enabled}
          onChange={(v) => set('weather', { ...draft.weather, enabled: v })}
        />
        <div className="form-grid">
          <Field label={t('set.city')}>
            <input
              className="input"
              value={draft.weather.label}
              onChange={(e) => set('weather', { ...draft.weather, label: e.target.value })}
            />
          </Field>
          <Field label={t('set.lat')}>
            <input
              className="input"
              type="number"
              step="0.0001"
              value={draft.weather.lat}
              onChange={(e) => set('weather', { ...draft.weather, lat: Number(e.target.value) })}
            />
          </Field>
          <Field label={t('set.lon')}>
            <input
              className="input"
              type="number"
              step="0.0001"
              value={draft.weather.lon}
              onChange={(e) => set('weather', { ...draft.weather, lon: Number(e.target.value) })}
            />
          </Field>
        </div>
      </section>

      <section className="card stack">
        <h2>🔔 {t('set.notifications')}</h2>
        <div className="form-grid">
          <Field label={t('set.telegramToken')}>
            <input
              className="input"
              type="password"
              autoComplete="off"
              placeholder={draft.notifications.telegramBotTokenSet ? t('set.secretSet') : ''}
              value={secrets.telegramBotToken}
              onChange={(e) => setSecrets({ ...secrets, telegramBotToken: e.target.value })}
            />
          </Field>
          <Field label={t('set.telegramChat')}>
            <input
              className="input"
              value={draft.notifications.telegramChatId}
              onChange={(e) =>
                set('notifications', { ...draft.notifications, telegramChatId: e.target.value })
              }
            />
          </Field>
          <Field label={t('set.webhook')}>
            <input
              className="input"
              type="url"
              value={draft.notifications.webhookUrl}
              onChange={(e) => set('notifications', { ...draft.notifications, webhookUrl: e.target.value })}
            />
          </Field>
        </div>
      </section>

      <section className="card stack">
        <h2>✅ {t('set.donetick')}</h2>
        <div className="form-grid">
          <Field label={t('set.donetickUrl')}>
            <input
              className="input"
              type="url"
              placeholder="http://192.168.x.x:2021"
              value={draft.donetick.url}
              onChange={(e) => set('donetick', { ...draft.donetick, url: e.target.value })}
            />
          </Field>
          <Field label={t('set.donetickToken')}>
            <input
              className="input"
              type="password"
              autoComplete="off"
              placeholder={draft.donetick.apiTokenSet ? t('set.secretSet') : ''}
              value={secrets.donetickToken}
              onChange={(e) => setSecrets({ ...secrets, donetickToken: e.target.value })}
            />
          </Field>
        </div>
        <IntegrationActions kind="donetick" />
      </section>

      <section className="card stack">
        <h2>📝 {t('set.microsoft')}</h2>
        <div className="form-grid">
          <Field label={t('set.msClientId')}>
            <input
              className="input"
              value={draft.microsoft.clientId}
              onChange={(e) => set('microsoft', { ...draft.microsoft, clientId: e.target.value })}
            />
          </Field>
          <Field label={t('set.msSecret')}>
            <input
              className="input"
              type="password"
              autoComplete="off"
              placeholder={draft.microsoft.clientSecretSet ? t('set.secretSet') : ''}
              value={secrets.msSecret}
              onChange={(e) => setSecrets({ ...secrets, msSecret: e.target.value })}
            />
          </Field>
          <Field label={t('set.msTenant')}>
            <input
              className="input"
              value={draft.microsoft.tenant}
              onChange={(e) => set('microsoft', { ...draft.microsoft, tenant: e.target.value })}
            />
          </Field>
          <Field label={t('set.msRedirect')}>
            <input
              className="input"
              type="url"
              placeholder={`${location.origin}/api/integrations/microsoft/callback`}
              value={draft.microsoft.redirectUri}
              onChange={(e) => set('microsoft', { ...draft.microsoft, redirectUri: e.target.value })}
            />
          </Field>
        </div>
        <IntegrationActions kind="microsoft" />
      </section>

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn primary" onClick={submit} disabled={save.isPending}>
          {t('common.save')}
        </button>
      </div>
    </>
  );
}

function CoinExchangeSettingsCard({
  value,
  onChange,
}: {
  value: CoinExchangeSettings;
  onChange: (value: CoinExchangeSettings) => void;
}) {
  const { t } = useI18n();
  return (
    <section className="card stack">
      <h2>⭐ ⇄ 🪙 {t('set.coinExchange')}</h2>
      <Switch
        label={t('set.coinExchangeEnable')}
        checked={value.enabled}
        onChange={(enabled) => onChange({ ...value, enabled })}
      />
      <Field label={t('set.starsPerCoin')}>
        <input
          className="input"
          type="number"
          min={1}
          max={1000}
          value={value.starsPerCoin}
          onChange={(event) => onChange({ ...value, starsPerCoin: Number(event.target.value) })}
        />
      </Field>
      <p className="muted">{t('set.exchangeTierHint')}</p>
      {value.tiers.map((tier, index) => (
        <div key={tier.id} className="exchange-tier">
          <strong>{t('set.exchangeTier', { n: index + 1 })}</strong>
          <div className="form-grid">
            <Field label={t('set.streakThreshold')}>
              <input
                className="input"
                type="number"
                min={0}
                max={400}
                value={tier.streakDays}
                onChange={(event) =>
                  onChange({
                    ...value,
                    tiers: value.tiers.map((item) =>
                      item.id === tier.id ? { ...item, streakDays: Number(event.target.value) } : item,
                    ),
                  })
                }
              />
            </Field>
            <Field label={t('set.weeklyThreshold')}>
              <input
                className="input"
                type="number"
                min={0}
                max={100}
                value={tier.weeklyCompletionPct}
                onChange={(event) =>
                  onChange({
                    ...value,
                    tiers: value.tiers.map((item) =>
                      item.id === tier.id
                        ? { ...item, weeklyCompletionPct: Number(event.target.value) }
                        : item,
                    ),
                  })
                }
              />
            </Field>
            <Field label={t('set.discountPercent')}>
              <input
                className="input"
                type="number"
                min={1}
                max={50}
                value={tier.discountPct}
                onChange={(event) =>
                  onChange({
                    ...value,
                    tiers: value.tiers.map((item) =>
                      item.id === tier.id ? { ...item, discountPct: Number(event.target.value) } : item,
                    ),
                  })
                }
              />
            </Field>
            <Field label={t('set.tierMatch')}>
              <select
                className="select"
                value={tier.match}
                onChange={(event) =>
                  onChange({
                    ...value,
                    tiers: value.tiers.map((item) =>
                      item.id === tier.id ? { ...item, match: event.target.value as 'all' | 'any' } : item,
                    ),
                  })
                }
              >
                <option value="all">{t('set.matchAll')}</option>
                <option value="any">{t('set.matchAny')}</option>
              </select>
            </Field>
          </div>
          <button
            className="btn sm danger"
            onClick={() => onChange({ ...value, tiers: value.tiers.filter((item) => item.id !== tier.id) })}
          >
            {t('common.delete')}
          </button>
        </div>
      ))}
      <button
        className="btn"
        disabled={value.tiers.length >= 8}
        onClick={() =>
          onChange({
            ...value,
            tiers: [
              ...value.tiers,
              {
                id: createClientId(),
                streakDays: 0,
                weeklyCompletionPct: 0,
                discountPct: 5,
                match: 'all',
              },
            ],
          })
        }
      >
        + {t('set.addTier')}
      </button>
    </section>
  );
}

function IntegrationActions({ kind }: { kind: 'donetick' | 'microsoft' }) {
  const { t, text } = useI18n();
  const { profiles } = useCurrent();
  const [profileId, setProfileId] = useState('');
  const target = profileId || profiles[0]?.id || '';
  const donetick = useDonetickSync();
  const msSync = useMsSync();
  const ms = useMsStatus(kind === 'microsoft');
  const toast = useToast();
  return (
    <div className="row">
      <select
        className="select"
        style={{ width: 'auto' }}
        value={target}
        onChange={(e) => setProfileId(e.target.value)}
        aria-label={t('admin.memberName')}
      >
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {text(p.name)}
            {kind === 'microsoft' && ms.data?.linkedProfiles.includes(p.id) ? ` · ${t('set.msLinked')}` : ''}
          </option>
        ))}
      </select>
      {kind === 'donetick' ? (
        <button
          className="btn"
          onClick={() =>
            donetick.mutate(target, {
              onSuccess: (r) => toast.show(t('set.synced', { n: r.added })),
              onError: () => toast.show(t('common.error'), 'error'),
            })
          }
        >
          {t('set.donetickSync')}
        </button>
      ) : (
        <>
          <a
            className="btn"
            href={`/api/integrations/microsoft/login?profileId=${encodeURIComponent(target)}`}
            target="_blank"
            rel="noreferrer"
          >
            {t('set.msLink')}
          </a>
          <button
            className="btn"
            onClick={() =>
              msSync.mutate(target, {
                onSuccess: (r) => toast.show(t('set.synced', { n: r.synced })),
                onError: () => toast.show(t('common.error'), 'error'),
              })
            }
          >
            {t('set.msSync')}
          </button>
        </>
      )}
    </div>
  );
}
