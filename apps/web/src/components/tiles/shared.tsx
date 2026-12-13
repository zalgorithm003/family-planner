import { useState } from 'react';
import type { CheckModule, DateKey, PlanDTO, TaskDTO } from '@planner/shared';
import { useSetCheck } from '../../api/hooks';
import { useI18n } from '../../i18n';
import { useCurrent } from '../../lib/current';
import { play } from '../../lib/sound';
import { useToast } from '../toast';

export interface TileProps {
  plan: PlanDTO;
  edit: boolean;
}

export const dayOf = (key: DateKey): number => new Date(`${key}T00:00:00Z`).getUTCDay();

/** Rows keyed by weekday, arranged in the plan's week order. */
export function inWeekOrder<T extends { weekday: number }>(
  rows: T[],
  weekDates: DateKey[],
): { row: T; date: DateKey }[] {
  return weekDates.flatMap((date) => {
    const row = rows.find((r) => r.weekday === dayOf(date));
    return row ? [{ row, date }] : [];
  });
}

/** Permission and mutation helpers shared by all tiles. */
export function usePlanActions(plan: PlanDTO) {
  const { active, canManage } = useCurrent();
  const toast = useToast();
  const { t, lang, text } = useI18n();
  const canAct = canManage || active?.id === plan.profile.id;
  const canToggleTask = (task: TaskDTO) => canAct || (!!active && task.assigneeIds.includes(active.id));

  const onBadges = (badges: { nameAr: string; nameDe: string }[]) => {
    play('reward');
    for (const b of badges) toast.show(t('badge.earned', { name: lang === 'de' ? b.nameDe : b.nameAr }));
  };
  const setCheck = useSetCheck(plan.profile.id, onBadges);

  const isChecked = (module: CheckModule, itemKey: string, date: DateKey) =>
    plan.checks.some((c) => c.module === module && c.itemKey === itemKey && c.date === date);
  const toggleCheck = (module: CheckModule, itemKey: string, date: DateKey) => {
    if (!canAct) return toast.show(t('perm.denied'), 'error');
    const checked = !isChecked(module, itemKey, date);
    play(checked ? 'check' : 'uncheck');
    setCheck.mutate(
      { module, itemKey, date, checked },
      { onError: () => toast.show(t('common.error'), 'error') },
    );
  };
  return { canAct, canManage, canToggleTask, onBadges, isChecked, toggleCheck, active, text, t, lang };
}

/** Text input that commits on blur/Enter, for inline editing inside tiles. */
export function EditText({
  value,
  onCommit,
  placeholder,
  label,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  label: string;
}) {
  const [draft, setDraft] = useState(value);
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    setPrev(value);
    setDraft(value);
  }
  return (
    <input
      className="input"
      style={{ minHeight: 36, padding: '4px 8px' }}
      value={draft}
      placeholder={placeholder}
      aria-label={label}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && onCommit(draft)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}
