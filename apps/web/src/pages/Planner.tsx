import { useState, type ComponentType } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { TILE_KEYS, type PlanDTO, type RewardDTO, type TileKey } from '@planner/shared';
import { usePlan, useSaveModule } from '../api/hooks';
import { Avatar, Loading } from '../components/ui';
import { useToast } from '../components/toast';
import { TimelineTile } from '../components/tiles/Timeline';
import { CustomBlocksTile } from '../components/tiles/CustomBlocks';
import {
  AlarmsTile,
  BalanceTile,
  ChoresTile,
  DrivingTile,
  HabitsTile,
  HobbiesTile,
  MealsTile,
  MotivationTile,
  ReadingTile,
  SpiritualTile,
  SportsTile,
  StudyTile,
} from '../components/tiles/Others';
import type { TileProps } from '../components/tiles/shared';
import { useI18n, type DictKey } from '../i18n';
import { useCurrent } from '../lib/current';
import { setPrefs } from '../state/session';

const TILES: Record<
  TileKey,
  { icon: string; size: '' | 'wide' | 'full'; Component: ComponentType<TileProps> }
> = {
  timeline: { icon: '⏰', size: 'wide', Component: TimelineTile },
  habits: { icon: '💧', size: '', Component: HabitsTile },
  study: { icon: '📚', size: '', Component: StudyTile },
  spiritual: { icon: '🕌', size: '', Component: SpiritualTile },
  sports: { icon: '🏃', size: '', Component: SportsTile },
  hobbies: { icon: '🎨', size: '', Component: HobbiesTile },
  driving: { icon: '🚗', size: '', Component: DrivingTile },
  meals: { icon: '🍽️', size: 'wide', Component: MealsTile },
  chores: { icon: '🧹', size: '', Component: ChoresTile },
  reading: { icon: '📖', size: '', Component: ReadingTile },
  alarms: { icon: '🔔', size: '', Component: AlarmsTile },
  balance: { icon: '⚖️', size: 'full', Component: BalanceTile },
  motivation: { icon: '✨', size: '', Component: MotivationTile },
  customBlocks: { icon: '🧩', size: 'wide', Component: CustomBlocksTile },
};

function TileShell({ id, plan, edit }: { id: TileKey; plan: PlanDTO; edit: boolean }) {
  const { t } = useI18n();
  const def = TILES[id];
  const sortable = useSortable({ id, disabled: !edit });
  const style = { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition };
  return (
    <section
      ref={sortable.setNodeRef}
      style={style}
      className={`card tile ${def.size} ${sortable.isDragging ? 'dragging' : ''}`}
      data-color={plan.profile.theme}
      aria-labelledby={`tile-${id}`}
    >
      <h2 className="card-title" id={`tile-${id}`}>
        <span aria-hidden="true">{def.icon}</span>
        <span className="grow">{t(`tile.${id}` as DictKey)}</span>
        {edit && (
          <button
            className="drag-handle btn ghost sm"
            {...sortable.attributes}
            {...sortable.listeners}
            aria-label="drag"
          >
            ⠿
          </button>
        )}
      </h2>
      <def.Component plan={plan} edit={edit} />
    </section>
  );
}

function Hero({ plan, rewards }: { plan: PlanDTO; rewards: RewardDTO[] }) {
  const { t, text, alt } = useI18n();
  const { profile, modules } = plan;
  const next = rewards.find((r) => r.cost > profile.coins);
  return (
    <>
      <div className="hero" data-color={profile.theme}>
        <div className="stack" style={{ gap: 4 }}>
          <h1>
            <Avatar profile={profile} size={52} /> {text(profile.name)}
          </h1>
          <div>
            {text(modules.header.title)} — <span className="muted">{text(modules.header.subtitle)}</span>
          </div>
          <small>
            “{text(modules.header.motto)}” · {alt(profile.name)}
          </small>
        </div>
        <div className="counters">
          <div className="counter">
            ⭐ {profile.stars}
            <small>{t('planner.stars')}</small>
          </div>
          <div className="counter">
            🪙 {profile.coins}
            <small>{t('planner.coins')}</small>
          </div>
        </div>
      </div>
      <div className="milestones" data-color={profile.theme}>
        {rewards.map((r) => (
          <span key={r.id} className={`chip ${profile.coins >= r.cost ? 'on' : 'lock'}`}>
            {profile.coins >= r.cost ? '🔓' : '🔒'} {r.icon} {text(r.name)} · {r.cost}🪙
          </span>
        ))}
        <span className="muted" style={{ alignSelf: 'center' }}>
          {next
            ? `${t('planner.next')}: ${text(next.name)} (${next.cost - profile.coins}🪙)`
            : t('planner.allRewards')}
        </span>
      </div>
    </>
  );
}

export function Planner() {
  const { t, text } = useI18n();
  const { boot, profiles, active, canManage } = useCurrent();
  const [viewId, setViewId] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [showTileSettings, setShowTileSettings] = useState(false);
  const toast = useToast();
  const saveModule = useSaveModule();
  const viewing = profiles.find((p) => p.id === viewId) ?? active;
  const plan = usePlan(viewing?.id ?? null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (boot.isLoading || !viewing) return <Loading />;
  if (plan.isLoading || !plan.data) return <Loading />;
  const data = plan.data;
  const order = [
    ...data.modules.layout.tileOrder.filter((k) => k in TILES),
    ...TILE_KEYS.filter((k) => !data.modules.layout.tileOrder.includes(k)),
  ];
  const hiddenTileKeys = data.modules.layout.hiddenTileKeys;
  const visibleOrder = order.filter(
    (key) =>
      !hiddenTileKeys.includes(key) &&
      (key !== 'customBlocks' || data.modules.customBlocks.blocks.length > 0 || edit),
  );

  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    if (!over || a.id === over.id) return;
    const nextVisible = arrayMove(
      visibleOrder,
      visibleOrder.indexOf(a.id as TileKey),
      visibleOrder.indexOf(over.id as TileKey),
    );
    const nextOrder = [...nextVisible, ...order.filter((key) => hiddenTileKeys.includes(key))];
    saveModule.mutate(
      {
        profileId: viewing.id,
        module: 'layout',
        data: { tileOrder: nextOrder, hiddenTileKeys },
      },
      { onError: () => toast.show(t('perm.denied'), 'error') },
    );
  };

  const toggleTile = (key: TileKey) => {
    const nextHidden = hiddenTileKeys.includes(key)
      ? hiddenTileKeys.filter((item) => item !== key)
      : [...hiddenTileKeys, key];
    saveModule.mutate(
      {
        profileId: viewing.id,
        module: 'layout',
        data: { tileOrder: order, hiddenTileKeys: nextHidden },
      },
      { onError: () => toast.show(t('perm.denied'), 'error') },
    );
  };

  return (
    <>
      <div className="profile-tabs" role="tablist">
        {profiles.map((p) => (
          <button
            key={p.id}
            role="tab"
            className="profile-tab"
            data-color={p.theme}
            aria-pressed={p.id === viewing.id}
            aria-selected={p.id === viewing.id}
            onClick={() => {
              setViewId(p.id);
              setPrefs({ activeProfileId: p.id });
              setEdit(false);
              setShowTileSettings(false);
            }}
          >
            <Avatar profile={p} size={38} /> {text(p.name)}
          </button>
        ))}
        <span className="grow" />
        {canManage && (
          <button
            className={`btn ${edit ? 'primary' : ''}`}
            onClick={() => {
              setEdit((current) => !current);
              setShowTileSettings(false);
            }}
          >
            {edit ? `✔ ${t('planner.done')}` : `✎ ${t('planner.edit')}`}
          </button>
        )}
      </div>
      {edit && canManage && (
        <section className="tile-manager" aria-label={t('planner.customizeTiles')}>
          <div className="row tile-manager-head">
            <h2>{t('planner.customizeTiles')}</h2>
            <button
              className="btn ghost sm"
              aria-expanded={showTileSettings}
              onClick={() => setShowTileSettings((current) => !current)}
            >
              {showTileSettings ? t('common.close') : t('common.edit')}
            </button>
          </div>
          {showTileSettings && (
            <div className="tile-options">
              {TILE_KEYS.map((key) => {
                const visible = !hiddenTileKeys.includes(key);
                return (
                  <label key={key} className="tile-option">
                    <input
                      type="checkbox"
                      checked={visible}
                      disabled={visible && visibleOrder.length === 1}
                      onChange={() => toggleTile(key)}
                    />
                    <span aria-hidden="true">{TILES[key].icon}</span>
                    {t(`tile.${key}` as DictKey)}
                  </label>
                );
              })}
            </div>
          )}
        </section>
      )}
      <Hero plan={data} rewards={boot.data?.rewards ?? []} />
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={visibleOrder} strategy={rectSortingStrategy}>
          <div className="tiles">
            {visibleOrder.map((key) => (
              <TileShell key={key} id={key} plan={data} edit={edit} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </>
  );
}
