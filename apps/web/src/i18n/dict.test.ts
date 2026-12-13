import { describe, expect, it } from 'vitest';
import { ar, de } from './dict';
import { pick, translate } from './index';

describe('i18n', () => {
  it('has the same keys in both languages and no empty values', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(ar).sort());
    for (const [k, v] of [...Object.entries(ar), ...Object.entries(de)]) expect(v, k).not.toBe('');
  });
  it('keeps placeholders consistent between languages', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const key of Object.keys(ar) as (keyof typeof ar)[]) expect(vars(de[key]), key).toBe(vars(ar[key]));
  });
  it('interpolates variables', () => {
    expect(translate('de', 'sync.pending', { n: 3 })).toBe('Warten auf Sync: 3');
  });
  it('falls back to the other language for empty text', () => {
    expect(pick('de', { ar: 'مرحبا', de: '' })).toBe('مرحبا');
    expect(pick('ar', { ar: '', de: 'Hallo' })).toBe('Hallo');
  });
});
