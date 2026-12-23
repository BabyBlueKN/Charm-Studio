import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addRectangle, emptySketch } from '@charm-studio/sketch';
import { NOTHING_PENDING, record } from '../sketch/drawingHistory';

vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
/** What the browser keeps. */
const kept = new Map<string, string>();
vi.stubGlobal('localStorage', new Proxy({
  getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k),
}, { ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));

const D = await import('./drawings');
const { useApp } = await import('./app');
const box = addRectangle(emptySketch(), 0, 0, 30, 20);
const draw = (slot: string) => D.changeDrawing(slot, (h) => record(h, { ...h.now.data, sketch: box }, NOTHING_PENDING));
const onTab = (tab: number) => D.useDrawings.setState({ tab });
const now = (tab: number, slot: string) => D.useDrawings.getState().of[tab]?.[slot]?.history.now.data.sketch;

beforeEach(() => {
  for (const tab of [1, 2, 3]) D.forgetDrawings(tab);
  onTab(1);
  useApp.setState({ sketchDialog: null });
  kept.clear();
});

describe('unfinished drawings', () => {
  it('each tab has its own, and an empty one is not kept', () => {
    D.beginDrawing('cookie');
    expect(D.hasDrawing(1)).toBe(false);
    expect(kept.size).toBe(0);
    draw('cookie');
    onTab(2);
    D.beginDrawing('cookie');
    expect([D.hasDrawing(1), D.hasDrawing(2)]).toEqual([true, false]);
    expect(now(2, 'cookie')).toEqual(emptySketch());
    expect(D.isWaiting('cookie')).toBe(false);
    onTab(1);
    expect([D.isWaiting('cookie'), D.isWaiting('new')]).toEqual([true, false]);
  });

  it('comes back with its tab after another tab, and not after Back', () => {
    const open = () => useApp.setState({ sketchDialog: { kind: 'sketch', id: null, cookie: true } });
    open();
    D.beginDrawing('cookie');
    draw('cookie');
    D.setAsideDrawing();
    expect(useApp.getState().sketchDialog).toBeNull();
    onTab(2);
    D.bringDrawingBack();
    expect(useApp.getState().sketchDialog).toBeNull();
    onTab(1);
    D.bringDrawingBack();
    expect(useApp.getState().sketchDialog).toMatchObject({ cookie: true, slot: 'cookie' });
    D.leaveDrawing();
    D.bringDrawingBack();
    expect(useApp.getState().sketchDialog).toBeNull();
    expect(now(1, 'cookie')).toEqual(box);
  });

  it('is read again after a reload, a copy for another window, and nothing that is broken', () => {
    D.beginDrawing('cookie');
    draw('cookie');
    const name = D.storedAs(1)!;
    D.readDrawings(2, name, false);
    expect(now(2, 'cookie')).toEqual(box);
    expect(D.storedAs(2)).not.toBe(name);
    kept.set('charm-studio:drawing:bad', JSON.stringify({ at: 1, open: null, slots: { cookie: { base: {}, now: { sketch: { points: [{ id: 'p1', x: null, y: 0 }] } }, transform: {} } } }));
    D.readDrawings(3, 'bad', true);
    D.readDrawings(3, 'gone', true);
    expect(D.hasDrawing(3)).toBe(false);
    // Old ones without a tab go; those of a tab stay.
    D.clearOldDrawings();
    expect([...kept.keys()].sort()).toEqual([`charm-studio:drawing:${name}`, `charm-studio:drawing:${D.storedAs(2)}`].sort());
  });

  it('nothing is left of one that was finished', () => {
    D.beginDrawing('cookie');
    draw('cookie');
    D.dropDrawing('cookie');
    expect(D.hasDrawing(1)).toBe(false);
    expect(kept.size).toBe(0);
  });
});
