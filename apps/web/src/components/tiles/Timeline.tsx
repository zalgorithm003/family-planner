import { useState } from 'react';
import { useClaimTask, useDeleteTask, useReorderTasks, useSetTaskState, useTaskPhoto } from '../../api/hooks';
import { ApiError } from '../../api/client';
import { useI18n } from '../../i18n';
import { play } from '../../lib/sound';
import { Avatar, Check } from '../ui';
import { useToast } from '../toast';
import { useCurrent } from '../../lib/current';
import { TaskModal } from './TaskModal';
import { usePlanActions, type TileProps } from './shared';
import type { TaskDTO } from '@planner/shared';

export function TaskRow({
  task,
  plan,
  edit,
  onEdit,
  onMove,
  index,
  total,
}: {
  task: TaskDTO;
  plan: TileProps['plan'];
  edit: boolean;
  onEdit: (t: TaskDTO) => void;
  onMove?: (index: number, direction: -1 | 1) => void;
  index?: number;
  total?: number;
}) {
  const { t, text, alt } = useI18n();
  const { profiles } = useCurrent();
  const { canToggleTask, canManage, onBadges, active } = usePlanActions(plan);
  const toast = useToast();
  const setState = useSetTaskState(plan.profile.id, onBadges);
  const claim = useClaimTask();
  const photo = useTaskPhoto();
  const del = useDeleteTask();
  const allowed = canToggleTask(task);

  const toggle = () => {
    if (!allowed) return toast.show(t('perm.denied'), 'error');
    play(task.done ? 'uncheck' : 'check');
    setState.mutate(
      { taskId: task.id, done: !task.done },
      {
        onError: (error) =>
          toast.show(
            error instanceof ApiError && error.code === 'plugin_worker_unavailable'
              ? t('plugin.workerUnavailable')
              : t('common.error'),
            'error',
          ),
      },
    );
  };

  return (
    <div className={`item ${task.done ? 'done' : ''}`}>
      <Check on={task.done} onClick={toggle} label={text(task.title)} disabled={!allowed && !edit} />
      {task.time && <span className="time">{task.time}</span>}
      <div className="item-main">
        <div className="item-title">
          {task.icon} {text(task.title)}
        </div>
        <div className="item-sub">
          {alt(task.title)}
          {task.streak > 1 && <> · 🔥 {t('task.streak', { n: task.streak })}</>}
          {task.recurrence !== 'daily' && <> · {t(`rec.${task.recurrence}`)}</>}
          {task.starReward > 0 && <> · ⭐ {task.starReward}</>}
          {task.coinReward > 0 && <> · 🪙 {task.coinReward}</>}
        </div>
      </div>
      {task.photo && (
        <a href={task.photo} target="_blank" rel="noreferrer">
          <img className="thumb" src={task.photo} alt="" loading="lazy" />
        </a>
      )}
      <span className="row" style={{ gap: 2 }}>
        {task.assigneeIds.map((id) => {
          const p = profiles.find((x) => x.id === id);
          return p ? (
            <span key={id} title={text(p.name)}>
              <Avatar profile={p} size={26} />
            </span>
          ) : null;
        })}
      </span>
      {task.claimable && active && (
        <button className="btn sm" onClick={() => claim.mutate({ id: task.id, profileId: active.id })}>
          🙋 {t('task.claim')}
        </button>
      )}
      {allowed && (
        <label className="btn sm icon" title={t('task.photo')} aria-label={t('task.photo')}>
          📷
          <input
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f)
                photo.mutate(
                  { id: task.id, file: f },
                  { onError: () => toast.show(t('common.error'), 'error') },
                );
            }}
          />
        </label>
      )}
      {edit && canManage && (
        <>
          {onMove && index !== undefined && total !== undefined && (
            <>
              <button
                className="btn sm icon"
                onClick={() => onMove(index, -1)}
                disabled={index === 0}
                aria-label={t('task.moveUp')}
                title={t('task.moveUp')}
              >
                ↑
              </button>
              <button
                className="btn sm icon"
                onClick={() => onMove(index, 1)}
                disabled={index === total - 1}
                aria-label={t('task.moveDown')}
                title={t('task.moveDown')}
              >
                ↓
              </button>
            </>
          )}
          <button className="btn sm icon" onClick={() => onEdit(task)} aria-label={t('common.edit')}>
            ✎
          </button>
          <button
            className="btn sm icon danger"
            onClick={() => del.mutate(task.id)}
            aria-label={t('common.delete')}
          >
            🗑
          </button>
        </>
      )}
    </div>
  );
}

export function TimelineTile({ plan, edit }: TileProps) {
  const { t } = useI18n();
  const { canManage } = usePlanActions(plan);
  const [modal, setModal] = useState<{ task?: TaskDTO } | null>(null);
  const tasks = plan.tasks.filter((x) => x.kind === 'timeline');
  const reorder = useReorderTasks();
  const toast = useToast();
  const moveTask = (index: number, direction: -1 | 1) => {
    const next = [...tasks];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    reorder.mutate(
      { profileId: plan.profile.id, taskIds: next.map((task) => task.id) },
      { onError: () => toast.show(t('common.error'), 'error') },
    );
  };
  return (
    <div className="tile-body">
      <div className="scroll stack" style={{ gap: 8 }}>
        {tasks.length === 0 && <div className="empty">{t('task.empty')}</div>}
        {tasks.map((task, index) => (
          <TaskRow
            key={task.id}
            task={task}
            plan={plan}
            edit={edit}
            index={index}
            total={tasks.length}
            onMove={moveTask}
            onEdit={(x) => setModal({ task: x })}
          />
        ))}
      </div>
      {edit && canManage && (
        <button className="btn primary" onClick={() => setModal({})}>
          + {t('task.add')}
        </button>
      )}
      {modal && <TaskModal plan={plan} task={modal.task} kind="timeline" onClose={() => setModal(null)} />}
    </div>
  );
}
