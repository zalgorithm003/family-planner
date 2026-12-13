import { useState } from 'react';
import type { Bi, PlanModules } from '@planner/shared';
import { useSaveModule } from '../../api/hooks';
import { useToast } from '../toast';
import { useI18n } from '../../i18n';
import { createClientId } from '../../lib/ids';
import { usePlanActions, type TileProps } from './shared';
import { Check, ConfirmModal, Field, Modal } from '../ui';

type CustomBlock = PlanModules['customBlocks']['blocks'][number];
type CustomItem = CustomBlock['items'][number];
type LocaleKey = keyof Bi;

export function CustomBlocksTile({ plan, edit }: TileProps) {
  const { t, text, lang } = useI18n();
  const { canManage, canAct, toggleCheck } = usePlanActions(plan);
  const saveModule = useSaveModule();
  const toast = useToast();
  const [editing, setEditing] = useState<CustomBlock | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CustomBlock | null>(null);
  const blocks = plan.modules.customBlocks.blocks;

  const saveBlock = (block: CustomBlock) => {
    const next = blocks.some((item) => item.id === block.id)
      ? blocks.map((item) => (item.id === block.id ? block : item))
      : [...blocks, block];
    saveModule.mutate(
      { profileId: plan.profile.id, module: 'customBlocks', data: { blocks: next } },
      {
        onSuccess: () => setEditing(null),
        onError: () => toast.show(t('common.error'), 'error'),
      },
    );
  };

  const removeBlock = (block: CustomBlock) =>
    saveModule.mutate(
      {
        profileId: plan.profile.id,
        module: 'customBlocks',
        data: { blocks: blocks.filter((item) => item.id !== block.id) },
      },
      { onError: () => toast.show(t('common.error'), 'error') },
    );

  return (
    <>
      <div className="tile-body custom-blocks">
        {blocks.length === 0 && <div className="empty">{t('customBlock.empty')}</div>}
        {blocks.map((block) => (
          <section key={block.id} className="custom-block" style={{ borderInlineStartColor: block.color }}>
            <div className="custom-block-head">
              <h3>
                <span>{block.icon}</span> {text(block.title)}
              </h3>
              {edit && canManage && (
                <span className="row">
                  <button className="btn sm icon" onClick={() => setEditing(block)} aria-label={t('common.edit')}>
                    ✎
                  </button>
                  <button
                    className="btn sm icon danger"
                    onClick={() => setDeleting(block)}
                    aria-label={t('common.delete')}
                  >
                    🗑
                  </button>
                </span>
              )}
            </div>
            {block.notes[lang] && <p className="custom-block-notes">{block.notes[lang]}</p>}
            {block.items.map((item) => {
              const checked = plan.checks.some(
                (check) => check.module === 'customBlocks' && check.itemKey === item.id && check.date === plan.today,
              );
              return (
                <div key={item.id} className="custom-block-item">
                  <Check
                    small
                    on={checked}
                    label={text(item.title)}
                    disabled={!canAct}
                    onClick={() => toggleCheck('customBlocks', item.id, plan.today)}
                  />
                  <span>{text(item.title)}</span>
                </div>
              );
            })}
          </section>
        ))}
        {edit && canManage && (
          <button className="btn primary" onClick={() => setEditing('new')}>
            + {t('customBlock.add')}
          </button>
        )}
      </div>
      {editing && (
        <CustomBlockModal
          block={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={saveBlock}
        />
      )}
      {deleting && (
        <ConfirmModal
          danger
          message={t('customBlock.deleteConfirm')}
          confirmLabel={t('common.delete')}
          onClose={() => setDeleting(null)}
          onConfirm={() => removeBlock(deleting)}
        />
      )}
    </>
  );
}

function CustomBlockModal({
  block,
  onClose,
  onSave,
}: {
  block: CustomBlock | null;
  onClose: () => void;
  onSave: (block: CustomBlock) => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState<Bi>(block?.title ?? { ar: '', de: '' });
  const [icon, setIcon] = useState(block?.icon ?? '🧩');
  const [color, setColor] = useState(block?.color ?? '#247b78');
  const [notes, setNotes] = useState<Bi>(block?.notes ?? { ar: '', de: '' });
  const [items, setItems] = useState<CustomItem[]>(block?.items ?? []);
  const updateText = (setter: (value: Bi) => void, value: Bi, locale: LocaleKey, next: string) =>
    setter({ ...value, [locale]: next });
  const addItem = () =>
    setItems((current) => [...current, { id: createClientId(), title: { ar: '', de: '' } }]);
  const updateItem = (id: string, locale: LocaleKey, value: string) =>
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, title: { ...item.title, [locale]: value } } : item,
      ),
    );

  return (
    <Modal
      title={block ? t('customBlock.edit') : t('customBlock.add')}
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            className="btn primary"
            disabled={(!title.ar.trim() && !title.de.trim()) || items.some((item) => !item.title.ar.trim() && !item.title.de.trim())}
            onClick={() =>
              onSave({
                id: block?.id ?? createClientId(),
                title: { ar: title.ar.trim() || title.de.trim(), de: title.de.trim() || title.ar.trim() },
                icon,
                color,
                notes,
                items: items.map((item) => ({
                  ...item,
                  title: { ar: item.title.ar.trim() || item.title.de.trim(), de: item.title.de.trim() || item.title.ar.trim() },
                })),
              })
            }
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form-grid">
          <Field label={t('common.icon')}>
            <input className="input" value={icon} maxLength={16} onChange={(event) => setIcon(event.target.value)} />
          </Field>
          <Field label={t('customBlock.color')}>
            <input className="input color-input" type="color" value={color} onChange={(event) => setColor(event.target.value)} />
          </Field>
        </div>
        <Field label={t('customBlock.titleAr')}>
          <input className="input" dir="rtl" maxLength={300} value={title.ar} onChange={(event) => updateText(setTitle, title, 'ar', event.target.value)} />
        </Field>
        <Field label={t('customBlock.titleDe')}>
          <input className="input" dir="ltr" maxLength={300} value={title.de} onChange={(event) => updateText(setTitle, title, 'de', event.target.value)} />
        </Field>
        <Field label={t('customBlock.notesAr')}>
          <textarea className="input" dir="rtl" rows={3} maxLength={2000} value={notes.ar} onChange={(event) => updateText(setNotes, notes, 'ar', event.target.value)} />
        </Field>
        <Field label={t('customBlock.notesDe')}>
          <textarea className="input" dir="ltr" rows={3} maxLength={2000} value={notes.de} onChange={(event) => updateText(setNotes, notes, 'de', event.target.value)} />
        </Field>
        <div className="row">
          <h3 className="grow">{t('customBlock.checklist')}</h3>
          <button type="button" className="btn sm" onClick={addItem}>+ {t('customBlock.addItem')}</button>
        </div>
        {items.map((item, index) => (
          <div key={item.id} className="custom-item-editor">
            <Field label={`${t('customBlock.item')} ${index + 1} (AR)`}>
              <input className="input" dir="rtl" value={item.title.ar} maxLength={300} onChange={(event) => updateItem(item.id, 'ar', event.target.value)} />
            </Field>
            <Field label={`${t('customBlock.item')} ${index + 1} (DE)`}>
              <input className="input" dir="ltr" value={item.title.de} maxLength={300} onChange={(event) => updateItem(item.id, 'de', event.target.value)} />
            </Field>
            <button type="button" className="btn sm danger" onClick={() => setItems((current) => current.filter((row) => row.id !== item.id))}>
              {t('common.delete')}
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

