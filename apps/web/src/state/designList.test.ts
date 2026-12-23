import type { DesignCard } from '@charm-studio/persistence';
import { describe, expect, it } from 'vitest';
import { apartName, mergeDesigns } from './designList';

const card = (id: string, version: string, day: number, copied?: string): DesignCard => ({ id, version, name: `${id} ${version}`, savedAt: `2026-12-${day}T10:00:00.000Z`, about: '', picture: null, ...(copied && { copied }) });
const folder = (...cards: DesignCard[]) => new Map(cards.map((c) => [c.id, c]));
const seen = (list: ReturnType<typeof mergeDesigns>) => list.map((c) => `${c.name}${c.waiting ? ' waiting' : ''}`);

describe('one list of the designs here and in the folder', () => {
  it('shows each design once, newest first, and marks what is not in the folder yet', () => {
    const here = [card('new', '1', 10), card('same', '1', 11, '1'), card('changed', '2', 12, '1'), card('older', '1', 13, '1')];
    expect(seen(mergeDesigns(here, folder(card('same', '1', 11), card('changed', '1', 9), card('older', '2', 15), card('theirs', '1', 14))))).toEqual(['older 2', 'theirs 1', 'changed 2 waiting', 'same 1', 'new 1 waiting']);
  });
  it('shows what is here while the folder cannot be read, and hides what is being deleted unless it changed since', () => {
    expect(seen(mergeDesigns([card('a', '1', 10, '1')], folder()))).toEqual(['a 1']);
    expect(seen(mergeDesigns([], folder(card('a', '1', 10), card('b', '2', 9)), { a: '1', b: '1' }))).toEqual(['b 2']);
  });
  it('names a design that was changed on both after the device, once', () => {
    expect(apartName('Bunny', true)).toBe('Bunny (from the phone)');
    expect(apartName('Bunny (from the phone)', true)).toBe('Bunny (from the phone)');
    expect(apartName('Bunny', false)).toBe('Bunny (from the computer)');
    expect(apartName('x'.repeat(200), false)).toHaveLength(120);
  });
});
