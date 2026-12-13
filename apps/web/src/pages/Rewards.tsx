import { useCoinExchangeQuote, useExchangeStars, useRedeem, useRedemptions } from '../api/hooks';
import { Avatar, Field, Loading } from '../components/ui';
import { useState } from 'react';
import { useToast } from '../components/toast';
import { useI18n } from '../i18n';
import { useCurrent } from '../lib/current';
import { play } from '../lib/sound';
import { setPrefs } from '../state/session';
import { ApiError } from '../api/client';

export function RewardsPage() {
  const { t, text, alt, locale } = useI18n();
  const { boot, profiles, active } = useCurrent();
  const history = useRedemptions(active?.id);
  const redeem = useRedeem();
  const toast = useToast();
  if (boot.isLoading || !active) return <Loading />;
  const rewards = boot.data?.rewards ?? [];

  const onRedeem = (rewardId: string) =>
    redeem.mutate(
      { profileId: active.id, rewardId },
      {
        onSuccess: (r) => {
          play('reward');
          toast.show((r as { status: string }).status === 'pending' ? t('rew.requested') : t('rew.redeemed'));
        },
        onError: (e) => {
          play('error');
          toast.show(
            e instanceof ApiError && e.code === 'insufficient_coins'
              ? t('rew.notEnough', { n: 0 })
              : t('common.error'),
            'error',
          );
        },
      },
    );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('rew.title')}</h1>
          <p>{t('rew.subtitle')}</p>
        </div>
      </div>
      <div className="profile-tabs">
        {profiles.map((p) => (
          <button
            key={p.id}
            className="profile-tab"
            data-color={p.theme}
            aria-pressed={p.id === active.id}
            onClick={() => setPrefs({ activeProfileId: p.id })}
          >
            <Avatar profile={p} size={38} /> {text(p.name)} · 🪙 {p.coins}
          </button>
        ))}
      </div>
      <ExchangeCoins
        profileId={active.id}
        stars={active.stars}
        enabled={boot.data?.settings.coinExchange.enabled ?? false}
      />
      <div className="grid-auto" data-color={active.theme}>
        {rewards.map((r) => {
          const missing = r.cost - active.coins;
          return (
            <div key={r.id} className={`card reward ${missing > 0 ? 'lock' : ''}`}>
              <div className="big">{r.icon}</div>
              <h2>{text(r.name)}</h2>
              <small>{alt(r.name)}</small>
              <b>🪙 {r.cost}</b>
              <button
                className="btn primary"
                disabled={missing > 0 || redeem.isPending}
                onClick={() => onRedeem(r.id)}
              >
                {missing > 0 ? t('rew.notEnough', { n: missing }) : t('rew.redeem')}
              </button>
            </div>
          );
        })}
      </div>
      <div className="card" style={{ marginTop: 18 }}>
        <h2 className="card-title">{t('rew.history')}</h2>
        {(history.data ?? []).length === 0 ? (
          <div className="empty">{t('rew.none')}</div>
        ) : (
          <table className="table">
            <tbody>
              {(history.data ?? []).map((h) => (
                <tr key={h.id}>
                  <td>{text(h.rewardName)}</td>
                  <td>{h.currency === 'coin' ? '🪙' : '⭐'} {h.cost}</td>
                  <td className={`status ${h.status}`}>{t(`status.${h.status}`)}</td>
                  <td className="muted">{new Date(h.createdAt).toLocaleDateString(locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function ExchangeCoins({
  profileId,
  stars,
  enabled,
}: {
  profileId: string;
  stars: number;
  enabled: boolean;
}) {
  const { t } = useI18n();
  const [coins, setCoins] = useState(1);
  const quote = useCoinExchangeQuote(profileId, coins);
  const exchange = useExchangeStars();
  const toast = useToast();

  return (
    <section className="card coin-exchange">
      <div>
        <h2>⭐ ⇄ 🪙 {t('rew.exchangeTitle')}</h2>
        <p className="muted">{t('rew.exchangeRate', { rate: quote.data?.starsPerCoin ?? 5 })}</p>
        {quote.data && (
          <p className="muted">
            {quote.data.discountPercent > 0 && (
              <>
                {t('rew.exchangeDiscount', { pct: quote.data.discountPercent })} ·{' '}
              </>
            )}
            {t('rew.exchangeStreak', { n: quote.data.streakDays })} ·{' '}
            {t('rew.exchangeWeekly', { pct: quote.data.weeklyCompletionPct })}
          </p>
        )}
      </div>
      <div className="coin-exchange-controls">
        <Field label={t('rew.exchangeAmount')}>
          <input
            className="input"
            type="number"
            min={1}
            max={100000}
            value={coins}
            onChange={(event) => setCoins(Number(event.target.value))}
            disabled={!enabled}
          />
        </Field>
        <div className="coin-exchange-summary">
          {enabled && quote.data ? (
            <span>
              {t('rew.exchangeCost', { n: quote.data.starsCost })}
              {quote.data.starsCost > stars && ` · ${t('rew.exchangeNotEnough')}`}
            </span>
          ) : (
            <span className="muted">{t('rew.exchangeDisabled')}</span>
          )}
          <button
            className="btn primary"
            disabled={!enabled || !quote.data || quote.data.starsCost > stars || exchange.isPending}
            onClick={() =>
              exchange.mutate(
                { profileId, coins },
                {
                  onSuccess: () => {
                    play('reward');
                    toast.show(t('rew.exchangeDone'));
                  },
                  onError: (error) =>
                    toast.show(
                      error instanceof ApiError && error.code === 'insufficient_stars'
                        ? t('rew.exchangeNotEnough')
                        : t('common.error'),
                      'error',
                    ),
                },
              )
            }
          >
            {t('rew.exchange')}
          </button>
        </div>
      </div>
    </section>
  );
}
