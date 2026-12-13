import { describe, expect, it } from 'vitest';
import { makeCtx } from './helpers.js';
import { balance } from '../src/services/ledger.js';
import { getModules, listChecks, putModule, setCheck } from '../src/services/modules.js';
import { listProfiles } from '../src/services/profiles.js';
import { today } from '../src/services/settings.js';

describe('custom planner blocks', () => {
  it('stores notes/checklists and tracks checklist completion by day without awarding stars', () => {
    const { ctx } = makeCtx();
    const profile = listProfiles(ctx).find((item) => item.role === 'member')!;
    getModules(ctx, profile.id);
    const block = {
      id: 'morning-routine',
      title: { ar: 'روتين الصباح', de: 'Morgenroutine' },
      icon: '☀️',
      color: '#247b78',
      notes: { ar: 'ابدأ بهدوء', de: 'Ruhig beginnen' },
      items: [{ id: 'brush-teeth', title: { ar: 'تنظيف الأسنان', de: 'Zähne putzen' } }],
    };
    putModule(ctx, profile.id, 'customBlocks', { blocks: [block] });
    const before = balance(ctx, profile.id, 'star');
    setCheck(ctx, profile.id, {
      module: 'customBlocks',
      itemKey: 'brush-teeth',
      date: today(ctx),
      checked: true,
    });

    expect(getModules(ctx, profile.id).customBlocks.blocks).toEqual([block]);
    expect(listChecks(ctx, profile.id, [today(ctx)])).toContainEqual({
      module: 'customBlocks',
      itemKey: 'brush-teeth',
      date: today(ctx),
    });
    expect(balance(ctx, profile.id, 'star')).toBe(before);
    expect(() =>
      setCheck(ctx, profile.id, {
        module: 'customBlocks',
        itemKey: 'not-a-checklist-item',
        date: today(ctx),
        checked: true,
      }),
    ).toThrow(/invalid_item/);
  });
});