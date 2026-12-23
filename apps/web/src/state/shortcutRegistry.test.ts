import { describe, expect, it, vi } from 'vitest';
import {
  alsoUsedBy, chordLabel, chordOf, conflictOf, eventOf, keysFor, parseOverrides, rebind, refuseChord, resetKeys, resolveKey, SHORTCUTS,
  type KeyLike, type KeyOverrides,
} from './shortcutRegistry';

const press = (key: string, mod: Partial<KeyLike> = {}): KeyLike => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mod });

describe('shortcut registry', () => {
  it('has unique ids and no default key twice in one context', () => {
    expect(new Set(SHORTCUTS.map((a) => a.id)).size).toBe(SHORTCUTS.length);
    const seen = new Map<string, string>();
    for (const a of SHORTCUTS) for (const k of a.keys) {
      const at = `${a.context} ${k}`;
      expect(seen.get(at), `${at}: ${seen.get(at)} and ${a.id}`).toBeUndefined();
      seen.set(at, a.id);
    }
  });

  it('writes every default key the way a press of it is read', () => {
    for (const a of SHORTCUTS) for (const k of a.keys) expect(chordOf(eventOf(k))).toBe(k);
  });

  it('reads presses: Cmd as Ctrl, Caps Lock, Shift in symbols, modifiers alone', () => {
    expect(chordOf(press('g', { metaKey: true, shiftKey: true }))).toBe('Ctrl+Shift+G');
    expect(chordOf(press('M'))).toBe('M');
    expect(chordOf(press('?', { shiftKey: true }))).toBe('?');
    expect(chordOf(press('+', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Plus');
    expect(chordOf(press('ArrowUp', { shiftKey: true }))).toBe('Shift+ArrowUp');
    expect(chordOf(press('Shift', { shiftKey: true }))).toBeNull();
    expect(chordOf(press('Dead'))).toBeNull();
    expect(chordLabel('Ctrl+Plus')).toBe('Ctrl++');
    expect(chordLabel('Delete')).toBe('Del');
  });

  it('resolves presses, narrower place first, Shift on top of a key counting as that key', () => {
    expect(resolveKey({}, press('z', { ctrlKey: true, shiftKey: true }), ['app'])).toEqual({ id: 'redo', shift: false });
    expect(resolveKey({}, press('ArrowLeft', { shiftKey: true }), ['app'])).toEqual({ id: 'nudgeLeft', shift: true });
    expect(resolveKey({}, press('H', { shiftKey: true }), ['app'])?.id).toBe('hide');
    expect(resolveKey({}, press('h'), ['app'])?.id).toBe('hole');
    expect(resolveKey({}, press('d', { altKey: true }), ['app'])).toBeNull();
    expect(resolveKey({}, press('Enter'), ['app'])).toBeNull();
    expect(resolveKey({}, press('Enter'), ['cut', 'app'])?.id).toBe('cutApply');
    // A key the user gives to an app action still means the narrower one in its place.
    const o = rebind({}, 'measure', 'K');
    expect(resolveKey(o, press('k'), ['app'])?.id).toBe('measure');
    expect(resolveKey(o, press('k'), ['art', 'app'])?.id).toBe('cutLine');
  });
});

describe('keys of the drawing page', () => {
  it('are their own: the same letter means something else on the workplane', () => {
    expect(resolveKey({}, press('b'), ['sketch'])?.id).toBe('sketchBox');
    expect(resolveKey({}, press('B', { shiftKey: true }), ['sketch'])).toEqual({ id: 'sketchBend', shift: false });
    expect(resolveKey({}, press('N', { shiftKey: true }), ['sketch'])).toEqual({ id: 'sketchNext', shift: true });
    expect(resolveKey({}, press('ArrowUp', { shiftKey: true }), ['sketch'])).toEqual({ id: 'sketchUp', shift: true });
    expect(resolveKey({}, press('+', { shiftKey: true }), ['sketch'])?.id).toBe('sketchAdd');
    expect(resolveKey({}, press('z', { ctrlKey: true }), ['sketch'])).toBeNull();
  });
});

describe('changing keys', () => {
  it('finds conflicts in the same context only', () => {
    expect(conflictOf({}, 'drop', 'Ctrl+D')).toBe('duplicate');
    expect(conflictOf({}, 'duplicate', 'Ctrl+D')).toBeNull();
    expect(conflictOf({}, 'drop', 'K')).toBeNull();
    expect(alsoUsedBy({}, 'drop', 'K')).toEqual(['cutLine']);
    expect(conflictOf({}, 'cutLine', 'M')).toBeNull();
  });

  it('moves a key from one action to another, so it never means two things', () => {
    const o = rebind({}, 'drop', 'Ctrl+D');
    expect(keysFor(o, 'drop')).toEqual(['Ctrl+D']);
    expect(keysFor(o, 'duplicate')).toEqual([]);
    // Delete keeps its other key.
    expect(keysFor(rebind({}, 'drop', 'Backspace'), 'delete')).toEqual(['Delete']);
    // Resetting takes the key back, and nothing is left to store once the other is reset as well.
    const back = resetKeys(o, 'duplicate');
    expect(keysFor(back, 'duplicate')).toEqual(['Ctrl+D']);
    expect(keysFor(back, 'drop')).toEqual([]);
    expect(resetKeys(back, 'drop')).toEqual({});
    expect(rebind(rebind({}, 'move', 'Q'), 'move', 'M')).toEqual({});
    expect(keysFor(rebind({}, 'move', null), 'move')).toEqual([]);
  });

  it('leaves fixed actions alone and refuses keys the browser or dialogs need', () => {
    const o: KeyOverrides = {};
    expect(rebind(o, 'cancel', 'Q')).toBe(o);
    expect(rebind(o, 'move', 'Escape')).toBe(o);
    expect(refuseChord('move', 'Escape')).toBeTruthy();
    expect(refuseChord('move', 'Ctrl+Tab')).toBeTruthy();
    expect(refuseChord('move', 'Enter')).toBeTruthy();
    expect(refuseChord('cutApply', 'Enter')).toBeNull();
    expect(refuseChord('move', 'Q')).toBeNull();
  });

  it('reads stored keys and ignores what it does not know', () => {
    for (const raw of [null, '', '{', '[]', '"x"', 'null', '{"nope":["Q"],"cancel":["Q"],"move":"Q"}']) expect(parseOverrides(raw)).toEqual({});
    expect(parseOverrides('{"move":["Q","q","Escape",5],"drop":[]}')).toEqual({ move: ['Q'], drop: [] });
    // Keys stored before another action had them as its default: the user's choice wins, once.
    const o = parseOverrides('{"move":["Shift+H"]}');
    expect(keysFor(o, 'move')).toEqual(['Shift+H']);
    expect(keysFor(o, 'hide')).toEqual([]);
    const twice = parseOverrides('{"move":["Q"],"rotate":["Q"]}');
    expect([...keysFor(twice, 'move'), ...keysFor(twice, 'rotate')]).toEqual(['Q']);
  });

  it('keeps the keys in this browser', async () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
    try {
      vi.resetModules();
      const a = await import('./keyBindings');
      a.setKey('move', 'Q');
      expect(a.keyLabel('move')).toBe('Q');
      vi.resetModules();
      const b = await import('./keyBindings');
      expect(b).not.toBe(a);
      expect(b.keyOverrides()).toEqual({ move: ['Q'] });
      b.resetAllKeys();
      expect(b.keyLabel('move')).toBe('M');
      expect(data.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
