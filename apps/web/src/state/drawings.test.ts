import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addRectangle, emptySketch } from '@charm-studio/sketch';
import { keepPicture } from '../sketch/trace';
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

  it('a picture to trace is kept with its drawing, by itself too, and comes back with it; undo takes it away', () => {
    const src = 'data:image/jpeg;base64,AAAA', trace = { pic: keepPicture(src), ratio: 1, wide: 65, x: 0, y: 0, strength: 0.5 };
    const at = (tab: number) => D.useDrawings.getState().of[tab]!.cookie!.history.now.data.trace;
    D.beginDrawing('cookie');
    D.changeDrawing('cookie', (h) => record(h, { ...h.now.data, trace }, NOTHING_PENDING));
    expect(D.hasDrawing(1)).toBe(true);
    const name = D.storedAs(1)!;
    D.readDrawings(2, name, false);
    expect(at(2)).toEqual(trace);
    // Without its picture, or with one from elsewhere, the lines still come back.
    draw('cookie');
    const all = JSON.parse(kept.get(`charm-studio:drawing:${name}`)!) as { pictures: Record<string, string> };
    kept.set('charm-studio:drawing:odd', JSON.stringify({ ...all, pictures: { [trace.pic]: 'https://elsewhere/x.png' } }));
    D.readDrawings(3, 'odd', false);
    expect([now(3, 'cookie'), at(3)]).toEqual([box, undefined]);
    // No room for the picture: the lines are kept, and the page can say so.
    expect(D.useDrawings.getState().noRoom[1]).toBeFalsy();
    const set = kept.set.bind(kept), full = vi.spyOn(kept, 'set').mockImplementation((k, v) => { if (v.includes(src)) throw new Error('full'); return set(k, v); });
    D.changeDrawing('cookie', (h) => record(h, { ...h.now.data, trace: { ...trace, x: 3 } }, NOTHING_PENDING));
    expect([D.useDrawings.getState().noRoom[1], kept.get(`charm-studio:drawing:${name}`)!.includes('"entities":[{')]).toEqual([true, true]);
    full.mockRestore();
    D.undoDrawing();
    expect(D.useDrawings.getState().noRoom[1]).toBe(false);
    D.useDrawings.setState((s) => ({ open: { ...s.open, 1: { slot: 'cookie', space: 'cookie' as never } } }));
    D.undoDrawing();
    D.undoDrawing();
    expect(D.hasDrawing(1)).toBe(false);
  });
});
