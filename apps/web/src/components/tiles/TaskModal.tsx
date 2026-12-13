import { useState } from 'react';
import { RECURRENCES, type PlanDTO, type Recurrence, type TaskDTO, type TaskKind } from '@planner/shared';
import { useCreateTask, usePlugins, useUpdateTask } from '../../api/hooks';
import { useI18n } from '../../i18n';
import { Avatar, Field, Modal, Switch } from '../ui';
import { useToast } from '../toast';
import { useCurrent } from '../../lib/current';

export function TaskModal({
  plan,
  task,
  kind,
  onClose,
}: {
  plan: PlanDTO;
  task?: TaskDTO;
  kind: TaskKind;
  onClose: () => void;
}) {
  const { t, text } = useI18n();
  const { profiles } = useCurrent();
  const toast = useToast();
  const create = useCreateTask();
  const update = useUpdateTask();
  const plugins = usePlugins();
  const [time, setTime] = useState(task?.time ?? '');
  const [ar, setAr] = useState(task?.title.ar ?? '');
  const [de, setDe] = useState(task?.title.de ?? '');
  const [icon, setIcon] = useState(task?.icon ?? '✅');
  const [recurrence, setRecurrence] = useState<Recurrence>(task?.recurrence ?? 'daily');
  const [starReward, setStarReward] = useState(task?.starReward ?? 1);
  const [coinReward, setCoinReward] = useState(task?.coinReward ?? 0);
  const [pluginId, setPluginId] = useState(task?.pluginId ?? '');
  const [assignees, setAssignees] = useState<string[]>(task?.assigneeIds ?? [plan.profile.id]);
  const [claimable, setClaimable] = useState(task?.claimable ?? false);

  const save = () => {
    const title = { ar: ar.trim() || de.trim(), de: de.trim() || ar.trim() };
    if (!title.ar) return;
    const done = { onSuccess: onClose, onError: () => toast.show(t('perm.denied'), 'error') };
    if (task)
      update.mutate(
        {
          id: task.id,
          time,
          title,
          icon,
          recurrence,
          starReward,
          coinReward,
          pluginId: pluginId || null,
          assigneeIds: assignees,
          claimable,
        },
        done,
      );
    else
      create.mutate(
        {
          profileId: plan.profile.id,
          kind,
          time,
          title,
          icon,
          recurrence,
          starReward,
          coinReward,
          pluginId: pluginId || null,
          assigneeIds: assignees,
          claimable,
        },
        done,
      );
  };
  const toggle = (id: string) =>
    setAssignees((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <Modal
      title={task ? t('task.edit') : t('task.add')}
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn primary" onClick={save} disabled={!ar.trim() && !de.trim()}>
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form-grid">
          {kind === 'timeline' && (
            <Field label={t('task.time')}>
              <input
                className="input"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                placeholder="07:30 - 08:00"
              />
            </Field>
          )}
          <Field label={t('common.icon')}>
            <input className="input" value={icon} maxLength={8} onChange={(e) => setIcon(e.target.value)} />
          </Field>
        </div>
        <Field label={t('task.titleAr')}>
          <input className="input" dir="rtl" value={ar} onChange={(e) => setAr(e.target.value)} />
        </Field>
        <Field label={t('task.titleDe')}>
          <input className="input" dir="ltr" value={de} onChange={(e) => setDe(e.target.value)} />
        </Field>
        <Field label={t('task.recurrence')}>
          <select
            className="select"
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value as Recurrence)}
          >
            {RECURRENCES.map((r) => (
              <option key={r} value={r}>
                {t(`rec.${r}`)}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-grid">
          <Field label={t('task.starReward')}>
            <input
              className="input"
              type="number"
              min={0}
              max={1000}
              value={starReward}
              onChange={(e) => setStarReward(Number(e.target.value))}
            />
          </Field>
          <Field label={t('task.coinReward')}>
            <input
              className="input"
              type="number"
              min={0}
              max={100000}
              value={coinReward}
              onChange={(e) => setCoinReward(Number(e.target.value))}
            />
          </Field>
        </div>
        <Field label={t('task.plugin')}>
          <select className="select" value={pluginId} onChange={(e) => setPluginId(e.target.value)}>
            <option value="">{t('task.noPlugin')}</option>
            {(plugins.data ?? []).map((plugin) => (
              <option key={plugin.id} value={plugin.id}>
                {plugin.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="field">
          <span className="label">{t('task.assignees')}</span>
          <div className="row">
            {profiles.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`chip ${assignees.includes(p.id) ? 'on' : ''}`}
                data-color={p.theme}
                aria-pressed={assignees.includes(p.id)}
                onClick={() => toggle(p.id)}
              >
                <Avatar profile={p} size={22} /> {text(p.name)}
              </button>
            ))}
          </div>
        </div>
        <Switch label={t('task.claimable')} checked={claimable} onChange={setClaimable} />
      </div>
    </Modal>
  );
}
