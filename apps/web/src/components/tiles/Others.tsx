import { useState } from 'react';
import { AZKAR_KEYS, PRAYER_KEYS, type DateKey, type ModuleData, type ModuleKey } from '@planner/shared';
import { useCreateHabit, useDeleteHabit, useSaveModule, useSetHabitCheck } from '../../api/hooks';
import { useI18n } from '../../i18n';
import { formatDay } from '../../lib/format';
import { play } from '../../lib/sound';
import { Check, Field, Modal } from '../ui';
import { useToast } from '../toast';
import { TaskModal } from './TaskModal';
import { TaskRow } from './Timeline';
import { EditText, inWeekOrder, usePlanActions, type TileProps } from './shared';
import type { TaskDTO } from '@planner/shared';

function WeekHead({ dates, today }: { dates: DateKey[]; today: DateKey }) {
  const { locale } = useI18n();
  return (
    <tr>
      <th />
      {dates.map((d) => (
        <th key={d} className={d === today ? 'today' : ''}>
          {formatDay(d, locale, { weekday: 'narrow' })}
          <br />
          {formatDay(d, locale, { day: 'numeric' })}
        </th>
      ))}
    </tr>
  );
}

/** Persist one module of the plan, reporting failures. */
function useSaveMod(profileId: string) {
  const save = useSaveModule();
  const toast = useToast();
  const { t } = useI18n();
  return <K extends ModuleKey>(module: K, data: ModuleData<K>) =>
    save.mutate({ profileId, module, data }, { onError: () => toast.show(t('perm.denied'), 'error') });
}

/* --------------------------------- habits --------------------------------- */
export function HabitsTile({ plan, edit }: TileProps) {
  const { t, text } = useI18n();
  const { canAct, canManage, onBadges } = usePlanActions(plan);
  const toast = useToast();
  const setCheck = useSetHabitCheck(plan.profile.id, onBadges);
  const create = useCreateHabit();
  const del = useDeleteHabit();
  const [adding, setAdding] = useState(false);
  const [ar, setAr] = useState('');
  const [de, setDe] = useState('');
  const [icon, setIcon] = useState('⭐');

  return (
    <div className="tile-body">
      <div className="scroll">
        <table className="week-table">
          <thead>
            <WeekHead dates={plan.weekDates} today={plan.today} />
          </thead>
          <tbody>
            {plan.habits.map((h) => (
              <tr key={h.id}>
                <td className="label">
                  {h.icon} {text(h.name)}
                  {h.streak > 1 && <small> 🔥{h.streak}</small>}
                </td>
                {plan.weekDates.map((d) => {
                  const on = h.checkedDates.includes(d);
                  return (
                    <td key={d} style={{ textAlign: 'center' }}>
                      <Check
                        small
                        on={on}
                        label={`${text(h.name)} ${d}`}
                        disabled={d > plan.today}
                        onClick={() => {
                          if (!canAct) return toast.show(t('perm.denied'), 'error');
                          play(on ? 'uncheck' : 'check');
                          setCheck.mutate({ habitId: h.id, date: d, checked: !on });
                        }}
                      />
                    </td>
                  );
                })}
                {edit && canManage && (
                  <td>
                    <button
                      className="btn sm icon danger"
                      onClick={() => del.mutate(h.id)}
                      aria-label={t('common.delete')}
                    >
                      🗑
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && canManage && (
        <button className="btn primary" onClick={() => setAdding(true)}>
          + {t('habit.add')}
        </button>
      )}
      {adding && (
        <Modal
          title={t('habit.add')}
          onClose={() => setAdding(false)}
          actions={
            <>
              <button className="btn" onClick={() => setAdding(false)}>
                {t('common.cancel')}
              </button>
              <button
                className="btn primary"
                disabled={!ar.trim() && !de.trim()}
                onClick={() =>
                  create.mutate(
                    {
                      profileId: plan.profile.id,
                      name: { ar: ar.trim() || de.trim(), de: de.trim() || ar.trim() },
                      icon,
                    },
                    {
                      onSuccess: () => {
                        setAdding(false);
                        setAr('');
                        setDe('');
                      },
                    },
                  )
                }
              >
                {t('common.create')}
              </button>
            </>
          }
        >
          <div className="stack">
            <Field label={t('task.titleAr')}>
              <input className="input" dir="rtl" value={ar} onChange={(e) => setAr(e.target.value)} />
            </Field>
            <Field label={t('task.titleDe')}>
              <input className="input" dir="ltr" value={de} onChange={(e) => setDe(e.target.value)} />
            </Field>
            <Field label={t('common.icon')}>
              <input className="input" value={icon} maxLength={8} onChange={(e) => setIcon(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------------------------- study ---------------------------------- */
export function StudyTile({ plan, edit }: TileProps) {
  const { text } = useI18n();
  const { isChecked, toggleCheck, canManage } = usePlanActions(plan);
  const save = useSaveMod(plan.profile.id);
  const data = plan.modules.study;
  return (
    <div className="tile-body">
      <table className="week-table">
        <thead>
          <WeekHead dates={plan.weekDates} today={plan.today} />
        </thead>
        <tbody>
          {data.subjects.map((s, i) => (
            <tr key={s.key}>
              <td
                className="label"
                style={{ borderInlineStart: `5px solid ${s.color}`, paddingInlineStart: 8 }}
              >
                {edit && canManage ? (
                  <>
                    <EditText
                      label="ar"
                      value={s.label.ar}
                      onCommit={(v) =>
                        save('study', {
                          subjects: data.subjects.map((x, j) =>
                            j === i ? { ...x, label: { ...x.label, ar: v } } : x,
                          ),
                        })
                      }
                    />
                    <EditText
                      label="de"
                      value={s.label.de}
                      onCommit={(v) =>
                        save('study', {
                          subjects: data.subjects.map((x, j) =>
                            j === i ? { ...x, label: { ...x.label, de: v } } : x,
                          ),
                        })
                      }
                    />
                  </>
                ) : (
                  <>
                    {text(s.label)}
                    <br />
                    <small>
                      {text(s.goal)} · {text(s.target)}
                    </small>
                  </>
                )}
              </td>
              {plan.weekDates.map((d) => (
                <td key={d} style={{ textAlign: 'center' }}>
                  <Check
                    small
                    on={isChecked('study', s.key, d)}
                    label={`${text(s.label)} ${d}`}
                    disabled={d > plan.today}
                    onClick={() => toggleCheck('study', s.key, d)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------- spiritual -------------------------------- */
export function SpiritualTile({ plan }: TileProps) {
  const { t, text } = useI18n();
  const { isChecked, toggleCheck } = usePlanActions(plan);
  const rows = inWeekOrder(plan.modules.quran.rows, plan.weekDates);
  return (
    <div className="tile-body">
      <div className="prayers">
        {PRAYER_KEYS.map((k) => (
          <div key={k}>
            {t(`prayer.${k}`)}
            <Check
              on={isChecked('spiritual', k, plan.today)}
              label={t(`prayer.${k}`)}
              onClick={() => toggleCheck('spiritual', k, plan.today)}
            />
          </div>
        ))}
      </div>
      <div className="row" style={{ justifyContent: 'space-around' }}>
        {AZKAR_KEYS.map((k) => (
          <div key={k} className="tag-row" style={{ flex: 1 }}>
            <span>{t(k === 'azkarMorning' ? 'spiritual.morning' : 'spiritual.evening')}</span>
            <Check
              small
              on={isChecked('spiritual', k, plan.today)}
              label={k}
              onClick={() => toggleCheck('spiritual', k, plan.today)}
            />
          </div>
        ))}
      </div>
      <div className="scroll" style={{ maxHeight: 240 }}>
        {rows.map(({ row, date }) => (
          <div
            key={date}
            className={`tag-row ${date === plan.today ? 'today' : ''}`}
            style={{ marginBottom: 6 }}
          >
            <span>
              <b>{t(`weekday.${row.weekday}` as 'weekday.0')}</b> {text(row.child)}
              <br />
              <small>{text(row.review)}</small>
            </span>
            <Check
              small
              on={isChecked('quran', String(row.weekday), date)}
              label={text(row.child)}
              disabled={date > plan.today}
              onClick={() => toggleCheck('quran', String(row.weekday), date)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/* --------------------------- weekday list tiles --------------------------- */
function DayLabel({ weekday, date, today }: { weekday: number; date: DateKey; today: DateKey }) {
  const { t } = useI18n();
  return (
    <b style={date === today ? { color: 'var(--accent)' } : undefined}>
      {t(`weekday.${weekday}` as 'weekday.0')}
    </b>
  );
}

export function SportsTile({ plan, edit }: TileProps) {
  const { t, text } = useI18n();
  const { isChecked, toggleCheck, canManage } = usePlanActions(plan);
  const save = useSaveMod(plan.profile.id);
  const data = plan.modules.sports;
  return (
    <div className="tile-body scroll">
      {inWeekOrder(data.rows, plan.weekDates).map(({ row, date }) => (
        <div key={date} className={`tag-row ${date === plan.today ? 'today' : ''}`}>
          <span style={{ flex: 1 }}>
            <DayLabel weekday={row.weekday} date={date} today={plan.today} />{' '}
            {edit && canManage ? (
              <span className="stack" style={{ gap: 4 }}>
                <EditText
                  label={`${t('common.arabic')}`}
                  value={row.activity.ar}
                  onCommit={(v) =>
                    save('sports', {
                      rows: data.rows.map((r) =>
                        r.weekday === row.weekday ? { ...r, activity: { ...r.activity, ar: v } } : r,
                      ),
                    })
                  }
                />
                <EditText
                  label={`${t('common.german')}`}
                  value={row.activity.de}
                  onCommit={(v) =>
                    save('sports', {
                      rows: data.rows.map((r) =>
                        r.weekday === row.weekday ? { ...r, activity: { ...r.activity, de: v } } : r,
                      ),
                    })
                  }
                />
              </span>
            ) : (
              text(row.activity)
            )}
          </span>
          <Check
            small
            on={isChecked('sports', String(row.weekday), date)}
            label={text(row.activity)}
            disabled={date > plan.today}
            onClick={() => toggleCheck('sports', String(row.weekday), date)}
          />
        </div>
      ))}
    </div>
  );
}

export function DrivingTile({ plan, edit }: TileProps) {
  const { t, text } = useI18n();
  const { isChecked, toggleCheck, canManage } = usePlanActions(plan);
  const save = useSaveMod(plan.profile.id);
  const data = plan.modules.driving;
  return (
    <div className="tile-body scroll">
      {inWeekOrder(data.rows, plan.weekDates).map(({ row, date }) => (
        <div key={date} className={`tag-row ${date === plan.today ? 'today' : ''}`}>
          <span style={{ flex: 1 }}>
            <DayLabel weekday={row.weekday} date={date} today={plan.today} />{' '}
            {edit && canManage ? (
              <span className="stack" style={{ gap: 4 }}>
                <EditText
                  label={t('common.arabic')}
                  value={row.questions.ar}
                  onCommit={(v) =>
                    save('driving', {
                      rows: data.rows.map((r) =>
                        r.weekday === row.weekday ? { ...r, questions: { ...r.questions, ar: v } } : r,
                      ),
                    })
                  }
                />
                <EditText
                  label={t('common.german')}
                  value={row.questions.de}
                  onCommit={(v) =>
                    save('driving', {
                      rows: data.rows.map((r) =>
                        r.weekday === row.weekday ? { ...r, questions: { ...r.questions, de: v } } : r,
                      ),
                    })
                  }
                />
              </span>
            ) : (
              text(row.questions)
            )}
          </span>
          <Check
            small
            on={isChecked('driving', String(row.weekday), date)}
            label={text(row.questions)}
            disabled={date > plan.today}
            onClick={() => toggleCheck('driving', String(row.weekday), date)}
          />
        </div>
      ))}
    </div>
  );
}

export function HobbiesTile({ plan, edit }: TileProps) {
  const { t, text } = useI18n();
  const { canManage } = usePlanActions(plan);
  const save = useSaveMod(plan.profile.id);
  const data = plan.modules.hobbies;
  return (
    <div className="tile-body scroll">
      {inWeekOrder(data.rows, plan.weekDates).map(({ row, date }) => (
        <div key={date} className={`tag-row ${date === plan.today ? 'today' : ''}`}>
          <span style={{ flex: 1 }}>
            <DayLabel weekday={row.weekday} date={date} today={plan.today} />{' '}
            {edit && canManage ? (
              <span className="stack" style={{ gap: 4 }}>
                <EditText
                  label={t('common.arabic')}
                  value={row.activity.ar}
                  onCommit={(v) =>
                    save('hobbies', {
                      rows: data.rows.map((r) =>
                        r.weekday === row.weekday ? { ...r, activity: { ...r.activity, ar: v } } : r,
                      ),
                    })
                  }
                />
                <EditText
                  label={t('common.german')}
                  value={row.activity.de}
                  onCommit={(v) =>
                    save('hobbies', {
                      rows: data.rows.map((r) =>
                        r.weekday === row.weekday ? { ...r, activity: { ...r.activity, de: v } } : r,
                      ),
                    })
                  }
                />
              </span>
            ) : (
              <>
                {row.icon} {text(row.activity)}
              </>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

export function MealsTile({ plan, edit }: TileProps) {
  const { t, text } = useI18n();
  const { canManage } = usePlanActions(plan);
  const save = useSaveMod(plan.profile.id);
  const data = plan.modules.meals;
  const patch = (weekday: number, part: 'lunch' | 'dinner', lang: 'ar' | 'de', v: string) =>
    save('meals', {
      rows: data.rows.map((r) => (r.weekday === weekday ? { ...r, [part]: { ...r[part], [lang]: v } } : r)),
    });
  return (
    <div className="tile-body scroll">
      {inWeekOrder(data.rows, plan.weekDates).map(({ row, date }) => (
        <div
          key={date}
          className={`tag-row ${date === plan.today ? 'today' : ''}`}
          style={{ alignItems: 'start' }}
        >
          <DayLabel weekday={row.weekday} date={date} today={plan.today} />
          {edit && canManage ? (
            <span className="form-grid" style={{ flex: 1 }}>
              <EditText
                label={`${t('meals.lunch')} AR`}
                value={row.lunch.ar}
                onCommit={(v) => patch(row.weekday, 'lunch', 'ar', v)}
              />
              <EditText
                label={`${t('meals.lunch')} DE`}
                value={row.lunch.de}
                onCommit={(v) => patch(row.weekday, 'lunch', 'de', v)}
              />
              <EditText
                label={`${t('meals.dinner')} AR`}
                value={row.dinner.ar}
                onCommit={(v) => patch(row.weekday, 'dinner', 'ar', v)}
              />
              <EditText
                label={`${t('meals.dinner')} DE`}
                value={row.dinner.de}
                onCommit={(v) => patch(row.weekday, 'dinner', 'de', v)}
              />
            </span>
          ) : (
            <span style={{ flex: 1, textAlign: 'end' }}>
              🍽️ {text(row.lunch)}
              <br />
              🌙 {text(row.dinner)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export function ReadingTile({ plan, edit }: TileProps) {
  const { t } = useI18n();
  const { canManage } = usePlanActions(plan);
  const save = useSaveMod(plan.profile.id);
  const data = plan.modules.reading;
  const patch = (weekday: number, key: 'arabic' | 'german', v: string) =>
    save('reading', { rows: data.rows.map((r) => (r.weekday === weekday ? { ...r, [key]: v } : r)) });
  return (
    <div className="tile-body">
      <div className="tag-row" style={{ fontWeight: 800 }}>
        <span />
        <span>
          {t('reading.arabic')} / {t('reading.german')}
        </span>
      </div>
      {inWeekOrder(data.rows, plan.weekDates).map(({ row, date }) => (
        <div key={date} className={`tag-row ${date === plan.today ? 'today' : ''}`}>
          <DayLabel weekday={row.weekday} date={date} today={plan.today} />
          {edit && canManage ? (
            <span className="row" style={{ flexWrap: 'nowrap' }}>
              <EditText
                label={t('reading.arabic')}
                value={row.arabic}
                onCommit={(v) => patch(row.weekday, 'arabic', v)}
              />
              <EditText
                label={t('reading.german')}
                value={row.german}
                onCommit={(v) => patch(row.weekday, 'german', v)}
              />
            </span>
          ) : (
            <span>
              {row.arabic} / {row.german}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/* --------------------------------- chores --------------------------------- */
export function ChoresTile({ plan, edit }: TileProps) {
  const { t, text } = useI18n();
  const { canManage } = usePlanActions(plan);
  const [modal, setModal] = useState<{ task?: TaskDTO } | null>(null);
  const chores = plan.tasks.filter((x) => x.kind === 'chore');
  return (
    <div className="tile-body">
      <div className="label">{t('chores.daily')}</div>
      <div className="scroll stack" style={{ gap: 8, maxHeight: 280 }}>
        {chores.map((c) => (
          <TaskRow key={c.id} task={c} plan={plan} edit={edit} onEdit={(x) => setModal({ task: x })} />
        ))}
      </div>
      {edit && canManage && (
        <button className="btn primary" onClick={() => setModal({})}>
          + {t('task.add')}
        </button>
      )}
      <div className="label" style={{ marginTop: 6 }}>
        {t('chores.weekly')}
      </div>
      {inWeekOrder(plan.modules.weeklyChores.rows, plan.weekDates).map(({ row, date }) => (
        <div key={date} className={`tag-row ${date === plan.today ? 'today' : ''}`}>
          <DayLabel weekday={row.weekday} date={date} today={plan.today} />
          <span>{text(row.task)}</span>
        </div>
      ))}
      {modal && <TaskModal plan={plan} task={modal.task} kind="chore" onClose={() => setModal(null)} />}
    </div>
  );
}

/* --------------------------------- alarms --------------------------------- */
export function AlarmsTile({ plan, edit }: TileProps) {
  const { t, text, lang } = useI18n();
  const { canManage } = usePlanActions(plan);
  const save = useSaveMod(plan.profile.id);
  const items = plan.modules.alarms.items;
  const patch = (id: string, change: Partial<(typeof items)[number]>) =>
    save('alarms', { items: items.map((a) => (a.id === id ? { ...a, ...change } : a)) });
  return (
    <div className="tile-body">
      {items.map((a) => (
        <div key={a.id} className="tag-row">
          {edit && canManage ? (
            <>
              <input
                className="input"
                type="time"
                style={{ width: 110, minHeight: 36 }}
                value={a.time}
                onChange={(e) => e.target.value && patch(a.id, { time: e.target.value })}
                aria-label="time"
              />
              <EditText
                label="ar"
                value={a.label.ar}
                onCommit={(v) => patch(a.id, { label: { ...a.label, ar: v } })}
              />
              <EditText
                label="de"
                value={a.label.de}
                onCommit={(v) => patch(a.id, { label: { ...a.label, de: v } })}
              />
              <button
                className="btn sm icon danger"
                onClick={() => save('alarms', { items: items.filter((x) => x.id !== a.id) })}
                aria-label={t('common.delete')}
              >
                🗑
              </button>
            </>
          ) : (
            <>
              <span>
                {a.icon} {text(a.label)}
              </span>
              <b>{a.time}</b>
            </>
          )}
        </div>
      ))}
      {edit && canManage && (
        <button
          className="btn"
          onClick={() =>
            save('alarms', {
              items: [
                ...items,
                {
                  id: `al${Date.now().toString(36)}`,
                  time: '08:00',
                  label: { ar: 'تذكير', de: 'Erinnerung' },
                  icon: '⏰',
                  notify: true,
                },
              ],
            })
          }
        >
          + {t('alarms.add')}
        </button>
      )}
      <a className="btn" href={`/api/profiles/${plan.profile.id}/alarms.ics?lang=${lang}`}>
        📆 {t('alarms.export')}
      </a>
    </div>
  );
}

/* ------------------------------ balance & quote ------------------------------ */
export function BalanceTile({ plan, edit }: TileProps) {
  const { t, lang } = useI18n();
  const { canManage } = usePlanActions(plan);
  const save = useSaveMod(plan.profile.id);
  const data = plan.modules.balance;
  const cols = [
    ['self', '🧍'],
    ['family', '👪'],
    ['soul', '💗'],
  ] as const;
  return (
    <div className="balance">
      {cols.map(([key, icon]) => (
        <div key={key} className="tag-row" style={{ display: 'block' }}>
          <h3>
            {icon} {t(`balance.${key}`)}
          </h3>
          {edit && canManage ? (
            <textarea
              className="textarea"
              defaultValue={data[key][lang].join('\n')}
              aria-label={key}
              onBlur={(e) =>
                save('balance', {
                  ...data,
                  [key]: {
                    ...data[key],
                    [lang]: e.target.value
                      .split('\n')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                })
              }
            />
          ) : (
            <ul>
              {data[key][lang].map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

export function MotivationTile({ plan, edit }: TileProps) {
  const { text } = useI18n();
  const { canManage } = usePlanActions(plan);
  const save = useSaveMod(plan.profile.id);
  const m = plan.modules.motivation;
  const editing = edit && canManage;
  const field = (k: 'verse' | 'verseRef' | 'quote' | 'quoteRef') => (
    <div className="form-grid">
      <EditText
        label={`${k} AR`}
        value={m[k].ar}
        onCommit={(v) => save('motivation', { ...m, [k]: { ...m[k], ar: v } })}
      />
      <EditText
        label={`${k} DE`}
        value={m[k].de}
        onCommit={(v) => save('motivation', { ...m, [k]: { ...m[k], de: v } })}
      />
    </div>
  );
  return (
    <div className="tile-body">
      <div className="quote">
        {editing ? (
          <>
            {field('verse')}
            {field('verseRef')}
          </>
        ) : (
          <>
            <b>{text(m.verse)}</b>
            <small style={{ display: 'block', marginTop: 4 }}>{text(m.verseRef)}</small>
          </>
        )}
      </div>
      <div className="quote alt">
        {editing ? (
          <>
            {field('quote')}
            {field('quoteRef')}
          </>
        ) : (
          <>
            {text(m.quote)}
            {text(m.quoteRef) && <small style={{ display: 'block' }}>{text(m.quoteRef)}</small>}
          </>
        )}
      </div>
    </div>
  );
}
