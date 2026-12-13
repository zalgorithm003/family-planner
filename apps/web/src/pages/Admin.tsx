import { useState } from 'react';
import {
  PROFILE_COLORS,
  ROLES,
  type AdminPluginDTO,
  type ProfileColor,
  type ProfileDTO,
  type RewardDTO,
  type Role,
} from '@planner/shared';
import {
  useAudit,
  useAdminPlugins,
  useBackups,
  useChangePin,
  useCreateBackup,
  useDecideRedemption,
  useDeleteProfile,
  useDeletePlugin,
  useDeleteReward,
  useGrantCoins,
  usePlan,
  useRedemptions,
  useRestoreBackup,
  useSaveProfile,
  useSavePlugin,
  useSaveReward,
  useSetAllowance,
  useUndoAudit,
  useUpdateTask,
  useUploadAvatar,
} from '../api/hooks';
import { PinPad } from '../components/PinPad';
import { ApiError } from '../api/client';
import { useToast } from '../components/toast';
import { Avatar, ConfirmModal, Field, Loading, Modal, Switch } from '../components/ui';
import { useI18n } from '../i18n';
import { useAdmin } from '../lib/admin';
import { useCurrent } from '../lib/current';
import { getPrefs } from '../state/session';

export function AdminPage() {
  const { t } = useI18n();
  const admin = useAdmin();
  const { boot } = useCurrent();
  const [section, setSection] = useState<'household' | 'rewards' | 'extensions' | 'system'>('household');
  if (boot.isLoading) return <Loading />;

  if (!admin.isAdmin) {
    return (
      <div className="card" style={{ maxWidth: 420, margin: '8vh auto' }}>
        <h1 style={{ textAlign: 'center', marginBottom: 16 }}>🔐 {t('admin.pinTitle')}</h1>
        <PinPad onSubmit={admin.login} />
      </div>
    );
  }
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('admin.title')}</h1>
          <p>{t('admin.subtitle')}</p>
        </div>
        <button className="btn" onClick={() => void admin.logout()}>
          🔒 {t('admin.lock')}
        </button>
      </div>
      {admin.mustChangePin && <ChangePinModal forced />}
      <div className="section-tabs" role="tablist" aria-label={t('admin.title')}>
        {(['household', 'rewards', 'extensions', 'system'] as const).map((key) => (
          <button
            key={key}
            role="tab"
            aria-selected={section === key}
            className={`section-tab ${section === key ? 'active' : ''}`}
            onClick={() => setSection(key)}
          >
            {t(`admin.tab.${key}`)}
          </button>
        ))}
      </div>
      <div className="stack" style={{ gap: 16 }} role="tabpanel">
        {section === 'household' && (
          <>
            <Members />
            <Rotation />
          </>
        )}
        {section === 'rewards' && (
          <>
            <Approvals />
            <Rewards />
            <Coins />
          </>
        )}
        {section === 'extensions' && <Plugins />}
        {section === 'system' && (
          <>
            <Backups />
            <AuditLog />
            <ChangePinCard />
          </>
        )}
      </div>
    </>
  );
}

function Plugins() {
  const { t } = useI18n();
  const query = useAdminPlugins(true);
  const del = useDeletePlugin();
  const [editing, setEditing] = useState<AdminPluginDTO | 'new' | null>(null);
  const toast = useToast();
  return (
    <section className="card">
      <div className="card-title">
        <h2 className="grow">🐍 {t('admin.plugins')}</h2>
        <button className="btn primary sm" onClick={() => setEditing('new')}>
          + {t('admin.newPlugin')}
        </button>
      </div>
      {(query.data ?? []).length === 0 ? (
        <div className="empty">{t('admin.noPlugins')}</div>
      ) : (
        <div className="stack">
          {(query.data ?? []).map((plugin) => (
            <div key={plugin.id} className="tag-row">
              <b>{plugin.name}</b>
              <span className="row">
                <button className="btn sm icon" onClick={() => setEditing(plugin)} aria-label={t('common.edit')}>
                  ✎
                </button>
                <button
                  className="btn sm icon danger"
                  onClick={() => del.mutate(plugin.id, { onError: () => toast.show(t('common.error'), 'error') })}
                  aria-label={t('common.delete')}
                >
                  🗑
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <PluginModal plugin={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

function PluginModal({ plugin, onClose }: { plugin: AdminPluginDTO | null; onClose: () => void }) {
  const { t } = useI18n();
  const save = useSavePlugin();
  const toast = useToast();
  const [name, setName] = useState(plugin?.name ?? '');
  const [source, setSource] = useState(plugin?.source ?? 'def on_complete(context):\n    return {"stars": 0, "coins": 0}\n');
  return (
    <Modal
      title={plugin ? t('common.edit') : t('admin.newPlugin')}
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            className="btn primary"
            disabled={!name.trim() || !source.trim() || save.isPending}
            onClick={() =>
              save.mutate(
                { id: plugin?.id, name: name.trim(), source },
                {
                  onSuccess: onClose,
                  onError: (error) =>
                    toast.show(
                      error instanceof ApiError && error.code === 'plugin_worker_unavailable'
                        ? t('plugin.workerUnavailable')
                        : t('plugin.invalid'),
                      'error',
                    ),
                },
              )
            }
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label={t('admin.pluginName')}>
          <input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('admin.pluginCode')}>
          <textarea
            className="input plugin-source"
            value={source}
            maxLength={32768}
            rows={14}
            spellCheck={false}
            onChange={(e) => setSource(e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}

/* -------------------------------- approvals -------------------------------- */
function Approvals() {
  const { t, text } = useI18n();
  const { profiles } = useCurrent();
  const list = useRedemptions();
  const decide = useDecideRedemption();
  const pending = (list.data ?? []).filter((r) => r.status === 'pending');
  return (
    <section className="card">
      <h2 className="card-title">⏳ {t('admin.approvals')}</h2>
      {pending.length === 0 ? (
        <div className="empty">{t('admin.noApprovals')}</div>
      ) : (
        <div className="stack">
          {pending.map((r) => {
            const p = profiles.find((x) => x.id === r.profileId);
            return (
              <div key={r.id} className="tag-row">
                <span>
                  {p ? text(p.name) : '?'} → {text(r.rewardName)} · {r.currency === 'coin' ? '🪙' : '⭐'} {r.cost}
                </span>
                <span className="row">
                  <button
                    className="btn sm primary"
                    onClick={() => decide.mutate({ id: r.id, approve: true })}
                  >
                    {t('admin.approve')}
                  </button>
                  <button
                    className="btn sm danger"
                    onClick={() => decide.mutate({ id: r.id, approve: false })}
                  >
                    {t('admin.deny')}
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* --------------------------------- members --------------------------------- */
function Members() {
  const { t, text, alt } = useI18n();
  const { profiles } = useCurrent();
  const [editing, setEditing] = useState<ProfileDTO | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ProfileDTO | null>(null);
  const del = useDeleteProfile();
  const toast = useToast();
  return (
    <section className="card">
      <div className="card-title">
        <h2 className="grow">👨‍👩‍👧‍👦 {t('admin.members')}</h2>
        <button className="btn primary sm" onClick={() => setEditing('new')}>
          + {t('admin.newMember')}
        </button>
      </div>
      <div className="stack">
        {profiles.map((p) => (
          <div key={p.id} className="tag-row" data-color={p.theme}>
            <span className="row">
              <Avatar profile={p} size={40} />
              <span>
                <b>{text(p.name)}</b>
                <br />
                <small>
                  {alt(p.name)} · {t(`role.${p.role}`)}
                </small>
              </span>
            </span>
            <span className="row">
              <button className="btn sm icon" onClick={() => setEditing(p)} aria-label={t('common.edit')}>
                ✎
              </button>
              <button
                className="btn sm icon danger"
                onClick={() => setDeleting(p)}
                aria-label={t('common.delete')}
              >
                🗑
              </button>
            </span>
          </div>
        ))}
      </div>
      {editing && (
        <MemberModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
      {deleting && (
        <ConfirmModal
          danger
          message={t('admin.deleteConfirm')}
          confirmLabel={t('common.delete')}
          onClose={() => setDeleting(null)}
          onConfirm={() => del.mutate(deleting.id, { onError: () => toast.show(t('common.error'), 'error') })}
        />
      )}
    </section>
  );
}

function MemberModal({ profile, onClose }: { profile: ProfileDTO | null; onClose: () => void }) {
  const { t } = useI18n();
  const save = useSaveProfile();
  const avatar = useUploadAvatar();
  const allowance = useSetAllowance();
  const toast = useToast();
  const [ar, setAr] = useState(profile?.name.ar ?? '');
  const [de, setDe] = useState(profile?.name.de ?? '');
  const [role, setRole] = useState<Role>(profile?.role ?? 'member');
  const [icon, setIcon] = useState(profile?.icon ?? '⭐');
  const [theme, setTheme] = useState<ProfileColor>(profile?.theme ?? 'green');
  const [weekly, setWeekly] = useState(profile?.allowance.weeklyAmount ?? 0);
  const [auto, setAuto] = useState(profile?.allowance.autoGrant ?? false);

  const submit = () => {
    const name = { ar: ar.trim() || de.trim(), de: de.trim() || ar.trim() };
    save.mutate(
      { id: profile?.id, name, role, icon, theme },
      {
        onSuccess: () => {
          if (profile) allowance.mutate({ id: profile.id, weeklyAmount: weekly, autoGrant: auto });
          onClose();
        },
        onError: (e) =>
          toast.show(
            e instanceof Error && e.message === 'last_admin' ? 'Need at least one admin' : t('common.error'),
            'error',
          ),
      },
    );
  };
  return (
    <Modal
      title={profile ? t('common.edit') : t('admin.newMember')}
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn primary" onClick={submit} disabled={!ar.trim() && !de.trim()}>
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form-grid">
          <Field label={`${t('admin.memberName')} (AR)`}>
            <input className="input" dir="rtl" value={ar} onChange={(e) => setAr(e.target.value)} />
          </Field>
          <Field label={`${t('admin.memberName')} (DE)`}>
            <input className="input" dir="ltr" value={de} onChange={(e) => setDe(e.target.value)} />
          </Field>
          <Field label={t('admin.role')}>
            <select className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('common.icon')}>
            <input className="input" value={icon} maxLength={8} onChange={(e) => setIcon(e.target.value)} />
          </Field>
        </div>
        <div className="field">
          <span className="label">{t('admin.color')}</span>
          <div className="row">
            {PROFILE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`chip ${theme === c ? 'on' : ''}`}
                data-color={c}
                aria-pressed={theme === c}
                onClick={() => setTheme(c)}
              >
                <span className="dot" style={{ background: 'var(--c)' }} /> {t(`color.${c}`)}
              </button>
            ))}
          </div>
        </div>
        {profile && (
          <>
            <Field label={t('admin.avatar')}>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f)
                    avatar.mutate(
                      { id: profile.id, file: f },
                      { onError: () => toast.show(t('common.error'), 'error') },
                    );
                }}
              />
            </Field>
            <div className="form-grid">
              <Field label={t('admin.allowance')}>
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={weekly}
                  onChange={(e) => setWeekly(Number(e.target.value))}
                />
              </Field>
              <Switch label={t('admin.autoGrant')} checked={auto} onChange={setAuto} />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/* --------------------------------- rewards --------------------------------- */
function Rewards() {
  const { t, text } = useI18n();
  const { boot } = useCurrent();
  const [editing, setEditing] = useState<RewardDTO | 'new' | null>(null);
  const del = useDeleteReward();
  return (
    <section className="card">
      <div className="card-title">
        <h2 className="grow">🎁 {t('admin.rewards')}</h2>
        <button className="btn primary sm" onClick={() => setEditing('new')}>
          + {t('admin.newReward')}
        </button>
      </div>
      <div className="stack">
        {(boot.data?.rewards ?? []).map((r) => (
          <div key={r.id} className="tag-row">
            <span>
              {r.icon} <b>{text(r.name)}</b> · 🪙 {r.cost}
            </span>
            <span className="row">
              <button className="btn sm icon" onClick={() => setEditing(r)} aria-label={t('common.edit')}>
                ✎
              </button>
              <button
                className="btn sm icon danger"
                onClick={() => del.mutate(r.id)}
                aria-label={t('common.delete')}
              >
                🗑
              </button>
            </span>
          </div>
        ))}
      </div>
      {editing && (
        <RewardModal reward={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

function RewardModal({ reward, onClose }: { reward: RewardDTO | null; onClose: () => void }) {
  const { t } = useI18n();
  const save = useSaveReward();
  const [ar, setAr] = useState(reward?.name.ar ?? '');
  const [de, setDe] = useState(reward?.name.de ?? '');
  const [icon, setIcon] = useState(reward?.icon ?? '🎁');
  const [cost, setCost] = useState(reward?.cost ?? 10);
  return (
    <Modal
      title={reward ? t('common.edit') : t('admin.newReward')}
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            className="btn primary"
            disabled={(!ar.trim() && !de.trim()) || cost < 1}
            onClick={() =>
              save.mutate(
                {
                  id: reward?.id,
                  name: { ar: ar.trim() || de.trim(), de: de.trim() || ar.trim() },
                  icon,
                  cost,
                },
                { onSuccess: onClose },
              )
            }
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label={`${t('common.name')} (AR)`}>
          <input className="input" dir="rtl" value={ar} onChange={(e) => setAr(e.target.value)} />
        </Field>
        <Field label={`${t('common.name')} (DE)`}>
          <input className="input" dir="ltr" value={de} onChange={(e) => setDe(e.target.value)} />
        </Field>
        <div className="form-grid">
          <Field label={t('common.icon')}>
            <input className="input" value={icon} maxLength={8} onChange={(e) => setIcon(e.target.value)} />
          </Field>
          <Field label={t('admin.cost')}>
            <input
              className="input"
              type="number"
              min={1}
              value={cost}
              onChange={(e) => setCost(Number(e.target.value))}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------------------------- coins ---------------------------------- */
function Coins() {
  const { t, text } = useI18n();
  const { profiles } = useCurrent();
  const grant = useGrantCoins();
  const toast = useToast();
  const [profileId, setProfileId] = useState('');
  const [amount, setAmount] = useState(5);
  const [note, setNote] = useState('');
  const target = profileId || profiles[0]?.id || '';
  return (
    <section className="card">
      <h2 className="card-title">🪙 {t('admin.grant')}</h2>
      <div className="form-grid">
        <Field label={t('admin.memberName')}>
          <select className="select" value={target} onChange={(e) => setProfileId(e.target.value)}>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {text(p.name)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('admin.amount')}>
          <input
            className="input"
            type="number"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
          />
        </Field>
        <Field label={t('admin.note')}>
          <input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <div className="modal-actions">
        <button
          className="btn primary"
          disabled={!target || !amount}
          onClick={() =>
            grant.mutate(
              { profileId: target, amount, note: note || undefined },
              { onSuccess: () => toast.show(t('admin.saved')) },
            )
          }
        >
          {t('admin.grant')}
        </button>
      </div>
    </section>
  );
}

/* --------------------------------- rotation --------------------------------- */
function Rotation() {
  const { t, text } = useI18n();
  const { profiles } = useCurrent();
  const [profileId, setProfileId] = useState('');
  const target = profileId || profiles[0]?.id || '';
  const plan = usePlan(target || null);
  const update = useUpdateTask();
  const chores = plan.data?.tasks.filter((x) => x.kind === 'chore') ?? [];
  return (
    <section className="card">
      <h2 className="card-title">🔄 {t('admin.rotation')}</h2>
      <p className="muted" style={{ marginBottom: 10 }}>
        {t('admin.rotationHint')}
      </p>
      <div className="pill-scroll" style={{ marginBottom: 10 }}>
        {profiles.map((p) => (
          <button
            key={p.id}
            className={`chip ${p.id === target ? 'on' : ''}`}
            data-color={p.theme}
            onClick={() => setProfileId(p.id)}
          >
            {text(p.name)}
          </button>
        ))}
      </div>
      <div className="stack">
        {chores.map((c) => (
          <div key={c.id} className="rotation-admin-row">
            <div className="rotation-admin-title">
              <b>{c.icon} {text(c.title)}</b>
              <small className="muted">
                {t('admin.rotationCurrent', {
                  name: text(profiles.find((profile) => profile.id === c.assigneeIds[0])?.name ?? { ar: '—', de: '—' }),
                })}
              </small>
            </div>
            <div className="row rotation-members">
              {profiles.map((p) => {
                const on = c.rotationPool.includes(p.id);
                return (
                  <button
                    key={p.id}
                    className={`chip ${on ? 'on' : ''}`}
                    data-color={p.theme}
                    aria-pressed={on}
                    onClick={() =>
                      update.mutate({
                        id: c.id,
                        rotationPool: on
                          ? c.rotationPool.filter((x) => x !== p.id)
                          : [...c.rotationPool, p.id],
                      })
                    }
                  >
                    {p.icon} {text(p.name)}
                  </button>
                );
              })}
            </div>
            {c.rotationPool.length < 2 ? (
              <small className="muted">{t('admin.rotationNeedsTwo')}</small>
            ) : (
              <div className="rotation-order">
                <small className="muted">{t('admin.rotationOrder')}</small>
                {c.rotationPool.map((id, index) => {
                  const member = profiles.find((profile) => profile.id === id);
                  if (!member) return null;
                  const move = (direction: -1 | 1) => {
                    const next = [...c.rotationPool];
                    const targetIndex = index + direction;
                    if (targetIndex < 0 || targetIndex >= next.length) return;
                    [next[index], next[targetIndex]] = [next[targetIndex]!, next[index]!];
                    update.mutate({ id: c.id, rotationPool: next });
                  };
                  return (
                    <div className="row" key={id}>
                      <span className="grow">{index + 1}. {member.icon} {text(member.name)}</span>
                      <button className="btn sm icon" disabled={index === 0} onClick={() => move(-1)} aria-label={t('task.moveUp')}>↑</button>
                      <button className="btn sm icon" disabled={index === c.rotationPool.length - 1} onClick={() => move(1)} aria-label={t('task.moveDown')}>↓</button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/* --------------------------------- backups --------------------------------- */
function Backups() {
  const { t, locale } = useI18n();
  const list = useBackups(true);
  const create = useCreateBackup();
  const restore = useRestoreBackup();
  const toast = useToast();
  const [confirm, setConfirm] = useState<string | null>(null);
  const download = async (filename: string) => {
    const res = await fetch(`/api/admin/backups/${encodeURIComponent(filename)}`, {
      headers: { authorization: `Bearer ${getPrefs().adminToken ?? ''}` },
    });
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: filename }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="card">
      <div className="card-title">
        <h2 className="grow">💾 {t('admin.backups')}</h2>
        <button
          className="btn primary sm"
          onClick={() => create.mutate(undefined, { onSuccess: () => toast.show(t('admin.saved')) })}
        >
          {t('admin.backupNow')}
        </button>
      </div>
      <div className="scroll stack" style={{ maxHeight: 280 }}>
        {(list.data ?? []).map((b) => (
          <div key={b.filename} className="tag-row">
            <span>
              {b.filename}
              <br />
              <small>
                {new Date(b.createdAt).toLocaleString(locale)} · {(b.size / 1024).toFixed(0)} KB
              </small>
            </span>
            <span className="row">
              <button className="btn sm" onClick={() => void download(b.filename)}>
                ⬇ {t('admin.download')}
              </button>
              <button className="btn sm" onClick={() => setConfirm(b.filename)}>
                {t('admin.restore')}
              </button>
            </span>
          </div>
        ))}
      </div>
      {confirm && (
        <ConfirmModal
          message={t('admin.restoreConfirm')}
          confirmLabel={t('admin.restore')}
          onClose={() => setConfirm(null)}
          onConfirm={() =>
            restore.mutate(confirm, {
              onSuccess: () => toast.show(t('admin.saved')),
              onError: () => toast.show(t('common.error'), 'error'),
            })
          }
        />
      )}
    </section>
  );
}

/* ---------------------------------- audit ---------------------------------- */
function AuditLog() {
  const { t, locale } = useI18n();
  const list = useAudit(true);
  const undo = useUndoAudit();
  return (
    <section className="card">
      <h2 className="card-title">📜 {t('admin.audit')}</h2>
      <div className="scroll stack" style={{ maxHeight: 300 }}>
        {(list.data ?? []).slice(0, 60).map((a) => (
          <div key={a.id} className="tag-row">
            <span>
              {a.summary}
              <br />
              <small>
                {new Date(a.at).toLocaleString(locale)} · {a.actor}
              </small>
            </span>
            {a.undoable && (
              <button className="btn sm" onClick={() => undo.mutate(a.id)}>
                ↩ {t('common.undo')}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/* --------------------------------- PIN change --------------------------------- */
function ChangePinModal({ forced, onClose }: { forced?: boolean; onClose?: () => void }) {
  const { t } = useI18n();
  const change = useChangePin();
  const toast = useToast();
  const admin = useAdmin();
  const [pin, setPin] = useState('');
  const valid = /^\d{4,8}$/.test(pin);
  return (
    <Modal
      title={t('admin.changePin')}
      onClose={onClose ?? (() => undefined)}
      actions={
        <>
          {!forced && (
            <button className="btn" onClick={onClose}>
              {t('common.cancel')}
            </button>
          )}
          <button
            className="btn primary"
            disabled={!valid}
            onClick={() =>
              change.mutate(pin, {
                onSuccess: () => {
                  toast.show(t('admin.saved'));
                  void admin.logout();
                  onClose?.();
                },
                onError: () => toast.show(t('common.error'), 'error'),
              })
            }
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      {forced && <p style={{ marginBottom: 12, fontWeight: 700 }}>{t('admin.mustChange')}</p>}
      <Field label={t('admin.newPin')}>
        <input
          className="input"
          type="password"
          inputMode="numeric"
          maxLength={8}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          autoComplete="new-password"
        />
      </Field>
    </Modal>
  );
}

function ChangePinCard() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <section className="card row" style={{ justifyContent: 'space-between' }}>
      <h2>🔑 {t('admin.changePin')}</h2>
      <button className="btn" onClick={() => setOpen(true)}>
        {t('common.edit')}
      </button>
      {open && <ChangePinModal onClose={() => setOpen(false)} />}
    </section>
  );
}
